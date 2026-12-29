const test = require("node:test");
const assert = require("node:assert/strict");
const { ValidationError, validateReportFilters, validateReportInput } = require("../src/validators/report-validator");

const validReport = {
  date: "2026-11-30",
  machine: "Mesin Packing 01",
  shift: "Shift 1",
  plannedMinutes: 450,
  downtimeMinutes: 45,
  downtimeReason: "Menunggu material",
  cycleSeconds: 2.5,
  totalCount: 6000,
  goodCount: 5920
};

test("normalizes valid report input", function () {
  const report = validateReportInput(Object.assign({}, validReport, { machine: "  Mesin Packing 01  " }));
  assert.equal(report.machine, "Mesin Packing 01");
  assert.equal(report.downtimeMinutes, 45);
});

test("rejects invalid calendar dates", function () {
  assert.throws(function () {
    validateReportInput(Object.assign({}, validReport, { date: "2026-02-30" }));
  }, ValidationError);
});

test("rejects downtime longer than planned production", function () {
  assert.throws(function () {
    validateReportInput(Object.assign({}, validReport, { downtimeMinutes: 451 }));
  }, /Downtime tidak boleh lebih lama/);
});

test("requires a reason when downtime is reported", function () {
  assert.throws(function () {
    validateReportInput(Object.assign({}, validReport, { downtimeReason: " " }));
  }, /Alasan downtime wajib diisi/);
});

test("rejects good counts greater than total production", function () {
  assert.throws(function () {
    validateReportInput(Object.assign({}, validReport, { goodCount: 6001 }));
  }, /tidak boleh melebihi/);
});

  test("normalizes report pagination and search filters", function () {
    const filters = validateReportFilters({
      page: "3",
      pageSize: "25",
      search: "  Mesin Packing  "
    });
    assert.equal(filters.page, 3);
    assert.equal(filters.pageSize, 25);
    assert.equal(filters.search, "Mesin Packing");
  });

  test("rejects invalid report pagination", function () {
    assert.throws(function () {
      validateReportFilters({ page: "0" });
    }, /Halaman tidak valid/);
    assert.throws(function () {
      validateReportFilters({ pageSize: "101" });
    }, /Ukuran halaman tidak valid/);
  });
