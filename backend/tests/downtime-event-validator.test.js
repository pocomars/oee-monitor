const test = require("node:test");
const assert = require("node:assert/strict");
const {
  LiveProductionValidationError
} = require("../src/validators/live-production-validator");
const {
  validateDowntimeEvent,
  validateDowntimeEventFilters
} = require("../src/validators/downtime-event-validator");

const validEvent = {
  date: "2026-12-18",
  machine: "Mesin Packing 01",
  line: "LINE 1",
  shift: "Shift 1",
  startedAt: "2026-12-18T02:00:00.000Z",
  endedAt: "2026-12-18T02:15:30.000Z",
  reason: "Menunggu material"
};

test("normalizes a valid downtime event and keeps exact event times", function () {
  const event = validateDowntimeEvent(Object.assign({}, validEvent, {
    machine: " Mesin Packing 01 ",
    reason: " Menunggu material "
  }));
  assert.equal(event.machine, "Mesin Packing 01");
  assert.equal(event.reason, "Menunggu material");
  assert.equal(event.startedAt, validEvent.startedAt);
  assert.equal(event.endedAt, validEvent.endedAt);
});

test("rejects invalid downtime duration, date, shift, and reason", function () {
  assert.throws(function () {
    validateDowntimeEvent(Object.assign({}, validEvent, { endedAt: validEvent.startedAt }));
  }, /Waktu selesai harus setelah waktu mulai/);
  assert.throws(function () {
    validateDowntimeEvent(Object.assign({}, validEvent, { date: "2026-02-30" }));
  }, LiveProductionValidationError);
  assert.throws(function () {
    validateDowntimeEvent(Object.assign({}, validEvent, { startedAt: "2026-12-18 09:00" }));
  }, /tanggal dan waktu yang valid/);
  assert.throws(function () {
    validateDowntimeEvent(Object.assign({}, validEvent, { shift: "Shift X" }));
  }, /Shift harus berupa/);
  assert.throws(function () {
    validateDowntimeEvent(Object.assign({}, validEvent, { reason: " " }));
  }, /Alasan downtime wajib/);
});

test("validates downtime event filters and pagination", function () {
  assert.deepEqual(validateDowntimeEventFilters({
    date: "2026-12-18",
    machine: " Mesin Packing 01 ",
    page: "2"
  }), {
    date: "2026-12-18",
    machine: "Mesin Packing 01",
    page: 2
  });
  assert.throws(function () {
    validateDowntimeEventFilters({ page: "0" });
  }, /Halaman kejadian downtime tidak valid/);
});
