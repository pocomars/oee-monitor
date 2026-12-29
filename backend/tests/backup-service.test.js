const test = require("node:test");
const assert = require("node:assert/strict");
const { createBackupService } = require("../src/services/backup-service");

test("creates a consistent backup snapshot and releases its database connection", async function () {
  const statements = [];
  let released = false;
  const client = {
    async query(sql) {
      statements.push(sql);
      if (sql.startsWith("SELECT")) return { rows: [{ table: statements.length }] };
      return { rows: [] };
    },
    release() {
      released = true;
    }
  };
  const service = createBackupService({
    async connect() {
      return client;
    }
  });

  const backup = await service.createBackup();

  assert.equal(backup.format, "oee-monitor-backup");
  assert.equal(backup.formatVersion, 1);
  assert.ok(!Number.isNaN(Date.parse(backup.generatedAt)));
  assert.equal(Object.keys(backup.data).length, 10);
  assert.equal(statements[0], "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  assert.equal(statements[statements.length - 1], "COMMIT");
  assert.equal(released, true);
});

test("rolls back and releases the connection when a backup query fails", async function () {
  const statements = [];
  let released = false;
  const failure = new Error("database unavailable");
  const client = {
    async query(sql) {
      statements.push(sql);
      if (sql.startsWith("SELECT")) throw failure;
      return { rows: [] };
    },
    release() {
      released = true;
    }
  };
  const service = createBackupService({
    async connect() {
      return client;
    }
  });

  await assert.rejects(service.createBackup(), failure);
  assert.equal(statements[statements.length - 1], "ROLLBACK");
  assert.equal(released, true);
});

test("rejects unsupported or incomplete backup payloads", async function () {
  const service = createBackupService({
    async connect() {
      throw new Error("database should not be opened");
    }
  });

  await assert.rejects(
    service.restoreBackup({ format: "other-format", formatVersion: 1, data: {} }),
    /tidak didukung/
  );
  await assert.rejects(
    service.restoreBackup({ format: "oee-monitor-backup", formatVersion: 1, data: {} }),
    /tidak memiliki data tabel/
  );
});

test("restores a valid backup in one transaction and resets sequences", async function () {
  const statements = [];
  let released = false;
  const client = {
    async query(sql, values) {
      statements.push({ sql, values });
      return { rows: [] };
    },
    release() {
      released = true;
    }
  };
  const service = createBackupService({
    async connect() {
      return client;
    }
  });
  const data = {};
  const keys = [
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
  for (const key of keys) data[key] = [];
  data.liveProduction = [{
    id: "4",
    machine_id: "1",
    production_date: "2026-12-18",
    shift_name: "Shift 1",
    line_name: "LINE 1",
    part_name: "Part A",
    operator_name: "operator-1",
    machine_status: "Running",
    good_count: "30",
    reject_count: "5",
    target_count: "100",
    ng_counts_by_type: { Baret: 3, Dimensi: 2 },
    updated_at: "2026-12-18T02:15:00.000Z"
  }, {
    id: "5",
    machine_id: "1",
    production_date: "2026-12-18",
    shift_name: "Shift 2",
    line_name: "LINE 1",
    part_name: "Part A",
    operator_name: "operator-1",
    machine_status: "Running",
    good_count: "30",
    reject_count: "5",
    target_count: "100",
    updated_at: "2026-12-18T02:15:00.000Z"
  }];
  data.downtimeEvents = [{
    id: "2",
    machine_id: "1",
    production_date: "2026-12-18",
    line_name: "LINE 1",
    shift_name: "Shift 1",
    started_at: "2026-12-18T02:00:00.000Z",
    ended_at: "2026-12-18T02:15:00.000Z",
    reason: "Menunggu material",
    operator_user_id: "5",
    operator_name: "operator-1",
    created_at: "2026-12-18T02:15:00.000Z"
  }];

  const result = await service.restoreBackup({
    format: "oee-monitor-backup",
    formatVersion: 1,
    data
  });

  assert.equal(result.restored, true);
  assert.equal(statements[0].sql, "BEGIN");
  assert.ok(statements.some(function (entry) {
    return entry.sql.startsWith("TRUNCATE TABLE");
  }));
  const downtimeInsert = statements.find(function (entry) {
    return entry.sql.startsWith("INSERT INTO downtime_events");
  });
  assert.equal(downtimeInsert.values[0], "2");
  assert.equal(downtimeInsert.values[8], "5");
  const liveInsert = statements.find(function (entry) {
    return entry.sql.startsWith("INSERT INTO live_production");
  });
  assert.equal(liveInsert.values[11], JSON.stringify({ Baret: 3, Dimensi: 2 }));
  const legacyLiveInsert = statements.filter(function (entry) {
    return entry.sql.startsWith("INSERT INTO live_production");
  })[1];
  assert.equal(legacyLiveInsert.values[11], "{}");
  assert.equal(statements[statements.length - 1].sql, "COMMIT");
  assert.equal(released, true);
});

test("rolls back restore and releases the connection when restoration fails", async function () {
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql);
      if (sql.startsWith("TRUNCATE TABLE")) throw new Error("restore failed");
      return { rows: [] };
    },
    release() {}
  };
  const service = createBackupService({
    async connect() {
      return client;
    }
  });
  const data = {};
  for (const key of [
    "schemaMigrations", "machines", "productionReports", "liveProduction", "users",
    "masterMachines", "masterLines", "masterParts", "machineLinePartCombinations"
  ]) data[key] = [];

  await assert.rejects(
    service.restoreBackup({ format: "oee-monitor-backup", formatVersion: 1, data }),
    /restore failed/
  );
  assert.equal(statements[statements.length - 1], "ROLLBACK");
});
