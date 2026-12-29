const express = require("express");
const pool = require("../config/database");
const reportsController = require("../controllers/reports-controller");
const reportExportsController = require("../controllers/report-exports-controller");
const liveProductionController = require("../controllers/live-production-controller");
const authController = require("../controllers/auth-controller");
const adminUsersController = require("../controllers/admin-users-controller");
const masterDataController = require("../controllers/master-data-controller");
const masterDataQrController = require("../controllers/master-data-qr-controller");
const backupController = require("../controllers/backup-controller");
const auditLogController = require("../controllers/audit-log-controller");
const downtimeEventsController = require("../controllers/downtime-events-controller");
const { requireAuthentication, requireRole } = require("../middleware/authentication");

const router = express.Router();

router.get("/health", async function (req, res, next) {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected" });
  } catch (error) {
    next(error);
  }
});

router.post("/auth/login", authController.login);
router.get("/auth/me", requireAuthentication, authController.currentUser);
router.post("/auth/logout", requireAuthentication, authController.logout);

router.use(requireAuthentication);
router.get("/master-data/options", masterDataController.listOperatorOptions);
router.get("/downtime-events", downtimeEventsController.listDowntimeEvents);
router.post("/downtime-events", function (req, res, next) {
  if (!req.user || !["admin", "operator"].includes(req.user.role)) {
    return res.status(403).json({ error: "Akses hanya untuk admin atau operator." });
  }
  return downtimeEventsController.createDowntimeEvent(req, res, next);
});
router.get("/admin/operators", requireRole("admin"), adminUsersController.listOperators);
router.get("/admin/audit-logs", requireRole("admin"), auditLogController.listAuditEvents);
router.post("/admin/operators", requireRole("admin"), adminUsersController.createOperator);
router.patch("/admin/operators/:id", requireRole("admin"), adminUsersController.setOperatorActive);
router.get("/admin/backup", requireRole("admin"), backupController.downloadBackup);
router.post("/admin/backup/restore", requireRole("admin"), backupController.restoreBackup);
router.get("/admin/master-data", requireRole("admin"), masterDataController.listMasterData);
router.post("/admin/master-data/combinations", requireRole("admin"), masterDataController.createCombination);
router.patch("/admin/master-data/combinations/:id", requireRole("admin"), masterDataController.setCombinationActive);
router.get("/admin/master-data/combinations/:id/qr", requireRole("admin"), masterDataQrController.renderOperatorQr);
router.post("/admin/master-data/:type", requireRole("admin"), masterDataController.createCatalogItem);
router.patch("/admin/master-data/:type/:id", requireRole("admin"), masterDataController.setCatalogItemActive);

router.get("/reports/analytics/machines", reportsController.listMachineStats);
router.get("/reports/analytics/downtime", reportsController.listDowntimeSummary);
router.get("/reports", reportsController.listReports);
router.post("/reports", reportsController.createReport);
router.get("/live-production/session", liveProductionController.getLiveProductionSession);
router.get("/live-production", liveProductionController.listLiveProduction);
router.get("/live-production/completed/unreported", liveProductionController.listUnreportedCompletedSessions);
router.post("/live-production/completed/report", function (req, res, next) {
  if (!req.user || !["admin", "operator"].includes(req.user.role)) {
    return res.status(403).json({ error: "Akses hanya untuk admin atau operator." });
  }
  return liveProductionController.createReportForCompletedSession(req, res, next);
});
router.post("/live-production/complete", requireRole("operator"), liveProductionController.completeLiveProduction);
router.post("/live-production", requireRole("operator"), liveProductionController.saveLiveProduction);
router.get("/reports/export/excel", reportExportsController.exportExcel);
router.get("/reports/export/pdf", reportExportsController.exportPdf);

router.use(function (req, res) {
  res.status(404).json({ error: "Endpoint API tidak ditemukan." });
});

module.exports = router;
