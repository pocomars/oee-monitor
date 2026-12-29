(function () {
  "use strict";

  var pageError = document.getElementById("page-error");

  function setConnectionStatus(connected) {
    var status = document.getElementById("connection-status");
    var dot = status.querySelector(".status-dot");
    dot.classList.toggle("is-offline", !connected);
    dot.classList.remove("is-checking");
    document.getElementById("connection-label").textContent = connected
      ? "API aktif · PostgreSQL"
      : "API tidak tersedia";
  }

  function showError(message) {
    pageError.textContent = message;
    pageError.hidden = false;
    setConnectionStatus(false);
    document.querySelectorAll(".metric-value").forEach(function (value) {
      value.textContent = "—";
    });

    var page = document.body.getAttribute("data-page");
    if (page === "machines") {
      document.getElementById("machine-list-count").textContent = "Tidak tersedia";
      setEmptyRow(document.getElementById("machine-table-body"), 4, "Data mesin tidak dapat dimuat.");
    }
    if (page === "reports") {
      document.getElementById("filtered-count").textContent = "Tidak tersedia";
      setEmptyRow(document.getElementById("report-table-body"), 7, "Data laporan tidak dapat dimuat.");
    }
    if (page === "downtime") {
      document.getElementById("reason-count").textContent = "Tidak tersedia";
      document.getElementById("downtime-log-count").textContent = "Tidak tersedia";
      document.getElementById("reason-list").textContent = "Data downtime tidak dapat dimuat.";
      setEmptyRow(document.getElementById("downtime-table-body"), 5, "Data downtime tidak dapat dimuat.");
    }
  }

  function showExportError(message) {
    pageError.textContent = message;
    pageError.hidden = false;
  }

  function exportReports(format) {
    var machine = document.getElementById("machine-filter").value;
    var date = document.getElementById("date-filter").value;
    var shift = document.getElementById("shift-filter").value;
    var search = document.getElementById("search-filter").value.trim();
    var params = new URLSearchParams();
    if (machine) params.set("machine", machine);
    if (date) params.set("date", date);
    if (shift) params.set("shift", shift);
    if (search) params.set("search", search);

    var query = params.toString();
    var url = "/api/reports/export/" + format + (query ? "?" + query : "");
    var status = document.getElementById("export-status");
    var buttons = [
      document.getElementById("export-excel"),
      document.getElementById("export-pdf")
    ];
    status.textContent = "Menyiapkan file...";
    buttons.forEach(function (button) { button.disabled = true; });

    fetch(url)
      .then(function (response) {
        if (!response.ok) {
          return response.text().then(function (text) {
            var message = "Server gagal membuat file (HTTP " + response.status + ").";
            try {
              var body = JSON.parse(text);
              if (body.error) message = body.error;
            } catch (error) {
              status.textContent = "";
            }
            throw new Error(message);
          });
        }
        return response.blob();
      })
      .then(function (blob) {
        var objectUrl = window.URL.createObjectURL(blob);
        var link = document.createElement("a");
        link.href = objectUrl;
        link.download = format === "excel" ? "laporan-oee.xlsx" : "laporan-oee.pdf";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(function () { window.URL.revokeObjectURL(objectUrl); }, 1000);
        status.textContent = format === "excel" ? "File Excel berhasil diunduh." : "File PDF berhasil diunduh.";
      })
      .catch(function (error) {
        status.textContent = "";
        showExportError("Ekspor gagal: " + error.message);
      })
      .then(function () {
        buttons.forEach(function (button) { button.disabled = false; });
      });
  }

  function formatPercent(value) {
    return (Number(value) * 100).toFixed(1) + "%";
  }

  function makeCell(text, className) {
    var cell = document.createElement("td");
    cell.textContent = text;
    if (className) cell.className = className;
    return cell;
  }

  function setEmptyRow(body, columnCount, message) {
    var row = document.createElement("tr");
    row.className = "empty-row";
    var cell = document.createElement("td");
    cell.colSpan = columnCount;
    cell.textContent = message;
    row.appendChild(cell);
    body.replaceChildren(row);
  }

  function getAverageOee(reports) {
    var average = getAverageMetric(reports, "oee");
    return average === null ? "—" : formatPercent(average);
  }

  function getAverageMetric(reports, metric) {
    if (!reports.length) return null;
    var total = reports.reduce(function (sum, report) {
      return sum + Number(report[metric] || 0);
    }, 0);
    return total / reports.length;
  }

  function renderReportExplanation(reports, totalReports, summary) {
    var factors = [
      {
        key: "availability",
        label: "Waktu mesin berjalan",
        insight: "Waktu mesin yang tidak berjalan paling banyak memengaruhi hasil ini."
      },
      {
        key: "performance",
        label: "Kecepatan produksi",
        insight: "Kecepatan aktual paling jauh dari kecepatan ideal yang ditetapkan."
      },
      {
        key: "quality",
        label: "Produk baik",
        insight: "Proporsi produk yang tidak lolos sebagai produk baik paling besar."
      }
    ];
    var summaryCopy = document.getElementById("report-summary");
    var insight = document.getElementById("report-insight");

    if (!reports.length) {
      summaryCopy.textContent = totalReports
        ? "Tidak ada laporan yang cocok dengan filter. Ubah atau reset filter untuk melihat hasil."
        : "Belum ada laporan produksi untuk diringkas.";
      insight.textContent = "Ringkasan faktor akan muncul setelah laporan tersedia.";
      factors.forEach(function (factor) {
        document.getElementById("report-" + factor.key).textContent = "—";
        document.getElementById("report-" + factor.key + "-bar").style.width = "0%";
        document.getElementById("report-" + factor.key + "-meter").setAttribute("aria-valuenow", "0");
      });
      return;
    }

    var averageOee = summary ? summary.oee : getAverageMetric(reports, "oee");
    summaryCopy.textContent = "Rata-rata nilai gabungan adalah " + formatPercent(averageOee) +
      ". OEE merangkum waktu mesin berjalan, kecepatan produksi, dan jumlah produk baik.";

    factors.forEach(function (factor) {
      factor.value = summary ? summary[factor.key] : getAverageMetric(reports, factor.key);
      var percentage = factor.value * 100;
      var visiblePercentage = Math.min(100, Math.max(0, percentage));
      document.getElementById("report-" + factor.key).textContent = formatPercent(factor.value);
      document.getElementById("report-" + factor.key + "-bar").style.width = visiblePercentage + "%";
      document.getElementById("report-" + factor.key + "-meter")
        .setAttribute("aria-valuenow", visiblePercentage.toFixed(1));
    });

    var lowestFactor = factors.reduce(function (lowest, factor) {
      return factor.value < lowest.value ? factor : lowest;
    });
    insight.textContent = "Faktor terendah saat ini: " + lowestFactor.label + " (" +
      formatPercent(lowestFactor.value) + "). " + lowestFactor.insight;
  }

  function populateMachineFilter(machineFilter, machines) {
    var selectedMachine = machineFilter.value;
    machineFilter.replaceChildren();
    var allMachinesOption = document.createElement("option");
    allMachinesOption.value = "";
    allMachinesOption.textContent = "Semua mesin";
    machineFilter.appendChild(allMachinesOption);
    machines.forEach(function (name) {
      var option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      machineFilter.appendChild(option);
    });
    machineFilter.value = selectedMachine;
  }

  function renderMachines(result) {
    var machines = result.machines;
    var pagination = result.pagination;
    document.getElementById("machine-count").textContent = String(result.summary.machineCount);
    document.getElementById("report-count").textContent = String(result.summary.reportCount);
    document.getElementById("average-oee").textContent = formatPercent(result.summary.averageOee);
    document.getElementById("machine-list-count").textContent =
      pagination.total + " mesin";
    var body = document.getElementById("machine-table-body");
    body.replaceChildren();
    if (!machines.length) {
      setEmptyRow(body, 4, "Belum ada mesin. Simpan laporan produksi untuk mulai.");
    } else {
      machines.forEach(function (machine) {
        var row = document.createElement("tr");
        row.appendChild(makeCell(machine.name));
        row.appendChild(makeCell(String(machine.reportCount)));
        row.appendChild(makeCell(machine.latestDate));
        row.appendChild(makeCell(formatPercent(machine.latestOee), "oee-cell"));
        body.appendChild(row);
      });
    }

    document.getElementById("machine-page").textContent =
      "Halaman " + pagination.page + " dari " + pagination.totalPages;
    document.getElementById("machine-prev").disabled = pagination.page <= 1;
    document.getElementById("machine-next").disabled = pagination.page >= pagination.totalPages;
  }

  function renderMachinesPage() {
    var page = 1;
    function loadMachineStats() {
      var params = new URLSearchParams();
      params.set("page", String(page));
      params.set("pageSize", "50");
      fetch("/api/reports/analytics/machines?" + params.toString())
        .then(function (response) {
          return response.text().then(function (text) {
            var result;
            try {
              result = JSON.parse(text);
            } catch (error) {
              throw new Error("Respons API mesin tidak valid.");
            }
            if (!response.ok) throw new Error(result.error || "Statistik mesin gagal dimuat.");
            return result;
          });
        })
        .then(function (result) {
          setConnectionStatus(true);
          renderMachines(result);
        })
        .catch(function (error) {
          showError("Tidak bisa memuat statistik mesin. " + error.message);
        });
    }

    document.getElementById("machine-prev").addEventListener("click", function () {
      if (page > 1) {
        page -= 1;
        loadMachineStats();
      }
    });
    document.getElementById("machine-next").addEventListener("click", function () {
      page += 1;
      loadMachineStats();
    });
    loadMachineStats();
  }

  function renderReportsPage() {
    var machineFilter = document.getElementById("machine-filter");
    var dateFilter = document.getElementById("date-filter");
    var shiftFilter = document.getElementById("shift-filter");
    var searchFilter = document.getElementById("search-filter");
    var page = 1;
    var pageSize = 20;
    var pagination = { page: 1, pageSize: pageSize, total: 0, totalPages: 1 };
    var machineNames = [];
    var countFormatter = new Intl.NumberFormat("id-ID");
    var completedPanel = document.getElementById("completed-session-panel");
    var completedList = document.getElementById("completed-session-list");

    function readApiResponse(response) {
      return response.text().then(function (text) {
        var result;
        try {
          result = JSON.parse(text);
        } catch (error) {
          throw new Error("Respons API tidak valid (HTTP " + response.status + ").");
        }
        if (!response.ok) throw new Error(result.error || "Permintaan gagal.");
        return result;
      });
    }

    function loadUnreportedCompletedSessions() {
      fetch("/api/live-production/completed/unreported")
        .then(readApiResponse)
        .then(function (result) {
          if (!Array.isArray(result.sessions)) {
            throw new Error("Format daftar sesi selesai dari server tidak sesuai.");
          }
          completedList.replaceChildren();
          completedPanel.hidden = result.sessions.length === 0;
          result.sessions.forEach(function (session, index) {
            var card = document.createElement("form");
            card.className = "completed-session-card";
            var details = document.createElement("div");
            details.className = "completed-session-details";
            var title = document.createElement("strong");
            title.textContent = session.machine + " · " + session.line;
            var production = document.createElement("span");
            production.textContent = session.date + " · " + session.shift + " · Part " + session.part;
            var counts = document.createElement("span");
            counts.textContent = "OK " + countFormatter.format(session.goodCount) +
              " · NG " + countFormatter.format(session.rejectCount) +
              " · Target " + countFormatter.format(session.targetCount);
            details.appendChild(title);
            details.appendChild(production);
            details.appendChild(counts);

            var cycleField = document.createElement("div");
            cycleField.className = "field";
            var cycleLabel = document.createElement("label");
            var cycleInput = document.createElement("input");
            var cycleInputId = "completed-cycle-" + index;
            cycleLabel.htmlFor = cycleInputId;
            cycleLabel.textContent = "Waktu standar 1 unit (detik)";
            cycleInput.id = cycleInputId;
            cycleInput.type = "number";
            cycleInput.min = "0.01";
            cycleInput.max = "99999999.99";
            cycleInput.step = "0.01";
            cycleInput.required = true;
            cycleInput.placeholder = "Contoh: 2.50";
            var cycleHint = document.createElement("small");
            cycleHint.textContent = "Isi waktu ideal mesin untuk membuat satu unit, misalnya 2,50 detik.";
            cycleField.appendChild(cycleHint);
            cycleField.appendChild(cycleLabel);
            cycleField.appendChild(cycleInput);

            var submit = document.createElement("button");
            submit.className = "secondary-button";
            submit.type = "submit";
            submit.textContent = "Buat laporan OEE";
            var status = document.createElement("div");
            status.className = "completed-session-result";
            status.setAttribute("role", "status");
            card.appendChild(details);
            card.appendChild(cycleField);
            card.appendChild(submit);
            card.appendChild(status);
            card.addEventListener("submit", function (event) {
              event.preventDefault();
              if (!card.reportValidity()) return;
              submit.disabled = true;
              cycleInput.disabled = true;
              status.classList.remove("is-error");
              status.textContent = "Menyimpan laporan OEE...";
              fetch("/api/live-production/completed/report", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  date: session.date,
                  machine: session.machine,
                  line: session.line,
                  shift: session.shift,
                  cycleSeconds: Number(cycleInput.value)
                })
              })
                .then(readApiResponse)
                .then(function (saved) {
                  if (!saved.report) throw new Error("Server tidak mengembalikan laporan yang disimpan.");
                  page = 1;
                  loadFilteredReports();
                  loadUnreportedCompletedSessions();
                })
                .catch(function (error) {
                  status.classList.add("is-error");
                  status.textContent = "Laporan gagal dibuat. " + error.message;
                  submit.disabled = false;
                  cycleInput.disabled = false;
                });
            });
            completedList.appendChild(card);
          });
        })
        .catch(function (error) {
          completedPanel.hidden = false;
          completedList.textContent = "Sesi selesai belum dapat dimuat. " + error.message;
        });
    }

    function loadFilteredReports() {
      var params = new URLSearchParams();
      if (machineFilter.value) params.set("machine", machineFilter.value);
      if (dateFilter.value) params.set("date", dateFilter.value);
      if (shiftFilter.value) params.set("shift", shiftFilter.value);
      if (searchFilter.value.trim()) params.set("search", searchFilter.value.trim());
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));

      fetch("/api/reports?" + params.toString())
        .then(function (response) {
          return response.text().then(function (text) {
            var body = JSON.parse(text);
            if (!response.ok) throw new Error(body.error || "Permintaan laporan gagal.");
            return body;
          });
        })
        .then(function (result) {
          var filtered = result.reports;
          pagination = result.pagination;
          machineNames = Array.isArray(result.machines) ? result.machines : machineNames;
          var selectedMachine = machineFilter.value;
          machineFilter.replaceChildren();
          var allOption = document.createElement("option");
          allOption.value = "";
          allOption.textContent = "Semua mesin";
          machineFilter.appendChild(allOption);
          machineNames.forEach(function (name) {
            var option = document.createElement("option");
            option.value = name;
            option.textContent = name;
            machineFilter.appendChild(option);
          });
          machineFilter.value = selectedMachine;

          document.getElementById("report-total").textContent = String(pagination.total);
          document.getElementById("report-machines").textContent = String(result.summary.machineCount);
          document.getElementById("report-average-oee").textContent =
            pagination.total ? formatPercent(result.summary.oee) : "—";
          document.getElementById("filtered-count").textContent = pagination.total + " laporan";
          renderReportExplanation(filtered, pagination.total, result.summary);

          var body = document.getElementById("report-table-body");
          body.replaceChildren();
          if (!filtered.length) {
            setEmptyRow(body, 7, pagination.total ? "Tidak ada laporan yang cocok dengan filter." : "Belum ada laporan tersimpan.");
          } else {
            filtered.forEach(function (report) {
              var row = document.createElement("tr");
              row.appendChild(makeCell(report.date));
              row.appendChild(makeCell(report.machine));
              row.appendChild(makeCell(report.shift));
              row.appendChild(makeCell(formatPercent(report.availability)));
              row.appendChild(makeCell(formatPercent(report.performance)));
              row.appendChild(makeCell(formatPercent(report.quality)));
              row.appendChild(makeCell(formatPercent(report.oee), "oee-cell"));
              body.appendChild(row);
            });
          }

          document.getElementById("report-page-info").textContent =
            "Halaman " + pagination.page + " dari " + pagination.totalPages;
          document.getElementById("report-prev").disabled = pagination.page <= 1;
          document.getElementById("report-next").disabled = pagination.page >= pagination.totalPages;
        })
        .catch(function (error) {
          showExportError("Tidak bisa memuat laporan: " + error.message);
        });
    }

    function resetPageAndLoad() {
      page = 1;
      loadFilteredReports();
    }
    machineFilter.addEventListener("change", resetPageAndLoad);
    dateFilter.addEventListener("input", resetPageAndLoad);
    shiftFilter.addEventListener("change", resetPageAndLoad);
    var searchTimer;
    searchFilter.addEventListener("input", function () {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(resetPageAndLoad, 300);
    });
    document.getElementById("report-prev").addEventListener("click", function () {
      if (page > 1) { page -= 1; loadFilteredReports(); }
    });
    document.getElementById("report-next").addEventListener("click", function () {
      if (page < pagination.totalPages) { page += 1; loadFilteredReports(); }
    });
    document.getElementById("export-excel").addEventListener("click", function () {
      exportReports("excel");
    });
    document.getElementById("export-pdf").addEventListener("click", function () {
      exportReports("pdf");
    });
    loadFilteredReports();
    loadUnreportedCompletedSessions();
  }

  function renderDowntime(reports) {
    var machineFilter = document.getElementById("downtime-machine-filter");
    var dateFilter = document.getElementById("downtime-date-filter");
    var reasonList = document.getElementById("reason-list");
    var body = document.getElementById("downtime-table-body");
    var downtimePage = 1;
    var downtimeTotalPages = 1;
    var downtimeForm = document.getElementById("downtime-event-form");
    var eventMachine = downtimeForm.elements.machine;
    var eventLine = downtimeForm.elements.line;
    var eventBody = document.getElementById("downtime-events-body");
    var eventPage = 1;
    var eventTotalPages = 1;
    var eventCombinations = [];

    function setEventMachineOptions() {
      var selected = eventMachine.value;
      var machines = Array.from(new Set(eventCombinations.map(function (item) {
        return item.machine;
      }))).sort(function (a, b) { return a.localeCompare(b, "id"); });
      var selectedFilterMachine = machineFilter.value;
      var knownFilterMachines = Object.create(null);
      Array.prototype.forEach.call(machineFilter.options, function (option) {
        knownFilterMachines[option.value] = true;
      });
      machines.forEach(function (name) {
        if (knownFilterMachines[name]) return;
        var option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        machineFilter.appendChild(option);
      });
      machineFilter.value = selectedFilterMachine;
      eventMachine.replaceChildren();
      var placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = machines.length ? "Pilih mesin" : "Belum ada mesin aktif";
      eventMachine.appendChild(placeholder);
      machines.forEach(function (name) {
        var option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        eventMachine.appendChild(option);
      });
      if (machines.includes(selected)) eventMachine.value = selected;
      setEventLineOptions();
    }

    function setEventLineOptions() {
      var selected = eventLine.value;
      var lines = Array.from(new Set(eventCombinations.filter(function (item) {
        return item.machine === eventMachine.value;
      }).map(function (item) {
        return item.line;
      }))).sort(function (a, b) { return a.localeCompare(b, "id"); });
      eventLine.replaceChildren();
      var placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = lines.length ? "Pilih line" : "Pilih mesin terlebih dahulu";
      eventLine.appendChild(placeholder);
      lines.forEach(function (name) {
        var option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        eventLine.appendChild(option);
      });
      if (lines.includes(selected)) eventLine.value = selected;
    }

    function formatEventTime(value) {
      return new Date(value).toLocaleTimeString("id-ID", {
        hour: "2-digit",
        minute: "2-digit"
      });
    }

    function loadDowntimeEvents() {
      var params = new URLSearchParams();
      if (machineFilter.value) params.set("machine", machineFilter.value);
      if (dateFilter.value) params.set("date", dateFilter.value);
      params.set("page", String(eventPage));
      var errorBox = document.getElementById("downtime-events-load-error");
      errorBox.textContent = "";
      errorBox.classList.remove("is-visible");

      fetch("/api/downtime-events?" + params.toString())
        .then(function (response) {
          return response.text().then(function (text) {
            var result;
            try {
              result = JSON.parse(text);
            } catch (error) {
              throw new Error("Respons server tidak valid.");
            }
            if (!response.ok) throw new Error(result.error || "Riwayat downtime gagal dimuat.");
            return result;
          });
        })
        .then(function (result) {
          eventBody.replaceChildren();
          eventTotalPages = result.pagination.totalPages;
          document.getElementById("downtime-events-count").textContent =
            result.pagination.total + " kejadian";
          document.getElementById("downtime-events-page").textContent =
            "Halaman " + result.pagination.page + " dari " + eventTotalPages;
          document.getElementById("downtime-events-prev").disabled = eventPage <= 1;
          document.getElementById("downtime-events-next").disabled = eventPage >= eventTotalPages;
          document.getElementById("downtime-event-count").textContent = String(result.pagination.total);
          document.getElementById("downtime-event-total").textContent =
            Number(result.summary.durationMinutes).toFixed(1);

          if (!result.events.length) {
            setEmptyRow(eventBody, 8, "Belum ada kejadian downtime terperinci untuk filter ini.");
            return;
          }
          result.events.forEach(function (event) {
            var row = document.createElement("tr");
            row.appendChild(makeCell(event.date));
            row.appendChild(makeCell(event.machine + " / " + event.line));
            row.appendChild(makeCell(event.shift));
            row.appendChild(makeCell(formatEventTime(event.startedAt)));
            row.appendChild(makeCell(formatEventTime(event.endedAt)));
            row.appendChild(makeCell(Number(event.durationMinutes).toFixed(1) + " menit"));
            row.appendChild(makeCell(event.reason));
            row.appendChild(makeCell(event.operator));
            eventBody.appendChild(row);
          });
        })
        .catch(function (error) {
          document.getElementById("downtime-events-count").textContent = "Tidak tersedia";
          setEmptyRow(eventBody, 8, "Riwayat kejadian gagal dimuat.");
          errorBox.textContent = error.message;
          errorBox.classList.add("is-visible");
        });
    }

    fetch("/api/master-data/options")
      .then(function (response) {
        return response.text().then(function (text) {
          var result = JSON.parse(text);
          if (!response.ok) throw new Error(result.error || "Master data gagal dimuat.");
          return result;
        });
      })
      .then(function (result) {
        eventCombinations = result.combinations;
        setEventMachineOptions();
      })
      .catch(function (error) {
        document.getElementById("downtime-event-error").textContent =
          "Pilihan mesin dan line gagal dimuat: " + error.message;
        document.getElementById("downtime-event-error").classList.add("is-visible");
      });

    var today = new Date();
    downtimeForm.elements.date.value = today.getFullYear() + "-" +
      String(today.getMonth() + 1).padStart(2, "0") + "-" +
      String(today.getDate()).padStart(2, "0");

    downtimeForm.addEventListener("submit", function (event) {
      event.preventDefault();
      var errorBox = document.getElementById("downtime-event-error");
      var status = document.getElementById("downtime-event-status");
      var saveButton = document.getElementById("save-downtime-event");
      errorBox.textContent = "";
      errorBox.classList.remove("is-visible");
      status.textContent = "";
      if (!downtimeForm.reportValidity()) return;

      var payload;
      try {
        payload = {
          date: downtimeForm.elements.date.value,
          machine: eventMachine.value,
          line: eventLine.value,
          shift: downtimeForm.elements.shift.value,
          startedAt: new Date(downtimeForm.elements.startedAt.value).toISOString(),
          endedAt: new Date(downtimeForm.elements.endedAt.value).toISOString(),
          reason: downtimeForm.elements.reason.value.trim()
        };
      } catch (error) {
        errorBox.textContent = "Waktu kejadian tidak valid.";
        errorBox.classList.add("is-visible");
        return;
      }

      saveButton.disabled = true;
      status.textContent = "Menyimpan kejadian...";
      fetch("/api/downtime-events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      })
        .then(function (response) {
          return response.text().then(function (text) {
            var result = JSON.parse(text);
            if (!response.ok) throw new Error(result.error || "Kejadian downtime gagal disimpan.");
            return result;
          });
        })
        .then(function () {
          status.textContent = "Kejadian downtime berhasil disimpan.";
          downtimeForm.elements.startedAt.value = "";
          downtimeForm.elements.endedAt.value = "";
          downtimeForm.elements.reason.value = "";
          if (machineFilter.value !== payload.machine) machineFilter.value = "";
          if (dateFilter.value && dateFilter.value !== payload.date) dateFilter.value = "";
          eventPage = 1;
          downtimePage = 1;
          loadDowntimeSummary();
          loadDowntimeEvents();
        })
        .catch(function (error) {
          errorBox.textContent = error.message;
          errorBox.classList.add("is-visible");
          status.textContent = "";
        })
        .then(function () {
          saveButton.disabled = false;
        });
    });

    function loadDowntimeSummary() {
      var params = new URLSearchParams();
      if (machineFilter.value) params.set("machine", machineFilter.value);
      if (dateFilter.value) params.set("date", dateFilter.value);
      params.set("page", String(downtimePage));
      params.set("pageSize", "50");

      fetch("/api/reports/analytics/downtime?" + params.toString())
        .then(function (response) {
          return response.text().then(function (text) {
            var result;
            try {
              result = JSON.parse(text);
            } catch (error) {
              throw new Error("Respons API downtime tidak valid.");
            }
            if (!response.ok) throw new Error(result.error || "Ringkasan downtime gagal dimuat.");
            return result;
          });
        })
        .then(function (result) {
          setConnectionStatus(true);
          populateMachineFilter(machineFilter, result.machines);
          downtimeTotalPages = result.pagination.totalPages;
          document.getElementById("downtime-total").textContent = String(result.summary.totalMinutes);
          document.getElementById("downtime-reports").textContent =
            String(result.summary.affectedReports);
          document.getElementById("downtime-average").textContent =
            result.summary.averageMinutes.toFixed(1);
          document.getElementById("downtime-log-count").textContent =
            result.summary.affectedReports + " laporan";
          document.getElementById("reason-count").textContent =
            result.reasons.length + " alasan";

          reasonList.replaceChildren();
          if (!result.reasons.length) {
            var emptyMessage = document.createElement("div");
            emptyMessage.className = "filter-empty";
            emptyMessage.textContent = result.summary.reportCount
              ? "Tidak ada downtime untuk filter ini."
              : "Belum ada data downtime.";
            reasonList.appendChild(emptyMessage);
          } else {
            result.reasons.forEach(function (reason) {
              var item = document.createElement("div");
              item.className = "reason-item";
              var name = document.createElement("div");
              name.className = "reason-name";
              name.textContent = reason.name;
              var track = document.createElement("div");
              track.className = "reason-track";
              var bar = document.createElement("progress");
              bar.className = "reason-bar";
              bar.max = result.reasons[0].minutes;
              bar.value = reason.minutes;
              bar.setAttribute("aria-label", reason.name + ": " + reason.minutes + " menit");
              track.appendChild(bar);
              var total = document.createElement("div");
              total.className = "reason-total";
              total.textContent = reason.minutes + " menit";
              item.appendChild(name);
              item.appendChild(track);
              item.appendChild(total);
              reasonList.appendChild(item);
            });
          }

          body.replaceChildren();
          if (!result.reports.length) {
            setEmptyRow(body, 5, result.summary.affectedReports
              ? "Tidak ada laporan downtime di halaman ini."
              : result.summary.reportCount
                ? "Tidak ada laporan dengan downtime yang cocok dengan filter."
                : "Belum ada laporan dengan downtime.");
          } else {
            result.reports.forEach(function (report) {
              var row = document.createElement("tr");
              row.appendChild(makeCell(report.date));
              row.appendChild(makeCell(report.machine));
              row.appendChild(makeCell(report.shift));
              row.appendChild(makeCell(report.downtimeMinutes + " menit"));
              row.appendChild(makeCell(String(report.downtimeReason || "").trim() || "Alasan tidak dicantumkan"));
              body.appendChild(row);
            });
          }
          document.getElementById("downtime-reports-page").textContent =
            "Halaman " + result.pagination.page + " dari " + downtimeTotalPages;
          document.getElementById("downtime-reports-prev").disabled = downtimePage <= 1;
          document.getElementById("downtime-reports-next").disabled =
            downtimePage >= downtimeTotalPages;
        })
        .catch(function (error) {
          showError("Tidak bisa memuat ringkasan downtime. " + error.message);
        });
    }

    machineFilter.addEventListener("change", function () {
      downtimePage = 1;
      loadDowntimeSummary();
      eventPage = 1;
      loadDowntimeEvents();
    });
    dateFilter.addEventListener("change", function () {
      downtimePage = 1;
      loadDowntimeSummary();
      eventPage = 1;
      loadDowntimeEvents();
    });
    document.getElementById("downtime-filter-reset").addEventListener("click", function () {
      machineFilter.value = "";
      dateFilter.value = "";
      downtimePage = 1;
      loadDowntimeSummary();
      eventPage = 1;
      loadDowntimeEvents();
    });
    document.getElementById("downtime-reports-prev").addEventListener("click", function () {
      if (downtimePage > 1) {
        downtimePage -= 1;
        loadDowntimeSummary();
      }
    });
    document.getElementById("downtime-reports-next").addEventListener("click", function () {
      if (downtimePage < downtimeTotalPages) {
        downtimePage += 1;
        loadDowntimeSummary();
      }
    });
    document.getElementById("downtime-events-prev").addEventListener("click", function () {
      if (eventPage > 1) {
        eventPage -= 1;
        loadDowntimeEvents();
      }
    });
    document.getElementById("downtime-events-next").addEventListener("click", function () {
      if (eventPage < eventTotalPages) {
        eventPage += 1;
        loadDowntimeEvents();
      }
    });
    loadDowntimeSummary();
    loadDowntimeEvents();
  }

  var currentPage = document.body.getAttribute("data-page");
  if (currentPage === "machines") renderMachinesPage();
  if (currentPage === "reports") renderReportsPage();
  if (currentPage === "downtime") renderDowntime();
}());
