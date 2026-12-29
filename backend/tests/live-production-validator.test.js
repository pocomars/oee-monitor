const test = require("node:test");
const assert = require("node:assert/strict");
const {
  LiveProductionValidationError,
  validateLiveProductionInput
} = require("../src/validators/live-production-validator");

const validEntry = {
  date: "2026-12-01",
  machine: "Mesin Packing 01",
  line: "LINE 1",
  shift: "Shift 1",
  part: "Part A-01",
  operator: "Budi",
  status: "Running",
  goodCount: 950,
  rejectCount: 12,
  targetCount: 1200
};

test("normalizes valid live production input", function () {
  const entry = validateLiveProductionInput(Object.assign({}, validEntry, { machine: " Mesin Packing 01 " }));
  assert.equal(entry.machine, "Mesin Packing 01");
  assert.equal(entry.goodCount, 950);
});

test("accepts Selesai as a machine status", function () {
  const entry = validateLiveProductionInput(Object.assign({}, validEntry, { status: "Selesai" }));
  assert.equal(entry.status, "Selesai");
});

test("rejects unsupported machine status", function () {
  assert.throws(function () {
    validateLiveProductionInput(Object.assign({}, validEntry, { status: "Unknown" }));
  }, LiveProductionValidationError);
});

test("rejects invalid counts and empty part names", function () {
  assert.throws(function () {
    validateLiveProductionInput(Object.assign({}, validEntry, { goodCount: -1 }));
  }, /Jumlah OK/);
  assert.throws(function () {
    validateLiveProductionInput(Object.assign({}, validEntry, { part: " " }));
  }, /Nama part wajib/);
  assert.throws(function () {
    validateLiveProductionInput(Object.assign({}, validEntry, { line: " " }));
  }, /Nama line wajib/);
});

test("validates NG category totals against the reject count", function () {
  const entry = validateLiveProductionInput(Object.assign({}, validEntry, {
    ngCountsByType: { " Baret ": 7, "Dimensi": 5 }
  }));
  assert.deepEqual(Object.assign({}, entry.ngCountsByType), { Baret: 7, Dimensi: 5 });
  const unusedCategory = validateLiveProductionInput(Object.assign({}, validEntry, {
    ngCountsByType: { "Retak": 0 }
  }));
  assert.equal(unusedCategory.ngCountsByType.Retak, 0);

  assert.throws(function () {
    validateLiveProductionInput(Object.assign({}, validEntry, {
      ngCountsByType: { Baret: 13 }
    }));
  }, /tidak boleh melebihi jumlah NG/);
  assert.throws(function () {
    validateLiveProductionInput(Object.assign({}, validEntry, {
      ngCountsByType: { " ": 1 }
    }));
  }, /Rincian jenis NG tidak valid/);
  assert.throws(function () {
    validateLiveProductionInput(Object.assign({}, validEntry, {
      ngCountsByType: null
    }));
  }, /Rincian jenis NG harus berupa objek/);
});
