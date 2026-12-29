const test = require("node:test");
const assert = require("node:assert/strict");
const ExcelJS = require("exceljs");
const { createExcelBuffer, createPdfBuffer } = require("../src/services/report-export-service");

const sampleReports = [{
  id: "1",
  date: "2026-11-30",
  machine: "DEMO - Packing Line 01",
  shift: "Shift 1",
  plannedMinutes: 450,
  downtimeMinutes: 45,
  downtimeReason: "Ganti material",
  cycleSeconds: 2.5,
  totalCount: 9720,
  goodCount: 9600,
  availability: 0.9,
  performance: 1,
  quality: 9600 / 9720,
  oee: 0.9 * (9600 / 9720)
}];

test("creates a valid Excel workbook with report values", async function () {
  const buffer = await createExcelBuffer(sampleReports);
  assert.equal(buffer.subarray(0, 2).toString(), "PK");

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.getWorksheet("Laporan OEE");
  assert.equal(sheet.getCell("B2").value, "DEMO - Packing Line 01");
  assert.ok(Math.abs(sheet.getCell("M2").value - sampleReports[0].oee) < 1e-10);
});

test("creates a readable PDF document", async function () {
  const buffer = await createPdfBuffer(sampleReports, {});
  assert.equal(buffer.subarray(0, 5).toString(), "%PDF-");
  assert.ok(buffer.length > 1000);
  assert.equal((buffer.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length, 1);
});
