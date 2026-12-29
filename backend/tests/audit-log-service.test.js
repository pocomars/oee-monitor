const test = require("node:test");
const assert = require("node:assert/strict");
const {
  AuditValidationError,
  createAuditLogService
} = require("../src/services/audit-log-service");

test("records actor, action, entity, and details without exposing unrelated request data", async function () {
  let queryArgs;
  const service = createAuditLogService({
    async query(sql, values) {
      queryArgs = { sql, values };
      return { rows: [] };
    }
  });

  await service.recordAuditEvent({
    actor: { id: 8, username: "admin", role: "admin" },
    action: "operator.created",
    entityType: "operator",
    entityId: 12,
    details: { username: "operator-1" }
  });

  assert.match(queryArgs.sql, /INSERT INTO audit_logs/);
  assert.deepEqual(queryArgs.values, [
    8, "admin", "admin", "operator.created", "operator", "12", '{"username":"operator-1"}'
  ]);
});

test("returns audit log pages newest-first with bounded page size", async function () {
  const calls = [];
  const service = createAuditLogService({
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.startsWith("SELECT COUNT")) return { rows: [{ total: 101 }] };
      return { rows: [{ id: 51, action: "operator.created" }] };
    }
  });

  const result = await service.listAuditEvents("2");

  assert.equal(result.pagination.page, 2);
  assert.equal(result.pagination.pageSize, 50);
  assert.equal(result.pagination.total, 101);
  assert.equal(result.pagination.totalPages, 3);
  assert.deepEqual(calls[1].values, [50, 50]);
  assert.match(calls[1].sql, /ORDER BY created_at DESC, id DESC/);
});

test("rejects invalid audit pagination", async function () {
  const service = createAuditLogService({ query: async function () { throw new Error("unexpected query"); } });
  await assert.rejects(service.listAuditEvents("0"), AuditValidationError);
});
