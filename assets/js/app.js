(function () {
  "use strict";

  var pageError = document.getElementById("page-error");
  var historyBody = document.getElementById("history-body");
  var historyMachineFilter = document.getElementById("history-machine-filter");
  var historyDateFilter = document.getElementById("history-date-filter");
  var reports = [];
  var machineNames = [];
  var pagination = { page: 1, pageSize: 10, total: 0, totalPages: 1 };

  function showError(message) {
    pageError.textContent = message;
    pageError.hidden = false;
  }

  function setConnectionStatus(connected) {
    var status = document.getElementById("connection-status");
    var dot = status.querySelector(".status-dot");
    dot.classList.toggle("is-offline", !connected);
    dot.classList.toggle("is-checking", false);
    document.getElementById("connection-label").textContent = connected
      ? "API aktif · PostgreSQL"
      : "API tidak tersedia";
  }

  function readApiResponse(response) {
    return response.text().then(function (text) {
      var body;
      try {
        body = JSON.parse(text);
      } catch (error) {
        throw new Error("Respons API tidak valid (HTTP " + response.status + ").");
      }
      if (!response.ok) {
        throw new Error(body.error || "Permintaan ke server gagal.");
      }
      return body;
    });
  }

  function formatPercent(value) {
    return (value * 100).toFixed(1) + "%";
  }

  function makeCell(text, className) {
    var cell = document.createElement("td");
    cell.textContent = text;
    if (className) cell.className = className;
    return cell;
  }

  function populateHistoryMachineFilter() {
    var selectedMachine = historyMachineFilter.value;
    historyMachineFilter.replaceChildren();
    var allMachinesOption = document.createElement("option");
    allMachinesOption.value = "";
    allMachinesOption.textContent = "Semua mesin";
    historyMachineFilter.appendChild(allMachinesOption);
    machineNames.slice().sort(function (a, b) {
      return a.localeCompare(b, "id");
    }).forEach(function (name) {
      var option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      historyMachineFilter.appendChild(option);
    });
    historyMachineFilter.value = selectedMachine;
  }

  function renderHistory(visibleReports) {
    historyBody.replaceChildren();
    document.getElementById("history-count").textContent = pagination.total + " laporan";

    if (visibleReports.length === 0) {
      var emptyRow = document.createElement("tr");
      emptyRow.className = "empty-row";
      var emptyCell = document.createElement("td");
      emptyCell.colSpan = 7;
      emptyCell.textContent = reports.length
        ? "Tidak ada laporan yang cocok dengan filter."
        : "Belum ada laporan tersimpan.";
      emptyRow.appendChild(emptyCell);
      historyBody.appendChild(emptyRow);
      return;
    }

    visibleReports.forEach(function (report) {
      var row = document.createElement("tr");
      row.appendChild(makeCell(report.date));
      row.appendChild(makeCell(report.machine));
      row.appendChild(makeCell(report.shift));
      row.appendChild(makeCell(formatPercent(report.availability)));
      row.appendChild(makeCell(formatPercent(report.performance)));
      row.appendChild(makeCell(formatPercent(report.quality)));
      row.appendChild(makeCell(formatPercent(report.oee), "oee-cell"));
      historyBody.appendChild(row);
    });
  }

  function renderReports() {
    populateHistoryMachineFilter();
    var visibleReports = reports;

    if (reports.length === 0) {
      document.getElementById("latest-oee").textContent = "—";
      document.getElementById("latest-availability").textContent = "—";
      document.getElementById("latest-performance").textContent = "—";
      document.getElementById("latest-quality").textContent = "—";
      renderHistory(visibleReports);
      return;
    }

    var latest = reports[0];
    document.getElementById("latest-oee").textContent = formatPercent(latest.oee);
    document.getElementById("latest-availability").textContent = formatPercent(latest.availability);
    document.getElementById("latest-performance").textContent = formatPercent(latest.performance);
    document.getElementById("latest-quality").textContent = formatPercent(latest.quality);

    renderHistory(visibleReports);
    var pageInfo = document.getElementById("history-page-info");
    var prev = document.getElementById("history-prev");
    var next = document.getElementById("history-next");
    pageInfo.textContent = "Halaman " + pagination.page + " dari " + pagination.totalPages;
    prev.disabled = pagination.page <= 1;
    next.disabled = pagination.page >= pagination.totalPages;
  }

  function loadReports() {
    var params = new URLSearchParams();
    if (historyMachineFilter.value) params.set("machine", historyMachineFilter.value);
    if (historyDateFilter.value) params.set("date", historyDateFilter.value);
    params.set("page", String(pagination.page));
    params.set("pageSize", String(pagination.pageSize));

    return fetch("/api/reports?" + params.toString())
      .then(readApiResponse)
      .then(function (result) {
        if (!Array.isArray(result.reports)) {
          throw new Error("Format data dari server tidak sesuai.");
        }
        reports = result.reports;
        machineNames = Array.isArray(result.machines) ? result.machines : [];
        pagination = result.pagination || pagination;
        renderReports();
        setConnectionStatus(true);
      })
      .catch(function (error) {
        setConnectionStatus(false);
        showError("Tidak bisa memuat laporan dari API. Jalankan server dan pastikan PostgreSQL aktif. " + error.message);
        document.getElementById("history-count").textContent = "Tidak tersedia";
        historyBody.querySelector("td").textContent = "Data laporan gagal dimuat.";
      });
  }

  historyMachineFilter.addEventListener("change", function () {
    pagination.page = 1;
    loadReports();
  });
  historyDateFilter.addEventListener("change", function () {
    pagination.page = 1;
    loadReports();
  });
  document.getElementById("history-filter-reset").addEventListener("click", function () {
    historyMachineFilter.value = "";
    historyDateFilter.value = "";
    pagination.page = 1;
    loadReports();
  });
  document.getElementById("history-prev").addEventListener("click", function () {
    if (pagination.page > 1) {
      pagination.page -= 1;
      loadReports();
    }
  });
  document.getElementById("history-next").addEventListener("click", function () {
    if (pagination.page < pagination.totalPages) {
      pagination.page += 1;
      loadReports();
    }
  });

  historyBody.querySelector("td").textContent = "Memuat laporan dari server...";
  loadReports();
}());
