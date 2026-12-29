const PAGE_SIZE = 50;

class AuditValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "AuditValidationError";
  }
}

function createAuditLogService(databasePool) {
  return {
    async recordAuditEvent(event) {
      await databasePool.query(
        `INSERT INTO audit_logs (
           actor_user_id, actor_username, actor_role, action, entity_type, entity_id, details
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
        [
          event.actor.id,
          event.actor.username,
          event.actor.role,
          event.action,
          event.entityType,
          event.entityId === undefined || event.entityId === null ? null : String(event.entityId),
          JSON.stringify(event.details || {})
        ]
      );
    },

    async listAuditEvents(pageValue) {
      const parsedPage = pageValue === undefined ? 1 : Number(pageValue);
      if (!Number.isSafeInteger(parsedPage) || parsedPage < 1) {
        throw new AuditValidationError("Nomor halaman audit tidak valid.");
      }
      const countResult = await databasePool.query("SELECT COUNT(*)::int AS total FROM audit_logs");
      const total = countResult.rows[0].total;
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const page = Math.min(parsedPage, totalPages);
      const result = await databasePool.query(
        `SELECT id, actor_user_id AS "actorUserId", actor_username AS "actorUsername",
                actor_role AS "actorRole", action, entity_type AS "entityType",
                entity_id AS "entityId", details, created_at AS "createdAt"
           FROM audit_logs
          ORDER BY created_at DESC, id DESC
          LIMIT $1 OFFSET $2`,
        [PAGE_SIZE, (page - 1) * PAGE_SIZE]
      );
      return {
        events: result.rows,
        pagination: { page, pageSize: PAGE_SIZE, total, totalPages }
      };
    }
  };
}

const databasePool = {
  query: function (sql, values) {
    return require("../config/database").query(sql, values);
  }
};
const defaultService = createAuditLogService(databasePool);
module.exports = Object.assign({ AuditValidationError, createAuditLogService }, defaultService);
