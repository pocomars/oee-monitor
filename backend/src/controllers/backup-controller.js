const backupService = require("../services/backup-service");
const { recordAuditEvent } = require("../services/audit-log-service");

async function downloadBackup(req, res, next) {
  try {
    const backup = await backupService.createBackup();
    const timestamp = backup.generatedAt.replace(/[:.]/g, "-");
    const filename = "oee-monitor-backup-" + timestamp + ".json";

    res
      .status(200)
      .type("application/json")
      .set("Cache-Control", "no-store")
      .attachment(filename)
      .send(JSON.stringify(backup));
  } catch (error) {
    next(error);
  }
}

async function restoreBackup(req, res, next) {
  try {
    const result = await backupService.restoreBackup(req.body);
    await recordAuditEvent({
      actor: req.user,
      action: "backup.restored",
      entityType: "application_backup",
      details: result.counts
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

module.exports = { downloadBackup, restoreBackup };
