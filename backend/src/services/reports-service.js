const pool = require("../config/database");
const { validateReportFilters, validateReportInput } = require("../validators/report-validator");
const calculateMetrics = require("./oee-calculator");

function mapReport(row) {
  const report = {
    id: String(row.id),
    date: String(row.report_date).slice(0, 10),
    machine: row.machine_name,
    shift: row.shift_name,
    plannedMinutes: Number(row.planned_minutes),
    downtimeMinutes: Number(row.downtime_minutes),
    downtimeReason: row.downtime_reason,
    cycleSeconds: Number(row.cycle_seconds),
    totalCount: Number(row.total_count),
    goodCount: Number(row.good_count)
  };
  return Object.assign(report, calculateMetrics(report));
}

async function listReports(filters) {
  const validatedFilters = validateReportFilters(filters);
  const conditions = [];
  const values = [];
  if (validatedFilters.date) {
    values.push(validatedFilters.date);
    conditions.push("r.report_date = $" + values.length);
  }
  if (validatedFilters.machine) {
    values.push(validatedFilters.machine);
    conditions.push("m.name = $" + values.length);
  }
  if (validatedFilters.shift) {
    values.push(validatedFilters.shift);
    conditions.push("r.shift_name = $" + values.length);
  }
  if (validatedFilters.search) {
    values.push("%" + validatedFilters.search.replace(/[%_]/g, "\\$&") + "%");
    conditions.push("(m.name ILIKE $" + values.length + " ESCAPE '\\' OR r.shift_name ILIKE $" + values.length + " ESCAPE '\\' OR r.downtime_reason ILIKE $" + values.length + " ESCAPE '\\')");
  }

  const result = await pool.query(
    `SELECT r.id, r.report_date::text AS report_date, m.name AS machine_name, r.shift_name,
            r.planned_minutes, r.downtime_minutes, r.downtime_reason,
            r.cycle_seconds, r.total_count, r.good_count
       FROM production_reports r
       JOIN machines m ON m.id = r.machine_id
      ${conditions.length ? "WHERE " + conditions.join(" AND ") : ""}
      ORDER BY r.report_date DESC, r.created_at DESC, r.id DESC`,
    values
  );
  return result.rows.map(mapReport);
}

async function listReportsPage(filters) {
  const validatedFilters = validateReportFilters(filters);
  const conditions = [];
  const values = [];
  if (validatedFilters.date) {
    values.push(validatedFilters.date);
    conditions.push("r.report_date = $" + values.length);
  }
  if (validatedFilters.machine) {
    values.push(validatedFilters.machine);
    conditions.push("m.name = $" + values.length);
  }
  if (validatedFilters.shift) {
    values.push(validatedFilters.shift);
    conditions.push("r.shift_name = $" + values.length);
  }
  if (validatedFilters.search) {
    values.push("%" + validatedFilters.search.replace(/[%_]/g, "\\$&") + "%");
    conditions.push("(m.name ILIKE $" + values.length + " ESCAPE '\\' OR r.shift_name ILIKE $" + values.length + " ESCAPE '\\' OR r.downtime_reason ILIKE $" + values.length + " ESCAPE '\\')");
  }
  const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";

  const countResult = await pool.query(
    `SELECT COUNT(*)::int AS total
       FROM production_reports r
       JOIN machines m ON m.id = r.machine_id
      ${where}`,
    values
  );
  const total = countResult.rows[0].total;
  const summaryResult = await pool.query(
    `SELECT COUNT(DISTINCT m.id)::int AS machine_count,
            COALESCE(AVG((r.planned_minutes - r.downtime_minutes)::numeric / r.planned_minutes), 0) AS availability,
            COALESCE(AVG(CASE
              WHEN r.planned_minutes > r.downtime_minutes
              THEN (r.cycle_seconds * r.total_count) /
                   ((r.planned_minutes - r.downtime_minutes) * 60)
              ELSE 0
            END), 0) AS performance,
            COALESCE(AVG(CASE WHEN r.total_count > 0
              THEN r.good_count::numeric / r.total_count ELSE 0 END), 0) AS quality,
            COALESCE(AVG(
              ((r.planned_minutes - r.downtime_minutes)::numeric / r.planned_minutes) *
              CASE
                WHEN r.planned_minutes > r.downtime_minutes
                THEN (r.cycle_seconds * r.total_count) /
                     ((r.planned_minutes - r.downtime_minutes) * 60)
                ELSE 0
              END *
              CASE WHEN r.total_count > 0
                THEN r.good_count::numeric / r.total_count ELSE 0 END
            ), 0) AS oee
       FROM production_reports r
       JOIN machines m ON m.id = r.machine_id
      ${where}`,
    values
  );
  const totalPages = Math.max(1, Math.ceil(total / validatedFilters.pageSize));
  const page = Math.min(validatedFilters.page, totalPages);
  const pageValues = values.concat([validatedFilters.pageSize, (page - 1) * validatedFilters.pageSize]);

  const result = await pool.query(
    `SELECT r.id, r.report_date::text AS report_date, m.name AS machine_name, r.shift_name,
            r.planned_minutes, r.downtime_minutes, r.downtime_reason,
            r.cycle_seconds, r.total_count, r.good_count
       FROM production_reports r
       JOIN machines m ON m.id = r.machine_id
      ${where}
      ORDER BY r.report_date DESC, r.created_at DESC, r.id DESC
      LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    pageValues
  );
  const machineResult = await pool.query(
    "SELECT DISTINCT m.name FROM machines m JOIN production_reports r ON r.machine_id = m.id ORDER BY m.name"
  );

  return {
    reports: result.rows.map(mapReport),
    machines: machineResult.rows.map(function (row) { return row.name; }),
    summary: {
      machineCount: Number(summaryResult.rows[0].machine_count),
      availability: Number(summaryResult.rows[0].availability),
      performance: Number(summaryResult.rows[0].performance),
      quality: Number(summaryResult.rows[0].quality),
      oee: Number(summaryResult.rows[0].oee)
    },
    pagination: {
      page,
      pageSize: validatedFilters.pageSize,
      total,
      totalPages
    }
  };
}

async function createReport(input) {
  const report = validateReportInput(input);
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    const machineResult = await client.query(
      `INSERT INTO machines (name)
       VALUES ($1)
       ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [report.machine]
    );
    const insertResult = await client.query(
      `INSERT INTO production_reports (
         machine_id, report_date, shift_name, planned_minutes, downtime_minutes,
         downtime_reason, cycle_seconds, total_count, good_count
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, report_date::text AS report_date, shift_name, planned_minutes,
                 downtime_minutes, downtime_reason, cycle_seconds, total_count, good_count`,
      [
        machineResult.rows[0].id,
        report.date,
        report.shift,
        report.plannedMinutes,
        report.downtimeMinutes,
        report.downtimeReason,
        report.cycleSeconds,
        report.totalCount,
        report.goodCount
      ]
    );

    await client.query("COMMIT");
    transactionStarted = false;
    return mapReport(Object.assign(insertResult.rows[0], { machine_name: report.machine }));
  } catch (error) {
    if (transactionStarted) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { listReports, listReportsPage, createReport };
