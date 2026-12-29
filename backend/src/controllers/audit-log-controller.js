const auditLogService = require("../services/audit-log-service");

async function listAuditEvents(req, res, next) {
  try {
    res.json(await auditLogService.listAuditEvents(req.query.page));
  } catch (error) {
    next(error);
  }
}

module.exports = { listAuditEvents };
