const reportsService = require("../services/reports-service");
const reportAnalyticsService = require("../services/report-analytics-service");
const { recordAuditEvent } = require("../services/audit-log-service");

async function listReports(req, res, next) {
  try {
    const result = await reportsService.listReportsPage(req.query);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

async function listMachineStats(req, res, next) {
  try {
    res.json(await reportAnalyticsService.listMachineStats(req.query));
  } catch (error) {
    next(error);
  }
}

async function listDowntimeSummary(req, res, next) {
  try {
    res.json(await reportAnalyticsService.listDowntimeSummary(req.query));
  } catch (error) {
    next(error);
  }
}

async function createReport(req, res, next) {
  try {
    const report = await reportsService.createReport(req.body);
    await recordAuditEvent({
      actor: req.user,
      action: "production_report.created",
      entityType: "production_report",
      entityId: report.id,
      details: {
        date: report.date,
        machine: report.machine,
        shift: report.shift,
        totalCount: report.totalCount,
        goodCount: report.goodCount
      }
    });
    res.status(201).json({ report: report });
  } catch (error) {
    next(error);
  }
}

module.exports = { listDowntimeSummary, listMachineStats, listReports, createReport };
