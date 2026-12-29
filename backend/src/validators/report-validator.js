const ALLOWED_SHIFTS = new Set(["Shift 1", "Shift 2", "Shift 3"]);

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ValidationError";
  }
}

function requireNumber(value, field, options) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new ValidationError(field + " harus berupa angka yang valid.");
  }
  if (options.integer && !Number.isSafeInteger(value)) {
    throw new ValidationError(field + " harus berupa bilangan bulat yang valid.");
  }
  if (options.min !== undefined && value < options.min) {
    throw new ValidationError(field + " tidak boleh kurang dari " + options.min + ".");
  }
  if (options.max !== undefined && value > options.max) {
    throw new ValidationError(field + " tidak boleh lebih dari " + options.max + ".");
  }
  return value;
}

function validateDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ValidationError("Tanggal produksi harus menggunakan format YYYY-MM-DD.");
  }
  const parsedDate = new Date(value + "T00:00:00.000Z");
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== value) {
    throw new ValidationError("Tanggal produksi tidak valid.");
  }
  return value;
}

function validateReportFilters(filters) {
  const input = filters || {};
  const result = {};

  if (input.date !== undefined && input.date !== "") {
    result.date = validateDate(input.date);
  }
  if (input.machine !== undefined && input.machine !== "") {
    if (typeof input.machine !== "string" || input.machine.trim().length > 60) {
      throw new ValidationError("Filter mesin tidak valid.");
    }
    result.machine = input.machine.trim();
  }
  if (input.shift !== undefined && input.shift !== "") {
    if (!ALLOWED_SHIFTS.has(input.shift)) {
      throw new ValidationError("Filter shift tidak valid.");
    }
    result.shift = input.shift;
  }
  if (input.search !== undefined && input.search !== "") {
    if (typeof input.search !== "string" || input.search.trim().length > 100) {
      throw new ValidationError("Kata pencarian tidak valid.");
    }
    result.search = input.search.trim();
  }

  result.page = requirePositiveIntegerFilter(input.page, "Halaman", 1);
  result.pageSize = requirePositiveIntegerFilter(input.pageSize, "Ukuran halaman", 20, 100);

  return result;
}

function requirePositiveIntegerFilter(value, label, defaultValue, max) {
  if (value === undefined || value === null || value === "") return defaultValue;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || (max && parsed > max)) {
    throw new ValidationError(label + " tidak valid.");
  }
  return parsed;
}

function validateReportInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ValidationError("Isi laporan harus berupa objek.");
  }

  const machine = typeof input.machine === "string" ? input.machine.trim() : "";
  if (!machine || machine.length > 60) {
    throw new ValidationError("Nama mesin wajib diisi dan maksimal 60 karakter.");
  }

  const date = validateDate(input.date);

  if (!ALLOWED_SHIFTS.has(input.shift)) {
    throw new ValidationError("Shift harus berupa Shift 1, Shift 2, atau Shift 3.");
  }

  const plannedMinutes = requireNumber(input.plannedMinutes, "Waktu produksi terencana", { min: 1, max: 2147483647, integer: true });
  const downtimeMinutes = requireNumber(input.downtimeMinutes, "Downtime", { min: 0, max: 2147483647, integer: true });
  const cycleSeconds = requireNumber(input.cycleSeconds, "Ideal cycle time", { min: 0.01, max: 99999999.99 });
  const totalCount = requireNumber(input.totalCount, "Jumlah produksi total", { min: 0, integer: true });
  const goodCount = requireNumber(input.goodCount, "Jumlah produk baik", { min: 0, integer: true });
  const downtimeReason = typeof input.downtimeReason === "string" ? input.downtimeReason.trim() : "";

  if (downtimeMinutes > plannedMinutes) {
    throw new ValidationError("Downtime tidak boleh lebih lama dari waktu produksi terencana.");
  }
  if (goodCount > totalCount) {
    throw new ValidationError("Jumlah produk baik tidak boleh melebihi jumlah produksi total.");
  }
  if (downtimeMinutes > 0 && !downtimeReason) {
    throw new ValidationError("Alasan downtime wajib diisi jika durasinya lebih dari nol.");
  }
  if (downtimeReason.length > 100) {
    throw new ValidationError("Alasan downtime maksimal 100 karakter.");
  }
  if (Math.abs(cycleSeconds * 100 - Math.round(cycleSeconds * 100)) > 1e-8) {
    throw new ValidationError("Ideal cycle time maksimal memiliki dua angka desimal.");
  }

  return {
    date: date,
    machine: machine,
    shift: input.shift,
    plannedMinutes: plannedMinutes,
    downtimeMinutes: downtimeMinutes,
    downtimeReason: downtimeReason,
    cycleSeconds: cycleSeconds,
    totalCount: totalCount,
    goodCount: goodCount
  };
}

module.exports = { ValidationError, validateReportFilters, validateReportInput };
