const reportsService = require("../services/reports-service");
const exportService = require("../services/report-export-service");
const { validateReportFilters } = require("../validators/report-validator");

async function exportExcel(req, res, next) {
  try {
    const reports = await reportsService.listReports(req.query);
    const file = await exportService.createExcelBuffer(reports);
    res.set({
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="laporan-oee.xlsx"',
      "Content-Length": file.length
    });
    res.send(file);
  } catch (error) {
    next(error);
  }
}

async function exportPdf(req, res, next) {
  try {
    const filters = validateReportFilters(req.query);
    const reports = await reportsService.listReports(filters);
    const file = await exportService.createPdfBuffer(reports, filters);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="laporan-oee.pdf"',
      "Content-Length": file.length
    });
    res.send(file);
  } catch (error) {
    next(error);
  }
}

module.exports = { exportExcel, exportPdf };
