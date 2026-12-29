const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");

async function createExcelBuffer(reports) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "OEE Monitor";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Laporan OEE", {
    views: [{ state: "frozen", ySplit: 1 }]
  });
  sheet.columns = [
    { header: "Tanggal", key: "date", width: 14 },
    { header: "Mesin / lini", key: "machine", width: 28 },
    { header: "Shift", key: "shift", width: 14 },
    { header: "Waktu terencana (menit)", key: "plannedMinutes", width: 24 },
    { header: "Downtime (menit)", key: "downtimeMinutes", width: 18 },
    { header: "Alasan downtime", key: "downtimeReason", width: 28 },
    { header: "Cycle time (detik/unit)", key: "cycleSeconds", width: 22 },
    { header: "Produksi total (unit)", key: "totalCount", width: 21 },
    { header: "Produk baik (unit)", key: "goodCount", width: 19 },
    { header: "Availability", key: "availability", width: 16 },
    { header: "Performance", key: "performance", width: 16 },
    { header: "Quality", key: "quality", width: 14 },
    { header: "OEE", key: "oee", width: 14 }
  ];

  sheet.getRow(1).height = 28;
  sheet.getRow(1).eachCell(function (cell) {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF155E54" } };
    cell.alignment = { vertical: "middle", wrapText: true };
  });

  reports.forEach(function (report) {
    sheet.addRow({
      date: new Date(report.date + "T00:00:00.000Z"),
      machine: report.machine,
      shift: report.shift,
      plannedMinutes: report.plannedMinutes,
      downtimeMinutes: report.downtimeMinutes,
      downtimeReason: report.downtimeReason,
      cycleSeconds: report.cycleSeconds,
      totalCount: report.totalCount,
      goodCount: report.goodCount,
      availability: report.availability,
      performance: report.performance,
      quality: report.quality,
      oee: report.oee
    });
  });

  sheet.getColumn("date").numFmt = "dd/mm/yyyy";
  ["availability", "performance", "quality", "oee"].forEach(function (key) {
    sheet.getColumn(key).numFmt = "0.0%";
  });
  sheet.autoFilter = { from: "A1", to: "M1" };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function createPdfBuffer(reports, filters) {
  return new Promise(function (resolve, reject) {
    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margins: { top: 38, right: 38, bottom: 42, left: 38 },
      bufferPages: true
    });
    const chunks = [];
    const columns = [
      { title: "Tanggal", width: 78 },
      { title: "Mesin / lini", width: 245 },
      { title: "Shift", width: 55 },
      { title: "Waktu aktif", width: 110 },
      { title: "Kecepatan", width: 95 },
      { title: "Produk baik", width: 90 },
      { title: "OEE", width: 90 }
    ];
    const margin = 38;
    const rowHeight = 22;
    let y = 0;
    const average = function (key) {
      if (!reports.length) return null;
      return reports.reduce(function (sum, report) {
        return sum + Number(report[key] || 0);
      }, 0) / reports.length;
    };
    const cards = [
      { label: "OEE rata-rata", key: "oee", color: "#155e54" },
      { label: "Waktu mesin berjalan", key: "availability", color: "#14866f" },
      { label: "Kecepatan produksi", key: "performance", color: "#4c8eb5" },
      { label: "Produk baik", key: "quality", color: "#c79231" }
    ];
    cards.forEach(function (card) {
      card.value = average(card.key);
    });
    const lowestFactor = cards.slice(1).reduce(function (lowest, card) {
      return card.value !== null && (lowest.value === null || card.value < lowest.value) ? card : lowest;
    }, { value: null });
    const factorDescriptions = {
      availability: "Mesin lebih sedikit beroperasi dibanding waktu produksi yang direncanakan.",
      performance: "Kecepatan aktual paling jauh dari kecepatan ideal yang ditetapkan.",
      quality: "Porsi produk yang lolos sebagai produk baik paling rendah."
    };
    const focusText = reports.length
      ? "Faktor terendah: " + lowestFactor.label + " (" + (lowestFactor.value * 100).toFixed(1) +
        "%). " + factorDescriptions[lowestFactor.key]
      : "Belum ada data produksi untuk filter yang dipilih.";

    doc.on("data", function (chunk) { chunks.push(chunk); });
    doc.on("end", function () { resolve(Buffer.concat(chunks)); });
    doc.on("error", reject);

    function drawTableHeader() {
      let x = margin;
      columns.forEach(function (column) {
        doc.rect(x, y, column.width, rowHeight)
          .fillAndStroke("#eaf2ee", "#d9e4df");
        doc.fillColor("#30474d")
          .font("Helvetica-Bold")
          .fontSize(8)
          .text(column.title, x + 5, y + 8, {
            width: column.width - 10,
            lineBreak: false,
            ellipsis: true
          });
        x += column.width;
      });
      y += rowHeight;
    }

    doc.font("Helvetica-Bold").fontSize(19).fillColor("#172a32")
      .text("Ringkasan Kinerja Produksi", margin, margin);
    doc.font("Helvetica").fontSize(9).fillColor("#647381")
      .text("Lihat nilai gabungan, faktor pembentuknya, lalu rincian hasil setiap shift.", margin, margin + 26);
    const filterDescription = [
      filters.machine ? "Mesin: " + filters.machine : "",
      filters.date ? "Tanggal: " + filters.date : ""
    ].filter(Boolean).join(" | ") || "Semua mesin dan tanggal";
    doc.text("Filter: " + filterDescription + "  |  Jumlah laporan: " + reports.length, margin, margin + 41, {
      width: doc.page.width - margin * 2,
      lineBreak: false,
      ellipsis: true
    });
    doc.text(
      "Dibuat: " + new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }),
      margin,
      margin + 55,
      { lineBreak: false }
    );

    const cardGap = 9;
    const cardTop = margin + 75;
    const cardHeight = 65;
    const cardWidth = (doc.page.width - margin * 2 - cardGap * 3) / 4;
    cards.forEach(function (card, index) {
      const x = margin + index * (cardWidth + cardGap);
      const isPrimary = index === 0;
      doc.roundedRect(x, cardTop, cardWidth, cardHeight, 7)
        .fillAndStroke(isPrimary ? "#155e54" : "#ffffff", isPrimary ? "#155e54" : "#e2eae6");
      doc.font("Helvetica").fontSize(8).fillColor(isPrimary ? "#d5eee4" : "#718087")
        .text(card.label, x + 12, cardTop + 10, { width: cardWidth - 24, lineBreak: false, ellipsis: true });
      doc.font("Helvetica-Bold").fontSize(16).fillColor(isPrimary ? "#ffffff" : "#172a32")
        .text(card.value === null ? "—" : (card.value * 100).toFixed(1) + "%", x + 12, cardTop + 25);
      const barX = x + 12;
      const barY = cardTop + 53;
      const barWidth = cardWidth - 24;
      doc.roundedRect(barX, barY, barWidth, 4, 2).fill(isPrimary ? "#43877a" : "#e8efeb");
      const fillWidth = card.value === null
        ? 0
        : barWidth * Math.min(1, Math.max(0, card.value));
      if (fillWidth > 0) {
        doc.roundedRect(barX, barY, fillWidth, 4, 2).fill(isPrimary ? "#ffffff" : card.color);
      }
    });

    doc.font("Helvetica").fontSize(8).fillColor("#586970")
      .text("Cara membaca OEE: nilai ini merangkum waktu mesin berjalan, kecepatan produksi, dan jumlah produk baik.", margin, cardTop + cardHeight + 10, {
        width: doc.page.width - margin * 2,
        lineBreak: false,
        ellipsis: true
      });
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#31574e")
      .text(focusText, margin, cardTop + cardHeight + 24, {
        width: doc.page.width - margin * 2,
        lineBreak: false,
        ellipsis: true
      });
    y = cardTop + cardHeight + 42;
    drawTableHeader();

    if (!reports.length) {
      doc.font("Helvetica").fontSize(10).fillColor("#647381")
        .text("Tidak ada laporan untuk filter ini.", margin, y + 10);
    }

    reports.forEach(function (report, index) {
      if (y + rowHeight > doc.page.height - 58) {
        doc.addPage();
        y = margin;
        drawTableHeader();
      }

      const values = [
        report.date,
        report.machine,
        report.shift,
        (report.availability * 100).toFixed(1) + "%",
        (report.performance * 100).toFixed(1) + "%",
        (report.quality * 100).toFixed(1) + "%",
        (report.oee * 100).toFixed(1) + "%"
      ];
      let x = margin;
      columns.forEach(function (column, columnIndex) {
        const fill = index % 2 === 0 ? "#ffffff" : "#f7faf8";
        doc.rect(x, y, column.width, rowHeight)
          .fillAndStroke(fill, "#e5ece8");
        doc.fillColor(columnIndex === 6 ? "#0e6f5b" : "#43565c")
          .font(columnIndex === 6 ? "Helvetica-Bold" : "Helvetica")
          .fontSize(7.5)
          .text(String(values[columnIndex]), x + 5, y + 7, {
            width: column.width - 10,
            lineBreak: false,
            ellipsis: true
          });
        x += column.width;
      });
      y += rowHeight;
    });

    const pages = doc.bufferedPageRange();
    for (let index = 0; index < pages.count; index++) {
      doc.switchToPage(pages.start + index);
      doc.font("Helvetica").fontSize(8).fillColor("#829096")
        .text("OEE Monitor  |  Halaman " + (index + 1) + " dari " + pages.count, margin, doc.page.height - margin - 16, {
          width: doc.page.width - margin * 2,
          align: "right"
        });
    }

    doc.end();
  });
}

module.exports = { createExcelBuffer, createPdfBuffer };
