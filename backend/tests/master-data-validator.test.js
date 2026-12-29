const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MasterDataValidationError,
  validateActiveFlag,
  validateCatalogName,
  validateCombination,
  validateQrBaseUrl,
  validateRecordId
} = require("../src/validators/master-data-validator");

test("trims valid master data names", function () {
  assert.equal(validateCatalogName("machines", " Mesin A "), "Mesin A");
  assert.equal(validateCatalogName("lines", "Line 1"), "Line 1");
  assert.equal(validateCatalogName("parts", "Part-A"), "Part-A");
});

test("rejects unknown catalogs and invalid names", function () {
  assert.throws(function () { validateCatalogName("users", "Operator"); }, MasterDataValidationError);
  assert.throws(function () { validateCatalogName("machines", "  "); }, /Nama mesin wajib diisi/);
  assert.throws(function () { validateCatalogName("parts", "x".repeat(81)); }, /maksimal 80/);
});

test("validates linked IDs and active-state updates", function () {
  assert.deepEqual(validateCombination({ machineId: 1, lineId: 2, partId: 3 }), {
    machineId: 1,
    lineId: 2,
    partId: 3
  });
  assert.throws(function () {
    validateCombination({ machineId: "1", lineId: 2, partId: 3 });
  }, /Mesin tidak valid/);
  assert.equal(validateActiveFlag(false), false);
  assert.throws(function () { validateActiveFlag("false"); }, /Status aktif/);
  assert.equal(validateRecordId("12"), 12);
  assert.throws(function () { validateRecordId("0"); }, /ID master data/);
});

test("accepts only a valid base URL for operator QR codes", function () {
  assert.equal(validateQrBaseUrl(" http://192.168.1.20:3000/ "), "http://192.168.1.20:3000");
  assert.equal(validateQrBaseUrl("https://oee.example.com"), "https://oee.example.com");
  assert.throws(function () { validateQrBaseUrl("localhost:3000"); }, /Alamat QR/);
  assert.throws(function () { validateQrBaseUrl("ftp://server.local"); }, /Alamat QR/);
  assert.throws(function () { validateQrBaseUrl("http://user:pass@server.local"); }, /Alamat QR/);
  assert.throws(function () { validateQrBaseUrl("http://server.local/app"); }, /Alamat QR/);
});
