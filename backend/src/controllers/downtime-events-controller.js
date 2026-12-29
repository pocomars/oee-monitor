const downtimeEventsService = require("../services/downtime-events-service");
const { recordAuditEvent } = require("../services/audit-log-service");

async function listDowntimeEvents(req, res, next) {
  try {
    res.json(await downtimeEventsService.listDowntimeEvents(req.query));
  } catch (error) {
    next(error);
  }
}

async function createDowntimeEvent(req, res, next) {
  try {
    const event = await downtimeEventsService.createDowntimeEvent(req.body, req.user);
    await recordAuditEvent({
      actor: req.user,
      action: "downtime_event.created",
      entityType: "downtime_event",
      entityId: event.id,
      details: {
        machine: event.machine,
        line: event.line,
        date: event.date,
        shift: event.shift,
        startedAt: event.startedAt,
        endedAt: event.endedAt,
        durationMinutes: event.durationMinutes,
        reason: event.reason
      }
    });
    res.status(201).json({ event: event });
  } catch (error) {
    next(error);
  }
}

module.exports = { createDowntimeEvent, listDowntimeEvents };
