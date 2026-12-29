const { validateReportFilters } = require("../validators/report-validator");

const DOWNTIME_PAGE_SIZE = 50;

function oeeExpression(alias) {
  const operatingMinutes = "(" + alias + ".planned_minutes - " + alias + ".downtime_minutes)";
  const availability = "(" + operatingMinutes + "::numeric / " + alias + ".planned_minutes)";
  const performance = "CASE WHEN " + operatingMinutes + " > 0 THEN (" +
    alias + ".cycle_seconds * " + alias + ".total_count) / (" +
    operatingMinutes + " * 60) ELSE 0 END";
  const quality = "CASE WHEN " + alias + ".total_count > 0 THEN " +
    alias + ".good_count::numeric / " + alias + ".total_count ELSE 0 END";
  return "(" + availability + " * " + performance + " * " + quality + ")";
}

function buildConditions(filters) {
  const conditions = [];
  const values = [];
  if (filters.date) {
    values.push(filters.date);
    conditions.push("r.report_date = $" + values.length);
  }
  if (filters.machine) {
    values.push(filters.machine);
    conditions.push("m.name = $" + values.length);
  }
  return {
    values: values,
    where: conditions.length ? "WHERE " + conditions.join(" AND ") : ""
  };
}

function createReportAnalyticsService(databasePool) {
  return {
    async listMachineStats(input) {
      const filters = validateReportFilters(input);
      const summaryResult = await databasePool.query(
        `SELECT COUNT(DISTINCT m.id)::int AS machine_count,
                COUNT(r.id)::int AS report_count,
                COALESCE(AVG(${oeeExpression("r")}), 0) AS average_oee
           FROM production_reports r
           JOIN machines m ON m.id = r.machine_id`
      );
      const total = summaryResult.rows[0].machine_count;
      const totalPages = Math.max(1, Math.ceil(total / filters.pageSize));
      const page = Math.min(filters.page, totalPages);
      const result = await databasePool.query(
        `SELECT m.name AS machine, COUNT(r.id)::int AS report_count,
                MAX(r.report_date)::text AS latest_date,
                (ARRAY_AGG(${oeeExpression("r")}
                  ORDER BY r.report_date DESC, r.created_at DESC, r.id DESC))[1] AS latest_oee
           FROM machines m
           JOIN production_reports r ON r.machine_id = m.id
          GROUP BY m.id, m.name
          ORDER BY lower(m.name), m.id
          LIMIT $1 OFFSET $2`,
        [filters.pageSize, (page - 1) * filters.pageSize]
      );
      return {
        summary: {
          machineCount: Number(summaryResult.rows[0].machine_count),
          reportCount: Number(summaryResult.rows[0].report_count),
          averageOee: Number(summaryResult.rows[0].average_oee)
        },
        machines: result.rows.map(function (row) {
          return {
            name: row.machine,
            reportCount: Number(row.report_count),
            latestDate: row.latest_date,
            latestOee: Number(row.latest_oee)
          };
        }),
        pagination: { page: page, pageSize: filters.pageSize, total: total, totalPages: totalPages }
      };
    },

    async listDowntimeSummary(input) {
      const filters = validateReportFilters(Object.assign({}, input, {
        pageSize: input && input.pageSize !== undefined ? input.pageSize : DOWNTIME_PAGE_SIZE
      }));
      const conditions = buildConditions(filters);
      const summaryResult = await databasePool.query(
        `SELECT COUNT(*)::int AS report_count,
                COUNT(*) FILTER (WHERE r.downtime_minutes > 0)::int AS affected_reports,
                COALESCE(SUM(r.downtime_minutes), 0)::bigint AS total_minutes,
                COALESCE(AVG(r.downtime_minutes) FILTER (WHERE r.downtime_minutes > 0), 0)
                  AS average_minutes
           FROM production_reports r
           JOIN machines m ON m.id = r.machine_id
          ${conditions.where}`,
        conditions.values
      );
      const summary = summaryResult.rows[0];
      const total = Number(summary.affected_reports);
      const totalPages = Math.max(1, Math.ceil(total / filters.pageSize));
      const page = Math.min(filters.page, totalPages);
      const pageValues = conditions.values.concat([
        filters.pageSize,
        (page - 1) * filters.pageSize
      ]);
      const reasonsResult = await databasePool.query(
        `SELECT COALESCE(NULLIF(btrim(r.downtime_reason), ''), 'Alasan tidak dicantumkan')
                  AS reason,
                SUM(r.downtime_minutes)::bigint AS minutes
           FROM production_reports r
           JOIN machines m ON m.id = r.machine_id
          ${conditions.where ? conditions.where + " AND" : "WHERE"}
                r.downtime_minutes > 0
          GROUP BY COALESCE(NULLIF(btrim(r.downtime_reason), ''), 'Alasan tidak dicantumkan')
          ORDER BY SUM(r.downtime_minutes) DESC, reason`,
        conditions.values
      );
      const reportsResult = await databasePool.query(
        `SELECT r.report_date::text AS date, m.name AS machine, r.shift_name AS shift,
                r.downtime_minutes AS downtime_minutes, r.downtime_reason AS downtime_reason
           FROM production_reports r
           JOIN machines m ON m.id = r.machine_id
          ${conditions.where ? conditions.where + " AND" : "WHERE"}
                r.downtime_minutes > 0
          ORDER BY r.report_date DESC, r.created_at DESC, r.id DESC
          LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
        pageValues
      );
      const machineResult = await databasePool.query(
        "SELECT m.name FROM production_reports r " +
        "JOIN machines m ON m.id = r.machine_id GROUP BY m.name ORDER BY lower(m.name), m.name"
      );
      return {
        summary: {
          reportCount: Number(summary.report_count),
          affectedReports: total,
          totalMinutes: Number(summary.total_minutes),
          averageMinutes: Number(summary.average_minutes)
        },
        reasons: reasonsResult.rows.map(function (row) {
          return { name: row.reason, minutes: Number(row.minutes) };
        }),
        reports: reportsResult.rows.map(function (row) {
          return {
            date: row.date,
            machine: row.machine,
            shift: row.shift,
            downtimeMinutes: Number(row.downtime_minutes),
            downtimeReason: row.downtime_reason
          };
        }),
        machines: machineResult.rows.map(function (row) { return row.name; }),
        pagination: {
          page: page,
          pageSize: filters.pageSize,
          total: total,
          totalPages: totalPages
        }
      };
    }
  };
}

const pool = {
  query: function (sql, values) {
    return require("../config/database").query(sql, values);
  }
};
const defaultService = createReportAnalyticsService(pool);

module.exports = Object.assign({ createReportAnalyticsService }, defaultService);
