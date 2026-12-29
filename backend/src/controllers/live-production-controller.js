const liveProductionService = require("../services/live-production-service");
const { recordAuditEvent } = require("../services/audit-log-service");

async function listLiveProduction(req, res, next) {
  try {
    const entries = await liveProductionService.listLiveProduction(req.query.date);
    res.json({ entries: entries });
  } catch (error) {
    next(error);
  }
}

async function getLiveProductionSession(req, res, next) {
  try {
    const entry = await liveProductionService.getLiveProductionSession(
      req.query.date,
      req.query.machine,
      req.query.line,
      req.query.shift
    );
    res.json({ entry: entry });
  } catch (error) {
    next(error);
  }
}

async function saveLiveProduction(req, res, next) {
  try {
    const input = Object.assign({}, req.body, { operator: req.user.username });
    const entry = await liveProductionService.saveLiveProduction(input);
    await recordAuditEvent({
      actor: req.user,
      action: "live_production.updated",
      entityType: "live_production",
      entityId: [entry.machineName, entry.line, entry.date, entry.shift].join("|"),
      details: {
        machine: entry.machineName,
        line: entry.line,
        date: entry.date,
        shift: entry.shift,
        status: entry.status,
        goodCount: entry.goodCount,
        rejectCount: entry.rejectCount,
        ngCountsByType: entry.ngCountsByType,
        targetCount: entry.targetCount
      }
    });
    res.status(200).json({ entry: entry });
  } catch (error) {
    next(error);
  }
}

async function completeLiveProduction(req, res, next) {
  try {
    const input = Object.assign({}, req.body, {
      operator: req.user.username,
      status: "Selesai"
    });
    const result = await liveProductionService.completeLiveProduction(input);
    await recordAuditEvent({
      actor: req.user,
      action: "production_report.completed",
      entityType: "production_report",
      entityId: result.report.id,
      details: {
        date: result.report.date,
        machine: result.report.machine,
        shift: result.report.shift,
        totalCount: result.report.totalCount,
        goodCount: result.report.goodCount
      }
    });
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

async function listUnreportedCompletedSessions(req, res, next) {
  try {
    const operatorName = req.user.role === "operator" ? req.user.username : null;
    const sessions = await liveProductionService.listUnreportedCompletedSessions(operatorName);
    res.json({ sessions: sessions });
  } catch (error) {
    next(error);
  }
}

async function createReportForCompletedSession(req, res, next) {
  try {
    const operatorName = req.user.role === "operator" ? req.user.username : null;
    const report = await liveProductionService.createReportForCompletedSession(req.body, operatorName);
    await recordAuditEvent({
      actor: req.user,
      action: "production_report.completed",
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

module.exports = {
  completeLiveProduction,
  createReportForCompletedSession,
  getLiveProductionSession,
  listLiveProduction,
  listUnreportedCompletedSessions,
  saveLiveProduction
};
