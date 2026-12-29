const authService = require("../services/auth-service");
const { revokeSessionsForUser } = require("../middleware/authentication");
const { recordAuditEvent } = require("../services/audit-log-service");

async function listOperators(req, res, next) {
  try {
    const operators = await authService.listOperators();
    res.json({ operators: operators });
  } catch (error) {
    next(error);
  }
}

async function createOperator(req, res, next) {
  try {
    const operator = await authService.createOperator(
      req.body && req.body.username,
      req.body && req.body.password
    );
    await recordAuditEvent({
      actor: req.user,
      action: "operator.created",
      entityType: "operator",
      entityId: operator.id,
      details: { username: operator.username, role: operator.role }
    });
    res.status(201).json({ operator: operator });
  } catch (error) {
    next(error);
  }
}

async function setOperatorActive(req, res, next) {
  const id = Number(req.params.id);
  const isActive = req.body && req.body.isActive;
  if (!Number.isSafeInteger(id) || id < 1 || typeof isActive !== "boolean") {
    return res.status(400).json({ error: "ID operator atau status akun tidak valid." });
  }

  try {
    const operator = await authService.setOperatorActive(id, isActive);
    if (!operator) return res.status(404).json({ error: "Akun operator tidak ditemukan." });
    await recordAuditEvent({
      actor: req.user,
      action: isActive ? "operator.activated" : "operator.deactivated",
      entityType: "operator",
      entityId: operator.id,
      details: { username: operator.username, isActive: operator.is_active }
    });
    if (!isActive) revokeSessionsForUser(operator.id);
    return res.json({ operator: operator });
  } catch (error) {
    return next(error);
  }
}

module.exports = { createOperator, listOperators, setOperatorActive };
