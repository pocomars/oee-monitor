const {
  LiveProductionValidationError,
  validateProductionDate
} = require("./live-production-validator");

const ALLOWED_SHIFTS = new Set(["Shift 1", "Shift 2", "Shift 3"]);

function validateEventTimestamp(value, field) {
  const timestampPattern =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
  if (typeof value !== "string" || !timestampPattern.test(value) || Number.isNaN(Date.parse(value))) {
    throw new LiveProductionValidationError(field + " harus berupa tanggal dan waktu yang valid.");
  }
  return new Date(value).toISOString();
}

function validateDowntimeEvent(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new LiveProductionValidationError("Data kejadian downtime tidak valid.");
  }
  if (!ALLOWED_SHIFTS.has(input.shift)) {
    throw new LiveProductionValidationError("Shift harus berupa Shift 1, Shift 2, atau Shift 3.");
  }

  const machine = typeof input.machine === "string" ? input.machine.trim() : "";
  const line = typeof input.line === "string" ? input.line.trim() : "";
  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (!machine || machine.length > 60) {
    throw new LiveProductionValidationError("Nama mesin wajib diisi dan maksimal 60 karakter.");
  }
  if (!line || line.length > 60) {
    throw new LiveProductionValidationError("Nama line wajib diisi dan maksimal 60 karakter.");
  }
  if (!reason || reason.length > 250) {
    throw new LiveProductionValidationError("Alasan downtime wajib diisi dan maksimal 250 karakter.");
  }

  const startedAt = validateEventTimestamp(input.startedAt, "Waktu mulai");
  const endedAt = validateEventTimestamp(input.endedAt, "Waktu selesai");
  const durationMinutes = (Date.parse(endedAt) - Date.parse(startedAt)) / 60000;
  if (durationMinutes <= 0) {
    throw new LiveProductionValidationError("Waktu selesai harus setelah waktu mulai.");
  }

  return {
    date: validateProductionDate(input.date),
    machine,
    line,
    shift: input.shift,
    startedAt,
    endedAt,
    reason
  };
}

function validateDowntimeEventFilters(filters) {
  const input = filters || {};
  const result = {};
  if (input.date !== undefined && input.date !== "") {
    result.date = validateProductionDate(input.date);
  }
  if (input.machine !== undefined && input.machine !== "") {
    if (typeof input.machine !== "string" || input.machine.trim().length > 60) {
      throw new LiveProductionValidationError("Filter mesin tidak valid.");
    }
    result.machine = input.machine.trim();
  }
  const page = input.page === undefined || input.page === "" ? 1 : Number(input.page);
  if (!Number.isSafeInteger(page) || page < 1) {
    throw new LiveProductionValidationError("Halaman kejadian downtime tidak valid.");
  }
  result.page = page;
  return result;
}

module.exports = { validateDowntimeEvent, validateDowntimeEventFilters };
