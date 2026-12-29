const test = require("node:test");
const assert = require("node:assert/strict");
const { createDowntimeEventsService } = require("../src/services/downtime-events-service");

const eventInput = {
  date: "2026-12-18",
  machine: "Mesin Packing 01",
  line: "LINE 1",
  shift: "Shift 1",
  startedAt: "2026-12-18T02:00:00.000Z",
  endedAt: "2026-12-18T02:15:00.000Z",
  reason: "Menunggu material"
};

test("creates a downtime event only for an active machine-line combination", async function () {
  const statements = [];
  let released = false;
  const client = {
    async query(sql) {
      statements.push(sql);
      if (sql.startsWith("SELECT 1")) return { rowCount: 1, rows: [{}] };
      if (sql.startsWith("INSERT INTO machines")) return { rows: [{ id: 9 }] };
      if (sql.startsWith("INSERT INTO downtime_events")) {
        return {
          rows: [{
            id: 3,
            production_date: eventInput.date,
            line_name: eventInput.line,
            shift_name: eventInput.shift,
            started_at: eventInput.startedAt,
            ended_at: eventInput.endedAt,
            duration_minutes: "15",
            reason: eventInput.reason,
            operator_name: "operator-1",
            created_at: eventInput.endedAt
          }]
        };
      }
      return { rows: [] };
    },
    release() { released = true; }
  };
  const service = createDowntimeEventsService({
    async connect() { return client; }
  });

  const event = await service.createDowntimeEvent(eventInput, {
    id: 4,
    username: "operator-1"
  });

  assert.equal(event.id, "3");
  assert.equal(event.machine, eventInput.machine);
  assert.equal(event.durationMinutes, 15);
  assert.equal(statements[0], "BEGIN");
  assert.equal(statements[statements.length - 1], "COMMIT");
  assert.equal(released, true);
});

test("rolls back when machine-line combination is inactive", async function () {
  const statements = [];
  const client = {
    async query(sql) {
      statements.push(sql);
      if (sql.startsWith("SELECT 1")) return { rowCount: 0, rows: [] };
      return { rows: [] };
    },
    release() {}
  };
  const service = createDowntimeEventsService({
    async connect() { return client; }
  });

  await assert.rejects(
    service.createDowntimeEvent(eventInput, { id: 4, username: "operator-1" }),
    /kombinasi master data yang aktif/
  );
  assert.equal(statements[statements.length - 1], "ROLLBACK");
});

test("lists event pages and computes total duration for all matching events", async function () {
  const calls = [];
  const service = createDowntimeEventsService({
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.startsWith("SELECT COUNT")) return { rows: [{ total: 1 }] };
      if (sql.startsWith("SELECT COALESCE")) return { rows: [{ duration_minutes: "15" }] };
      return {
        rows: [{
          id: 3,
          production_date: eventInput.date,
          machine_name: eventInput.machine,
          line_name: eventInput.line,
          shift_name: eventInput.shift,
          started_at: eventInput.startedAt,
          ended_at: eventInput.endedAt,
          duration_minutes: "15",
          reason: eventInput.reason,
          operator_name: "operator-1",
          created_at: eventInput.endedAt
        }]
      };
    }
  });

  const result = await service.listDowntimeEvents({ date: eventInput.date, page: "1" });
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].reason, eventInput.reason);
  assert.equal(result.summary.durationMinutes, 15);
  assert.equal(result.pagination.total, 1);
  assert.match(calls[2].sql, /ORDER BY e.started_at DESC, e.id DESC/);
});
