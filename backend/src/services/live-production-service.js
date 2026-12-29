const pool = require("../config/database");
const {
  LiveProductionValidationError,
  validateLiveProductionInput,
  validateProductionDate
} = require("../validators/live-production-validator");
const { MasterDataValidationError } = require("../validators/master-data-validator");
const { validateReportInput } = require("../validators/report-validator");
const summarizeDowntime = require("./downtime-calculator");

const PLANNED_SHIFT_MINUTES = 420;

function mapLiveProduction(row) {
  const goodCount = Number(row.good_count);
  const rejectCount = Number(row.reject_count);
  const targetCount = Number(row.target_count);
  const totalCount = goodCount + rejectCount;

  return {
    machine: row.line_name ? row.machine_name + " - " + row.line_name : row.machine_name,
    machineName: row.machine_name,
    line: row.line_name || "",
    date: String(row.production_date).slice(0, 10),
    shift: row.shift_name,
    part: row.part_name,
    operator: row.operator_name,
    status: row.machine_status,
    goodCount: goodCount,
    rejectCount: rejectCount,
    ngCountsByType: row.ng_counts_by_type || {},
    totalCount: totalCount,
    targetCount: targetCount,
    performance: totalCount / targetCount,
    updatedAt: row.updated_at
  };
}

async function listLiveProduction(date) {
  const productionDate = validateProductionDate(date);
  const displayMachine = "CASE WHEN lp.line_name <> '' THEN m.name || ' - ' || lp.line_name ELSE m.name END";
  const result = await pool.query(
    `SELECT DISTINCT ON (${displayMachine})
            m.name AS machine_name, lp.production_date::text AS production_date,
            lp.shift_name, lp.line_name, lp.part_name, lp.operator_name, lp.machine_status,
            lp.good_count, lp.reject_count, lp.target_count, lp.ng_counts_by_type, lp.updated_at
       FROM live_production lp
       JOIN machines m ON m.id = lp.machine_id
      WHERE lp.production_date = $1
      ORDER BY ${displayMachine}, lp.updated_at DESC, lp.id DESC`,
    [productionDate]
  );
  return result.rows.map(mapLiveProduction);
}

async function getLiveProductionSession(date, machine, line, shift) {
  const productionDate = validateProductionDate(date);
  const machineName = typeof machine === "string" ? machine.trim() : "";
  if (!machineName || machineName.length > 60) {
    throw new LiveProductionValidationError("Nama mesin wajib diisi dan maksimal 60 karakter.");
  }
  const lineName = typeof line === "string" ? line.trim() : "";
  if (!lineName || lineName.length > 60) {
    throw new LiveProductionValidationError("Nama line wajib diisi dan maksimal 60 karakter.");
  }
  if (!["Shift 1", "Shift 2", "Shift 3"].includes(shift)) {
    throw new LiveProductionValidationError("Shift harus berupa Shift 1, Shift 2, atau Shift 3.");
  }

  const result = await pool.query(
    `SELECT m.name AS machine_name, lp.production_date::text AS production_date,
            lp.shift_name, lp.line_name, lp.part_name, lp.operator_name, lp.machine_status,
            lp.good_count, lp.reject_count, lp.target_count, lp.ng_counts_by_type, lp.updated_at
       FROM live_production lp
       JOIN machines m ON m.id = lp.machine_id
      WHERE lp.production_date = $1 AND lp.shift_name = $4
        AND ((m.name = $2 AND lp.line_name = $3)
          OR (lp.line_name = '' AND m.name = $2 || ' - ' || $3))
      ORDER BY lp.updated_at DESC, lp.id DESC
      LIMIT 1`,
    [productionDate, machineName, lineName, shift]
  );
  return result.rows[0] ? mapLiveProduction(result.rows[0]) : null;
}

async function saveLiveProductionEntry(client, entry) {
  const allowedCombination = await client.query(
    `SELECT 1
       FROM machine_line_part_combinations c
       JOIN master_machines mm ON mm.id = c.machine_id
       JOIN master_lines ml ON ml.id = c.line_id
       JOIN master_parts mp ON mp.id = c.part_id
      WHERE mm.name = $1 AND ml.name = $2 AND mp.name = $3
        AND c.is_active AND mm.is_active AND ml.is_active AND mp.is_active
      FOR SHARE OF c, mm, ml, mp`,
    [entry.machine, entry.line, entry.part]
  );
  if (!allowedCombination.rowCount) {
    throw new MasterDataValidationError("Kombinasi mesin, line, dan part tidak aktif atau belum diizinkan.");
  }

  const machineResult = await client.query(
    `INSERT INTO machines (name)
     VALUES ($1)
     ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
     RETURNING id`,
    [entry.machine]
  );
  const result = await client.query(
    `INSERT INTO live_production (
       machine_id, production_date, shift_name, line_name, part_name, operator_name,
       machine_status, good_count, reject_count, target_count, ng_counts_by_type, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb, now())
     ON CONFLICT (machine_id, production_date, shift_name)
     DO UPDATE SET line_name = EXCLUDED.line_name,
                   part_name = EXCLUDED.part_name,
                   operator_name = EXCLUDED.operator_name,
                   machine_status = EXCLUDED.machine_status,
                   good_count = EXCLUDED.good_count,
                   reject_count = EXCLUDED.reject_count,
                   ng_counts_by_type = EXCLUDED.ng_counts_by_type,
                   target_count = EXCLUDED.target_count,
                   updated_at = now()
     RETURNING production_date::text AS production_date, shift_name, line_name, part_name,
               operator_name, machine_status, good_count, reject_count, target_count,
               ng_counts_by_type, updated_at`,
    [
      machineResult.rows[0].id,
      entry.date,
      entry.shift,
      entry.line,
      entry.part,
      entry.operator,
      entry.status,
      entry.goodCount,
      entry.rejectCount,
      entry.targetCount,
      JSON.stringify(entry.ngCountsByType)
    ]
  );

  return {
    machineId: machineResult.rows[0].id,
    entry: mapLiveProduction(Object.assign(result.rows[0], { machine_name: entry.machine }))
  };
}

async function downtimeForEntry(client, machineId, entry) {
  const result = await client.query(
    `SELECT started_at, ended_at, reason
       FROM downtime_events
      WHERE machine_id = $1 AND production_date = $2 AND shift_name = $3 AND line_name = $4
      ORDER BY started_at`,
    [machineId, entry.date, entry.shift, entry.line]
  );
  return summarizeDowntime(result.rows);
}

async function saveCompletedReport(client, machineId, entry, cycleSeconds) {
  const downtime = await downtimeForEntry(client, machineId, entry);
  const report = validateReportInput({
    date: entry.date,
    machine: entry.machine,
    shift: entry.shift,
    plannedMinutes: PLANNED_SHIFT_MINUTES,
    downtimeMinutes: downtime.minutes,
    downtimeReason: downtime.reason,
    cycleSeconds: cycleSeconds,
    totalCount: entry.goodCount + entry.rejectCount,
    goodCount: entry.goodCount
  });
  const existing = await client.query(
    `SELECT id
       FROM production_reports
      WHERE machine_id = $1 AND report_date = $2 AND shift_name = $3
      ORDER BY id DESC
      LIMIT 1
      FOR UPDATE`,
    [machineId, report.date, report.shift]
  );
  let result;
  if (existing.rowCount) {
    result = await client.query(
      `UPDATE production_reports
          SET planned_minutes = $2, downtime_minutes = $3, downtime_reason = $4,
              cycle_seconds = $5, total_count = $6, good_count = $7
        WHERE id = $1
        RETURNING id, report_date::text AS report_date, shift_name, planned_minutes,
                  downtime_minutes, downtime_reason, cycle_seconds, total_count, good_count`,
      [
        existing.rows[0].id,
        report.plannedMinutes,
        report.downtimeMinutes,
        report.downtimeReason,
        report.cycleSeconds,
        report.totalCount,
        report.goodCount
      ]
    );
  } else {
    result = await client.query(
      `INSERT INTO production_reports (
         machine_id, report_date, shift_name, planned_minutes, downtime_minutes,
         downtime_reason, cycle_seconds, total_count, good_count
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, report_date::text AS report_date, shift_name, planned_minutes,
                 downtime_minutes, downtime_reason, cycle_seconds, total_count, good_count`,
      [
        machineId,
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
  }
  return Object.assign({}, result.rows[0], {
    id: String(result.rows[0].id),
    date: String(result.rows[0].report_date).slice(0, 10),
    machine: report.machine,
    shift: report.shift,
    plannedMinutes: Number(result.rows[0].planned_minutes),
    downtimeMinutes: Number(result.rows[0].downtime_minutes),
    cycleSeconds: Number(result.rows[0].cycle_seconds),
    totalCount: Number(result.rows[0].total_count),
    goodCount: Number(result.rows[0].good_count)
  });
}

async function saveLiveProduction(input) {
  const entry = validateLiveProductionInput(input);
  if (entry.status === "Selesai") {
    throw new LiveProductionValidationError("Gunakan proses Akhiri sesi agar laporan OEE ikut dibuat.");
  }
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;
    const saved = await saveLiveProductionEntry(client, entry);
    await client.query("COMMIT");
    transactionStarted = false;
    return saved.entry;
  } catch (error) {
    if (transactionStarted) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function completeLiveProduction(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new LiveProductionValidationError("Data sesi produksi harus berupa objek.");
  }
  const entry = validateLiveProductionInput(Object.assign({}, input, { status: "Selesai" }));
  if (typeof input.cycleSeconds !== "number") {
    throw new LiveProductionValidationError("Ideal cycle time wajib diisi dalam detik per unit.");
  }
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;
    const saved = await saveLiveProductionEntry(client, entry);
    const report = await saveCompletedReport(client, saved.machineId, entry, input.cycleSeconds);
    await client.query("COMMIT");
    transactionStarted = false;
    return { entry: saved.entry, report: report };
  } catch (error) {
    if (transactionStarted) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function listUnreportedCompletedSessions(operatorName) {
  const values = [];
  let operatorCondition = "";
  if (operatorName) {
    values.push(operatorName);
    operatorCondition = "AND lp.operator_name = $1";
  }
  const result = await pool.query(
    `SELECT m.name AS machine, lp.production_date::text AS date, lp.line_name AS line,
            lp.shift_name AS shift, lp.part_name AS part, lp.operator_name AS operator,
            lp.good_count AS "goodCount", lp.reject_count AS "rejectCount",
            lp.target_count AS "targetCount"
       FROM live_production lp
       JOIN machines m ON m.id = lp.machine_id
      WHERE lp.machine_status = 'Selesai'
        ${operatorCondition}
        AND NOT EXISTS (
          SELECT 1 FROM production_reports r
           WHERE r.machine_id = lp.machine_id
             AND r.report_date = lp.production_date
             AND r.shift_name = lp.shift_name
        )
      ORDER BY lp.production_date DESC, m.name, lp.shift_name`,
    values
  );
  return result.rows.map(function (row) {
    return Object.assign({}, row, {
      goodCount: Number(row.goodCount),
      rejectCount: Number(row.rejectCount),
      targetCount: Number(row.targetCount)
    });
  });
}

async function createReportForCompletedSession(input, operatorName) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new LiveProductionValidationError("Data sesi selesai harus berupa objek.");
  }
  const date = validateProductionDate(input.date);
  const machine = typeof input.machine === "string" ? input.machine.trim() : "";
  const line = typeof input.line === "string" ? input.line.trim() : "";
  if (!machine || machine.length > 60 || !line || line.length > 60) {
    throw new LiveProductionValidationError("Mesin dan line sesi selesai tidak valid.");
  }
  if (!["Shift 1", "Shift 2", "Shift 3"].includes(input.shift)) {
    throw new LiveProductionValidationError("Shift sesi selesai tidak valid.");
  }

  const client = await pool.connect();
  let transactionStarted = false;
  try {
    await client.query("BEGIN");
    transactionStarted = true;
    const values = [date, machine, line, input.shift];
    let operatorCondition = "";
    if (operatorName) {
      values.push(operatorName);
      operatorCondition = "AND lp.operator_name = $5";
    }
    const result = await client.query(
      `SELECT m.id AS machine_id, m.name AS machine_name,
              lp.production_date::text AS production_date, lp.line_name, lp.shift_name,
              lp.good_count, lp.reject_count, lp.operator_name, lp.machine_status
         FROM live_production lp
         JOIN machines m ON m.id = lp.machine_id
        WHERE lp.production_date = $1 AND m.name = $2 AND lp.line_name = $3
          AND lp.shift_name = $4 AND lp.machine_status = 'Selesai'
          ${operatorCondition}
        FOR UPDATE OF lp`,
      values
    );
    if (!result.rowCount) {
      throw new LiveProductionValidationError("Sesi selesai tidak ditemukan atau bukan milik akun operator ini.");
    }
    const row = result.rows[0];
    const entry = {
      date: String(row.production_date).slice(0, 10),
      machine: row.machine_name,
      line: row.line_name,
      shift: row.shift_name,
      goodCount: Number(row.good_count),
      rejectCount: Number(row.reject_count)
    };
    const report = await saveCompletedReport(client, row.machine_id, entry, input.cycleSeconds);
    await client.query("COMMIT");
    transactionStarted = false;
    return report;
  } catch (error) {
    if (transactionStarted) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  completeLiveProduction,
  createReportForCompletedSession,
  getLiveProductionSession,
  listLiveProduction,
  listUnreportedCompletedSessions,
  saveLiveProduction
};
