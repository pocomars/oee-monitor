const ALLOWED_SHIFTS = new Set(["Shift 1", "Shift 2", "Shift 3"]);
const ALLOWED_STATUSES = new Set(["Running", "Stop", "Setup", "Selesai"]);

class LiveProductionValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "LiveProductionValidationError";
  }
}

function requireText(value, field, maxLength) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > maxLength) {
    throw new LiveProductionValidationError(field + " wajib diisi dan maksimal " + maxLength + " karakter.");
  }
  return text;
}

function requireCount(value, field, minimum) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum) {
    throw new LiveProductionValidationError(field + " harus berupa bilangan bulat minimal " + minimum + ".");
  }
  return value;
}

function validateNgCountsByType(value, rejectCount) {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new LiveProductionValidationError("Rincian jenis NG harus berupa objek.");
  }

  const categories = Object.keys(value);
  if (categories.length > 100) {
    throw new LiveProductionValidationError("Jenis NG dalam satu sesi tidak boleh lebih dari 100 kategori.");
  }

  const result = Object.create(null);
  let classifiedCount = 0;
  categories.forEach(function (category) {
    const name = category.trim();
    const count = value[category];
    if (!name || name.length > 60 || !Number.isSafeInteger(count) || count < 0) {
      throw new LiveProductionValidationError("Rincian jenis NG tidak valid.");
    }
    if (Object.prototype.hasOwnProperty.call(result, name)) {
      throw new LiveProductionValidationError("Rincian jenis NG memiliki kategori duplikat.");
    }
    if (count > rejectCount - classifiedCount) {
      throw new LiveProductionValidationError("Jumlah rincian jenis NG tidak boleh melebihi jumlah NG.");
    }
    result[name] = count;
    classifiedCount += count;
  });
  return result;
}

function validateProductionDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new LiveProductionValidationError("Tanggal produksi harus menggunakan format YYYY-MM-DD.");
  }
  const parsedDate = new Date(value + "T00:00:00.000Z");
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== value) {
    throw new LiveProductionValidationError("Tanggal produksi tidak valid.");
  }
  return value;
}

function validateLiveProductionInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new LiveProductionValidationError("Data live produksi harus berupa objek.");
  }

  if (!ALLOWED_SHIFTS.has(input.shift)) {
    throw new LiveProductionValidationError("Shift harus berupa Shift 1, Shift 2, atau Shift 3.");
  }
  if (!ALLOWED_STATUSES.has(input.status)) {
    throw new LiveProductionValidationError("Status mesin harus Running, Stop, Setup, atau Selesai.");
  }

  const rejectCount = requireCount(input.rejectCount, "Jumlah NG", 0);
  return {
    date: validateProductionDate(input.date),
    machine: requireText(input.machine, "Nama mesin", 60),
    line: requireText(input.line, "Nama line", 60),
    shift: input.shift,
    part: requireText(input.part, "Nama part", 80),
    operator: requireText(input.operator, "Nama operator", 60),
    status: input.status,
    goodCount: requireCount(input.goodCount, "Jumlah OK", 0),
    rejectCount: rejectCount,
    ngCountsByType: validateNgCountsByType(input.ngCountsByType, rejectCount),
    targetCount: requireCount(input.targetCount, "Target shift", 1)
  };
}

module.exports = {
  LiveProductionValidationError,
  validateLiveProductionInput,
  validateNgCountsByType,
  validateProductionDate
};
