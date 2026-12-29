const CATALOG_TYPES = Object.freeze({
  machines: { label: "Nama mesin", maxLength: 60 },
  lines: { label: "Nama line", maxLength: 60 },
  parts: { label: "Nama part", maxLength: 80 }
});

class MasterDataValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "MasterDataValidationError";
  }
}

class DuplicateMasterDataError extends Error {
  constructor() {
    super("Nama master data atau kombinasi tersebut sudah ada.");
    this.name = "DuplicateMasterDataError";
  }
}

function validateCatalogType(type) {
  if (!Object.prototype.hasOwnProperty.call(CATALOG_TYPES, type)) {
    throw new MasterDataValidationError("Jenis master data tidak valid.");
  }
  return CATALOG_TYPES[type];
}

function validateCatalogName(type, value) {
  const catalog = validateCatalogType(type);
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > catalog.maxLength) {
    throw new MasterDataValidationError(catalog.label + " wajib diisi dan maksimal " + catalog.maxLength + " karakter.");
  }
  return name;
}

function validatePositiveId(value, field) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) {
    throw new MasterDataValidationError(field + " tidak valid.");
  }
  return value;
}

function validateCombination(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new MasterDataValidationError("Kombinasi mesin, line, dan part harus berupa objek.");
  }
  return {
    machineId: validatePositiveId(input.machineId, "Mesin"),
    lineId: validatePositiveId(input.lineId, "Line"),
    partId: validatePositiveId(input.partId, "Part")
  };
}

function validateActiveFlag(value) {
  if (typeof value !== "boolean") {
    throw new MasterDataValidationError("Status aktif harus berupa boolean.");
  }
  return value;
}

function validateRecordId(value) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new MasterDataValidationError("ID master data tidak valid.");
  }
  return id;
}

function validateQrBaseUrl(value) {
  const input = typeof value === "string" ? value.trim() : "";
  if (!input || input.length > 255) {
    throw new MasterDataValidationError("Alamat server untuk QR tidak valid.");
  }

  let url;
  try {
    url = new URL(input);
  } catch (error) {
    throw new MasterDataValidationError("Masukkan alamat server yang lengkap, termasuk http:// atau https://.");
  }

  if ((url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new MasterDataValidationError("Alamat QR hanya boleh berisi alamat dasar server, tanpa path atau kredensial.");
  }
  return url.origin;
}

module.exports = {
  DuplicateMasterDataError,
  MasterDataValidationError,
  validateActiveFlag,
  validateCatalogName,
  validateCatalogType,
  validateCombination,
  validateQrBaseUrl,
  validateRecordId
};
