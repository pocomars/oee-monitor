(function () {
  "use strict";

  var grid = document.getElementById("live-machine-grid");
  var pageError = document.getElementById("page-error");
  var refreshInProgress = false;
  var refreshTimer = null;
  var refreshIntervalMs = 5000;
  var numberFormatter = new Intl.NumberFormat("id-ID");

  function localDateValue() {
    var today = new Date();
    return today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") +
      "-" + String(today.getDate()).padStart(2, "0");
  }

  function formatPercent(value) {
    return (value * 100).toFixed(1) + "%";
  }

  function setConnectionStatus(connected) {
    var status = document.getElementById("connection-status");
    var dot = status.querySelector(".status-dot");
    dot.classList.toggle("is-offline", !connected);
    dot.classList.remove("is-checking");
    document.getElementById("connection-label").textContent = connected
      ? "API aktif · Live"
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
      if (!response.ok) throw new Error(body.error || "Permintaan ke server gagal.");
      return body;
    });
  }

  function makeTextElement(tagName, className, text) {
    var element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  }

  function machineCard(entry) {
    var card = document.createElement("article");
    card.className = "live-machine-card";

    var heading = document.createElement("div");
    heading.className = "live-card-heading";
    heading.appendChild(makeTextElement("h3", "live-machine-name", entry.machine));
    var statusLabels = {
      Running: "Berjalan",
      Stop: "Berhenti",
      Setup: "Setup",
      Selesai: "Selesai"
    };
    var statusLabel = statusLabels[entry.status] || entry.status;
    heading.appendChild(makeTextElement("span", "machine-status status-" + entry.status.toLowerCase(), statusLabel));
    card.appendChild(heading);

    var part = document.createElement("div");
    part.className = "live-part-line";
    part.appendChild(makeTextElement("span", "live-part-label", "PART"));
    part.appendChild(makeTextElement("strong", "", entry.part));
    card.appendChild(part);

    var details = document.createElement("div");
    details.className = "live-card-details";
    details.appendChild(makeTextElement("span", "", entry.shift));
    details.appendChild(makeTextElement("span", "", "Operator: " + entry.operator));
    card.appendChild(details);

    var counts = document.createElement("div");
    counts.className = "live-counts";
    var okCount = document.createElement("div");
    okCount.className = "live-count live-count-ok";
    okCount.appendChild(makeTextElement("span", "", "Produk baik · OK"));
    okCount.appendChild(makeTextElement("strong", "", numberFormatter.format(entry.goodCount)));
    var ngCount = document.createElement("div");
    ngCount.className = "live-count live-count-ng";
    ngCount.appendChild(makeTextElement("span", "", "Produk reject · NG"));
    ngCount.appendChild(makeTextElement("strong", "", numberFormatter.format(entry.rejectCount)));
    counts.appendChild(okCount);
    counts.appendChild(ngCount);
    card.appendChild(counts);
    var ngCategories = Object.keys(entry.ngCountsByType || {}).filter(function (category) {
      return Number(entry.ngCountsByType[category]) > 0;
    }).sort(function (a, b) { return a.localeCompare(b, "id"); });
    card.appendChild(makeTextElement("div", "live-ng-breakdown", ngCategories.length
      ? "Jenis NG: " + ngCategories.map(function (category) {
        return category + " (" + numberFormatter.format(entry.ngCountsByType[category]) + ")";
      }).join(" · ")
      : entry.rejectCount > 0
        ? "Rincian jenis NG belum dicatat"
        : "Belum ada NG"));

    var performance = document.createElement("div");
    performance.className = "live-performance";
    var performanceHeading = document.createElement("div");
    performanceHeading.className = "live-performance-heading";
    performanceHeading.appendChild(makeTextElement("span", "", "Capaian target"));
    performanceHeading.appendChild(makeTextElement("strong", "", formatPercent(entry.performance)));
    performance.appendChild(performanceHeading);
    var track = document.createElement("div");
    track.className = "live-progress-track";
    var bar = document.createElement("span");
    bar.style.width = Math.min(100, Math.max(0, entry.performance * 100)) + "%";
    track.appendChild(bar);
    performance.appendChild(track);
    performance.appendChild(makeTextElement("small", "", numberFormatter.format(entry.totalCount) +
      " dari target " + numberFormatter.format(entry.targetCount) + " unit"));
    card.appendChild(performance);
    card.appendChild(makeTextElement("div", "live-updated-at", "Update " +
      new Date(entry.updatedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })));
    return card;
  }

  function renderEntries(entries) {
    var totalOk = entries.reduce(function (sum, entry) { return sum + entry.goodCount; }, 0);
    var totalNg = entries.reduce(function (sum, entry) { return sum + entry.rejectCount; }, 0);
    var totalProduced = entries.reduce(function (sum, entry) { return sum + entry.totalCount; }, 0);
    var totalTarget = entries.reduce(function (sum, entry) { return sum + entry.targetCount; }, 0);
    var runningCount = entries.filter(function (entry) { return entry.status === "Running"; }).length;

    document.getElementById("live-total-ok").textContent = numberFormatter.format(totalOk);
    document.getElementById("live-total-ng").textContent = numberFormatter.format(totalNg);
    document.getElementById("live-performance").textContent = entries.length
      ? formatPercent(totalProduced / totalTarget)
      : "—";
    document.getElementById("live-machine-count").textContent = String(entries.length);
    document.getElementById("live-running-count").textContent = runningCount + " sedang berjalan";
    document.getElementById("live-board-count").textContent = entries.length + " mesin";
    grid.replaceChildren();

    if (!entries.length) {
      grid.appendChild(makeTextElement("div", "live-empty",
        "Belum ada update hari ini. Operator dapat mengirim data dari halaman Input Operator."));
      return;
    }

    entries.sort(function (a, b) { return a.machine.localeCompare(b.machine, "id"); });
    entries.forEach(function (entry) { grid.appendChild(machineCard(entry)); });
  }

  function refreshEntries() {
    if (refreshInProgress) return Promise.resolve();
    refreshInProgress = true;
    return fetch("/api/live-production?date=" + encodeURIComponent(localDateValue()))
      .then(readApiResponse)
      .then(function (result) {
        if (!Array.isArray(result.entries)) throw new Error("Format data live dari server tidak sesuai.");
        renderEntries(result.entries);
        document.getElementById("live-updated").textContent = "Terakhir diperbarui " +
          new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        pageError.hidden = true;
        setConnectionStatus(true);
      })
      .catch(function (error) {
        pageError.textContent = "Data live gagal diperbarui. Periksa koneksi API dan PostgreSQL. " + error.message;
        pageError.hidden = false;
        setConnectionStatus(false);
      })
      .then(function () {
        refreshInProgress = false;
      });
  }

  function startRefreshing() {
    if (refreshTimer || document.hidden) return;
    refreshEntries();
    refreshTimer = window.setInterval(refreshEntries, refreshIntervalMs);
  }

  function stopRefreshing() {
    if (!refreshTimer) return;
    window.clearInterval(refreshTimer);
    refreshTimer = null;
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      stopRefreshing();
      return;
    }
    startRefreshing();
  });

  startRefreshing();
}());
