const BACKUP_QUERIES = [
  ["schemaMigrations", "SELECT name, applied_at FROM schema_migrations ORDER BY name"],
  ["machines", "SELECT id, name, created_at FROM machines ORDER BY id"],
  ["productionReports", `SELECT id, machine_id, report_date, shift_name, planned_minutes,
                               downtime_minutes, downtime_reason, cycle_seconds, total_count,
                               good_count, created_at
                          FROM production_reports
                         ORDER BY id`],
  ["liveProduction", `SELECT id, machine_id, production_date, shift_name, line_name, part_name,
                             operator_name, machine_status, good_count, reject_count, target_count,
                             ng_counts_by_type, updated_at
                        FROM live_production
                       ORDER BY id`],
  ["users", `SELECT id, username, replace(encode(password_salt, 'base64'), E'\\n', '') AS password_salt,
                    replace(encode(password_hash, 'base64'), E'\\n', '') AS password_hash,
                    role, is_active, created_at
               FROM app_users
              ORDER BY id`],
  ["masterMachines", "SELECT id, name, is_active, created_at FROM master_machines ORDER BY id"],
  ["masterLines", "SELECT id, name, is_active, created_at FROM master_lines ORDER BY id"],
  ["masterParts", "SELECT id, name, is_active, created_at FROM master_parts ORDER BY id"],
  ["machineLinePartCombinations", `SELECT id, machine_id, line_id, part_id, is_active, created_at
                                     FROM machine_line_part_combinations
                                    ORDER BY id`],
  ["downtimeEvents", `SELECT id, machine_id, production_date, line_name, shift_name,
                             started_at, ended_at, reason, operator_user_id, operator_name,
                             created_at
                        FROM downtime_events
                       ORDER BY id`]
];
const { validateNgCountsByType } = require("../validators/live-production-validator");

class BackupValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "BackupValidationError";
  }
}

const REQUIRED_TABLES = [
  "schemaMigrations",
  "machines",
  "productionReports",
  "liveProduction",
  "users",
  "masterMachines",
  "masterLines",
  "masterParts",
  "machineLinePartCombinations"
];

function validateBackup(backup) {
  if (!backup || typeof backup !== "object") {
    throw new BackupValidationError("File backup tidak valid.");
  }
  if (backup.format !== "oee-monitor-backup" || backup.formatVersion !== 1) {
    throw new BackupValidationError("Format atau versi file backup tidak didukung.");
  }
  if (!backup.data || typeof backup.data !== "object" || Array.isArray(backup.data)) {
    throw new BackupValidationError("Isi file backup tidak valid.");
  }
  if (backup.data.downtimeEvents !== undefined && !Array.isArray(backup.data.downtimeEvents)) {
    throw new BackupValidationError("File backup memiliki data kejadian downtime yang tidak valid.");
  }
  for (const key of REQUIRED_TABLES) {
    if (!Array.isArray(backup.data[key])) {
      throw new BackupValidationError("File backup tidak memiliki data tabel " + key + ".");
    }
  }
}

function isValidDateValue(value) {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function validateRow(row, fields, tableName) {
  for (const [field, type] of fields) {
    const value = row[field];
    if (type === "optionalString") continue;
    if (type === "ngCountsByType") {
      try {
        validateNgCountsByType(value, Number(row.reject_count));
      } catch (error) {
        throw new BackupValidationError("Data " + tableName + " memiliki rincian jenis NG tidak valid.");
      }
      continue;
    }
      if (type === "optionalNumber" && value !== null &&
          !((typeof value === "number" && Number.isFinite(value)) ||
            (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))))) {
        throw new BackupValidationError("Data " + tableName + " memiliki nilai " + field + " tidak valid.");
      }
    if (type === "number" &&
        !((typeof value === "number" && Number.isFinite(value)) ||
          (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))))) {
      throw new BackupValidationError("Data " + tableName + " memiliki nilai " + field + " tidak valid.");
    }
    if (type === "string" && typeof value !== "string") {
      throw new BackupValidationError("Data " + tableName + " memiliki nilai " + field + " tidak valid.");
    }
    if (type === "boolean" && typeof value !== "boolean") {
      throw new BackupValidationError("Data " + tableName + " memiliki nilai " + field + " tidak valid.");
    }
    if (type === "date" && !isValidDateValue(value)) {
      throw new BackupValidationError("Data " + tableName + " memiliki nilai " + field + " tidak valid.");
    }
    if (type === "base64" && (typeof value !== "string" || value.length === 0)) {
      throw new BackupValidationError("Data " + tableName + " memiliki nilai " + field + " tidak valid.");
    }
  }
}

async function insertRows(client, tableName, rows, fields, mapValues) {
  for (const row of rows) {
    if (!row || typeof row !== "object") {
      throw new BackupValidationError("Data tabel " + tableName + " tidak valid.");
    }
    validateRow(row, fields, tableName);
    const values = mapValues(row);
    const placeholders = values.map(function (_, index) { return "$" + (index + 1); }).join(", ");
    await client.query("INSERT INTO " + tableName + " VALUES (" + placeholders + ")", values);
  }
}

async function resetSequences(client) {
  const tables = [
    "machines",
    "production_reports",
    "live_production",
    "app_users",
    "master_machines",
    "master_lines",
    "master_parts",
    "machine_line_part_combinations",
    "downtime_events"
  ];
  for (const tableName of tables) {
    await client.query(
      "SELECT setval(pg_get_serial_sequence($1, 'id'), " +
      "COALESCE((SELECT MAX(id) FROM " + tableName + "), 1), " +
      "EXISTS (SELECT 1 FROM " + tableName + "))",
      [tableName]
    );
  }
}

function createBackupService(databasePool) {
  return {
    async createBackup() {
      const client = await databasePool.connect();

      try {
        await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
        const data = {};
        for (const [key, sql] of BACKUP_QUERIES) {
          const result = await client.query(sql);
          data[key] = result.rows;
        }
        await client.query("COMMIT");

        return {
          format: "oee-monitor-backup",
          formatVersion: 1,
          generatedAt: new Date().toISOString(),
          data: data
        };
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          error.rollbackError = rollbackError;
        }
        throw error;
      } finally {
        client.release();
      }
    },

    async restoreBackup(backup) {
      validateBackup(backup);
      const client = await databasePool.connect();
      const data = backup.data;

      try {
        await client.query("BEGIN");
        await client.query(
          "TRUNCATE TABLE downtime_events, production_reports, live_production, machine_line_part_combinations, " +
          "master_machines, master_lines, master_parts, app_users, machines RESTART IDENTITY CASCADE"
        );

        await insertRows(client, "machines", data.machines, [
          ["id", "number"],
          ["name", "string"],
          ["created_at", "date"]
        ], function (row) {
          return [row.id, row.name, row.created_at];
        });

        await insertRows(client, "app_users", data.users, [
          ["id", "number"],
          ["username", "string"],
          ["password_salt", "base64"],
          ["password_hash", "base64"],
          ["role", "string"],
          ["is_active", "boolean"],
          ["created_at", "date"]
        ], function (row) {
          return [
            row.id,
            row.username,
            Buffer.from(row.password_salt, "base64"),
            Buffer.from(row.password_hash, "base64"),
            row.role,
            row.is_active,
            row.created_at
          ];
        });

        await insertRows(client, "master_machines", data.masterMachines, [
          ["id", "number"], ["name", "string"], ["is_active", "boolean"], ["created_at", "date"]
        ], function (row) {
          return [row.id, row.name, row.is_active, row.created_at];
        });
        await insertRows(client, "master_lines", data.masterLines, [
          ["id", "number"], ["name", "string"], ["is_active", "boolean"], ["created_at", "date"]
        ], function (row) {
          return [row.id, row.name, row.is_active, row.created_at];
        });
        await insertRows(client, "master_parts", data.masterParts, [
          ["id", "number"], ["name", "string"], ["is_active", "boolean"], ["created_at", "date"]
        ], function (row) {
          return [row.id, row.name, row.is_active, row.created_at];
        });

        await insertRows(client, "machine_line_part_combinations", data.machineLinePartCombinations, [
          ["id", "number"], ["machine_id", "number"], ["line_id", "number"],
          ["part_id", "number"], ["is_active", "boolean"], ["created_at", "date"]
        ], function (row) {
          return [row.id, row.machine_id, row.line_id, row.part_id, row.is_active, row.created_at];
        });

        await insertRows(client, "production_reports", data.productionReports, [
          ["id", "number"], ["machine_id", "number"], ["report_date", "date"],
          ["shift_name", "string"], ["planned_minutes", "number"], ["downtime_minutes", "number"],
          ["downtime_reason", "string"], ["cycle_seconds", "number"], ["total_count", "number"],
          ["good_count", "number"], ["created_at", "date"]
        ], function (row) {
          return [
            row.id, row.machine_id, row.report_date, row.shift_name, row.planned_minutes,
            row.downtime_minutes, row.downtime_reason, row.cycle_seconds, row.total_count,
            row.good_count, row.created_at
          ];
        });

        await insertRows(client, "live_production", data.liveProduction, [
          ["id", "number"], ["machine_id", "number"], ["production_date", "date"],
          ["shift_name", "string"], ["line_name", "optionalString"], ["part_name", "string"],
          ["operator_name", "string"], ["machine_status", "string"], ["good_count", "number"],
          ["reject_count", "number"], ["target_count", "number"],
          ["ng_counts_by_type", "ngCountsByType"], ["updated_at", "date"]
        ], function (row) {
          return [
            row.id, row.machine_id, row.production_date, row.shift_name,
            typeof row.line_name === "string" ? row.line_name : "",
            row.part_name, row.operator_name, row.machine_status, row.good_count,
            row.reject_count, row.target_count,
            JSON.stringify(validateNgCountsByType(
              row.ng_counts_by_type,
              Number(row.reject_count)
            )), row.updated_at
          ];
        });

        await insertRows(client, "downtime_events", data.downtimeEvents || [], [
          ["id", "number"], ["machine_id", "number"], ["production_date", "date"],
          ["line_name", "string"], ["shift_name", "string"], ["started_at", "date"],
          ["ended_at", "date"], ["reason", "string"], ["operator_user_id", "optionalNumber"],
          ["operator_name", "string"], ["created_at", "date"]
        ], function (row) {
          return [
            row.id, row.machine_id, row.production_date, row.line_name, row.shift_name,
            row.started_at, row.ended_at, row.reason, row.operator_user_id, row.operator_name,
            row.created_at
          ];
        });

        await resetSequences(client);
        await client.query("COMMIT");
        return {
          restored: true,
          counts: Object.fromEntries(
            Object.entries(Object.assign({ downtimeEvents: [] }, data))
              .filter(function ([key]) { return key !== "schemaMigrations"; })
              .map(function ([key, rows]) { return [key, rows.length]; })
          )
        };
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          error.rollbackError = rollbackError;
        }
        throw error;
      } finally {
        client.release();
      }
    }
  };
}

async function createBackup() {
  const pool = require("../config/database");
  return createBackupService(pool).createBackup();
}

module.exports = { createBackup, createBackupService, BackupValidationError };
