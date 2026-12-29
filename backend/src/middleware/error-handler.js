const { ValidationError } = require("../validators/report-validator");
const { LiveProductionValidationError } = require("../validators/live-production-validator");
const { AuthInputError, DuplicateUsernameError } = require("../validators/auth-validator");
const { DuplicateMasterDataError, MasterDataValidationError } = require("../validators/master-data-validator");
const { BackupValidationError } = require("../services/backup-service");
const { AuditValidationError } = require("../services/audit-log-service");

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof AuthInputError || error instanceof ValidationError ||
      error instanceof BackupValidationError || error instanceof AuditValidationError ||
      error instanceof LiveProductionValidationError || error instanceof MasterDataValidationError) {
    return res.status(400).json({ error: error.message });
  }

  if (error instanceof DuplicateUsernameError || error instanceof DuplicateMasterDataError) {
    return res.status(409).json({ error: error.message });
  }

  if (error.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Body JSON tidak valid." });
  }

  if (error.type === "entity.too.large") {
    return res.status(413).json({ error: "Ukuran request terlalu besar." });
  }

  console.error("API error:", error);
  return res.status(500).json({ error: "Terjadi kesalahan pada server." });
}

module.exports = errorHandler;
