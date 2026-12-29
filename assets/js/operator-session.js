(function () {
  "use strict";

  var pageError = document.getElementById("page-error");
  var categoryForm = document.getElementById("session-category-form");
  var categoryInput = document.getElementById("session-category-input");
  var categoryButtons = document.getElementById("session-ng-buttons");
  var okButton = document.getElementById("session-ok-button");
  var statusField = document.getElementById("session-status");
  var endSessionButton = document.getElementById("session-end-button");
  var completionForm = document.getElementById("session-completion-form");
  var completionPanel = document.getElementById("session-completion");
  var cycleSecondsInput = document.getElementById("session-cycle-seconds");
  var completionSubmitButton = document.getElementById("session-completion-submit");
  var completionCancelButton = document.getElementById("session-completion-cancel");
  var sessionStorageKey = "oee-operator-active-session";
  var numberFormatter = new Intl.NumberFormat("id-ID");
  var session = null;
  var ngCountsByType = Object.create(null);
  var saveInProgress = false;
  var saveQueued = false;
  var changeVersion = 0;
  var finishAfterSave = false;
  var finishCycleSeconds = null;

  function localDateValue() {
    var today = new Date();
    return today.getFullYear() + "-" + String(today.getMonth() + 1).padStart(2, "0") +
      "-" + String(today.getDate()).padStart(2, "0");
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

  function setSyncState(message, state) {
    document.getElementById("session-sync-state").textContent = message;
    document.getElementById("session-sync-indicator").className =
      "operator-sync-indicator is-" + state;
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

  function requestApi(url, options, timeoutMessage) {
    if (typeof AbortController === "undefined") {
      return fetch(url, options || {}).then(readApiResponse);
    }

    var controller = new AbortController();
    var timeoutId = window.setTimeout(function () { controller.abort(); }, 10000);
    return fetch(url, Object.assign({}, options || {}, { signal: controller.signal }))
      .then(readApiResponse)
      .catch(function (error) {
        if (error.name === "AbortError") throw new Error(timeoutMessage);
        throw error;
      })
      .then(function (result) {
        window.clearTimeout(timeoutId);
        return result;
      }, function (error) {
        window.clearTimeout(timeoutId);
        throw error;
      });
  }

  function readDraft() {
    try {
      var raw = sessionStorage.getItem(sessionStorageKey);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      throw new Error("Data sesi browser tidak dapat dibaca.");
    }
  }

  function isValidNgCounts(value, rejectCount) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    var categories = Object.keys(value);
    if (categories.length > 100) return false;
    var total = 0;
    return categories.every(function (category) {
      var count = value[category];
      if (!category.trim() || category.trim().length > 60 ||
          !Number.isSafeInteger(count) || count < 0) return false;
      total += count;
      return total <= rejectCount;
    });
  }

  function copyNgCounts(value) {
    var counts = Object.create(null);
    Object.keys(value || {}).forEach(function (category) {
      counts[category] = value[category];
    });
    return counts;
  }

  function haveSameNgCounts(left, right) {
    var leftCounts = copyNgCounts(left);
    var rightCounts = copyNgCounts(right);
    var leftKeys = Object.keys(leftCounts).sort();
    var rightKeys = Object.keys(rightCounts).sort();
    return JSON.stringify(leftKeys.map(function (key) { return [key, leftCounts[key]]; })) ===
      JSON.stringify(rightKeys.map(function (key) { return [key, rightCounts[key]]; }));
  }

  function saveDraft() {
    try {
      var categoryCounts = Object.create(null);
      Object.keys(ngCountsByType).forEach(function (category) {
        categoryCounts[category] = ngCountsByType[category];
      });
      sessionStorage.setItem(sessionStorageKey, JSON.stringify({
        date: session.date,
        machine: session.machine,
        line: session.line,
        part: session.part,
        operator: session.operator,
        shift: session.shift,
        status: session.status,
        goodCount: session.goodCount,
        rejectCount: session.rejectCount,
        targetCount: session.targetCount,
        ngCountsByType: categoryCounts
      }));
      return true;
    } catch (error) {
      pageError.textContent = "Status sesi browser tidak dapat disimpan. " + error.message;
      pageError.hidden = false;
      return false;
    }
  }

  function updateSummary() {
    document.getElementById("session-machine").textContent =
      session.machine + " · " + session.line;
    document.getElementById("session-part").textContent = "Part " + session.part;
    document.getElementById("session-shift").textContent = session.shift;
    document.getElementById("session-operator").textContent = "Operator " + session.operator;
    document.getElementById("session-target").textContent =
      "Target " + numberFormatter.format(session.targetCount);
    document.getElementById("session-date").textContent = "Tanggal " + session.date;
    document.getElementById("session-ok-count").textContent =
      numberFormatter.format(session.goodCount);
    document.getElementById("session-ng-count").textContent =
      numberFormatter.format(session.rejectCount);
    statusField.value = session.status;
    var isFinished = session.status === "Selesai";
    statusField.disabled = isFinished;
    categoryInput.disabled = isFinished;
    var canCount = session.status === "Running";
    okButton.disabled = !canCount;
    categoryForm.querySelector("button").disabled = isFinished;
    Array.prototype.forEach.call(categoryButtons.querySelectorAll("button"), function (button) {
      button.disabled = !canCount;
    });
  }

  function renderNgButtons() {
    categoryButtons.replaceChildren();
    var categories = Object.keys(ngCountsByType).sort(function (a, b) {
      return a.localeCompare(b, "id");
    });
    if (!categories.length) {
      var empty = document.createElement("div");
      empty.className = "filter-empty";
      empty.textContent = session.rejectCount
        ? "Jenis NG lama belum dirinci. Tambahkan jenis untuk hitungan berikutnya."
        : "Belum ada jenis NG. Tambahkan jenis yang ingin dicatat.";
      categoryButtons.appendChild(empty);
      return;
    }

    categories.forEach(function (category) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "session-ng-button";
      button.disabled = session.status !== "Running";
      button.setAttribute("aria-label", "Tambah satu NG jenis " + category);
      var name = document.createElement("span");
      name.textContent = category;
      var count = document.createElement("strong");
      count.textContent = numberFormatter.format(ngCountsByType[category]);
      var increment = document.createElement("small");
      increment.textContent = "+1";
      button.appendChild(name);
      button.appendChild(count);
      button.appendChild(increment);
      button.addEventListener("click", function () {
        incrementNg(category);
      });
      categoryButtons.appendChild(button);
    });
  }

  function apiCategoryCounts() {
    return copyNgCounts(ngCountsByType);
  }

  function buildPayload() {
    return {
      date: session.date,
      machine: session.machine,
      line: session.line,
      part: session.part,
      operator: session.operator,
      shift: session.shift,
      status: session.status,
      goodCount: session.goodCount,
      rejectCount: session.rejectCount,
      targetCount: session.targetCount,
      ngCountsByType: apiCategoryCounts()
    };
  }

  function saveLiveUpdate() {
    if (!session) return;
    if (saveInProgress) {
      saveQueued = true;
      return;
    }
    var sentVersion = changeVersion;
    var completing = finishAfterSave;
    var payload = buildPayload();
    if (completing) {
      payload.status = "Selesai";
      payload.cycleSeconds = finishCycleSeconds;
    }
    saveInProgress = true;
    setSyncState(completing
      ? "Menyimpan status Selesai dan laporan OEE..."
      : "Menyimpan hitungan ke dashboard Live...", "saving");
    requestApi(completing ? "/api/live-production/complete" : "/api/live-production", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }, "Server tidak merespons saat menyimpan. Periksa koneksi, lalu coba lagi.")
      .then(function (result) {
        if (!result.entry || (completing && !result.report)) {
          throw new Error("Server tidak mengembalikan data sesi dan laporan yang disimpan.");
        }
        setConnectionStatus(true);
        if (sentVersion === changeVersion) {
          if (finishAfterSave) {
            finishAfterSave = false;
            try {
              sessionStorage.removeItem(sessionStorageKey);
            } catch (error) {
              pageError.textContent = "Status sesi tersimpan, tetapi sesi browser tidak dapat ditutup. " +
                error.message;
              pageError.hidden = false;
              setCompletionFormBusy(false);
              setSyncState("Laporan OEE tersimpan · tutup sesi dapat dicoba lagi.", "waiting");
              return;
            }
            window.location.replace("/pages/operator.html");
            return;
          }
          setSyncState("Tersimpan otomatis pukul " +
            new Date().toLocaleTimeString("id-ID", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit"
            }), "saved");
        }
      })
      .catch(function (error) {
        setConnectionStatus(false);
        pageError.textContent = (completing ? "Laporan OEE gagal disimpan. " : "Update sesi gagal disimpan. ") +
          error.message;
        pageError.hidden = false;
        var failedToFinish = sentVersion === changeVersion && finishAfterSave;
        if (failedToFinish) {
          finishAfterSave = false;
          setCompletionFormBusy(false);
        }
        setSyncState(failedToFinish
          ? "Gagal menyimpan laporan · perbaiki data atau coba lagi."
          : "Gagal tersimpan · tekan tombol hitung lagi untuk mencoba ulang.", "waiting");
      })
      .then(function () {
        saveInProgress = false;
        if (saveQueued || sentVersion !== changeVersion) {
          saveQueued = false;
          saveLiveUpdate();
        }
      });
  }

  function queueSave() {
    changeVersion += 1;
    var draftSaved = saveDraft();
    updateSummary();
    renderNgButtons();
    if (draftSaved) pageError.hidden = true;
    saveLiveUpdate();
  }

  function incrementNg(category) {
    if (session.status !== "Running") return;
    ngCountsByType[category] += 1;
    session.rejectCount += 1;
    queueSave();
  }

  function addNgCategory(event) {
    event.preventDefault();
    if (session.status === "Selesai") return;
    var category = categoryInput.value.trim();
    if (!category) {
      pageError.textContent = "Isi nama jenis NG terlebih dahulu.";
      pageError.hidden = false;
      categoryInput.focus();
      return;
    }
    var existing = Object.keys(ngCountsByType).find(function (name) {
      return name.toLocaleLowerCase() === category.toLocaleLowerCase();
    });
    if (existing) {
      pageError.textContent = "Jenis NG tersebut sudah tersedia.";
      pageError.hidden = false;
      categoryInput.focus();
      return;
    }
    if (Object.keys(ngCountsByType).length >= 100) {
      pageError.textContent = "Batas 100 jenis NG per sesi sudah tercapai.";
      pageError.hidden = false;
      return;
    }

    ngCountsByType[category] = 0;
    categoryInput.value = "";
    pageError.hidden = true;
    changeVersion += 1;
    var draftSaved = saveDraft();
    updateSummary();
    renderNgButtons();
    if (draftSaved) pageError.hidden = true;
    if (draftSaved) setSyncState("Jenis NG ditambahkan. Tombolnya siap digunakan.", "saved");
    saveLiveUpdate();
  }

  function endSession() {
    if (!session || finishAfterSave) return;
    completionPanel.hidden = false;
    endSessionButton.hidden = true;
    cycleSecondsInput.focus();
  }

  function setCompletionFormBusy(busy) {
    cycleSecondsInput.disabled = busy;
    completionSubmitButton.disabled = busy;
    completionCancelButton.disabled = busy;
  }

  function cancelCompletion() {
    if (finishAfterSave) return;
    completionPanel.hidden = true;
    endSessionButton.hidden = false;
  }

  function completeSession(event) {
    event.preventDefault();
    if (!session || finishAfterSave || !completionForm.reportValidity()) return;
    finishCycleSeconds = Number(cycleSecondsInput.value);
    finishAfterSave = true;
    setCompletionFormBusy(true);
    pageError.hidden = true;
    changeVersion += 1;
    saveLiveUpdate();
  }

  function showLoadError(error) {
    pageError.textContent = error.message;
    pageError.hidden = false;
    setConnectionStatus(false);
    setSyncState("Sesi gagal dimuat.", "waiting");
  }

  function initialize() {
    var draft;
    try {
      draft = readDraft();
    } catch (error) {
      showLoadError(error);
      return;
    }
    if (!draft || draft.date !== localDateValue() ||
        typeof draft.machine !== "string" || typeof draft.line !== "string" ||
        typeof draft.part !== "string" || typeof draft.operator !== "string" ||
        !["Shift 1", "Shift 2", "Shift 3"].includes(draft.shift) ||
        !["Running", "Stop", "Setup", "Selesai"].includes(draft.status) ||
        !Number.isSafeInteger(draft.goodCount) || draft.goodCount < 0 ||
        !Number.isSafeInteger(draft.rejectCount) || draft.rejectCount < 0 ||
        !Number.isSafeInteger(draft.targetCount) || draft.targetCount < 1) {
      showLoadError(new Error("Sesi tidak ditemukan. Kembali ke halaman Input Operator untuk memulai."));
      return;
    }
    if (draft.ngCountsByType === undefined) draft.ngCountsByType = {};
    if (!isValidNgCounts(draft.ngCountsByType, draft.rejectCount)) {
      showLoadError(new Error("Rincian jenis NG pada sesi ini tidak valid."));
      return;
    }

    requestApi("/api/auth/me", null, "Identitas operator tidak dapat diverifikasi.")
      .then(function (result) {
        if (!result.user || result.user.role !== "operator" ||
            result.user.username !== draft.operator) {
          throw new Error("Sesi ini bukan milik akun operator yang sedang login.");
        }
        var params = new URLSearchParams({
          date: draft.date,
          machine: draft.machine,
          line: draft.line,
          shift: draft.shift
        });
        return requestApi("/api/live-production/session?" + params.toString(), null,
          "Server tidak merespons saat memeriksa sesi.")
          .then(function (result) {
            if (!result.entry) throw new Error("Sesi tidak ditemukan di server. Kembali dan mulai sesi lagi.");
            var serverNgCounts = result.entry.ngCountsByType || {};
            ngCountsByType = Object.create(null);
            var useDraftNgCounts = draft.rejectCount > result.entry.rejectCount;
            var restoredCounts = useDraftNgCounts ? draft.ngCountsByType : serverNgCounts;
            Object.keys(restoredCounts).forEach(function (category) {
              ngCountsByType[category] = restoredCounts[category];
            });
            if (!useDraftNgCounts) {
              Object.keys(draft.ngCountsByType).forEach(function (category) {
                if (draft.ngCountsByType[category] === 0 &&
                    !Object.prototype.hasOwnProperty.call(ngCountsByType, category)) {
                  ngCountsByType[category] = 0;
                }
              });
            }
            session = {
              date: draft.date,
              machine: result.entry.machineName,
              line: result.entry.line,
              part: result.entry.part,
              operator: draft.operator,
              shift: draft.shift,
              status: result.entry.status === "Selesai" ? "Selesai" : draft.status,
              goodCount: Math.max(draft.goodCount, result.entry.goodCount),
              rejectCount: Math.max(draft.rejectCount, result.entry.rejectCount),
              targetCount: Math.max(draft.targetCount, result.entry.targetCount)
            };
            var categoryTotal = Object.keys(ngCountsByType).reduce(function (sum, category) {
              return sum + ngCountsByType[category];
            }, 0);
            if (!Number.isSafeInteger(categoryTotal)) {
              throw new Error("Total rincian kategori NG pada sesi ini tidak valid.");
            }
            session.rejectCount = Math.max(session.rejectCount, categoryTotal);

            var draftSaved = saveDraft();
            updateSummary();
            renderNgButtons();
            setConnectionStatus(true);
            if (draftSaved) pageError.hidden = true;
            setSyncState("Sesi aktif · tekan tombol OK atau jenis NG untuk mencatat hasil.", "saved");
            if (session.status !== "Selesai" &&
                (session.goodCount !== result.entry.goodCount ||
                session.rejectCount !== result.entry.rejectCount ||
                session.targetCount !== result.entry.targetCount ||
                !haveSameNgCounts(ngCountsByType, serverNgCounts))) {
              changeVersion += 1;
              saveLiveUpdate();
            }
          });
      })
      .catch(showLoadError);
  }

  okButton.addEventListener("click", function () {
    if (session.status !== "Running") return;
    session.goodCount += 1;
    queueSave();
  });
  categoryForm.addEventListener("submit", addNgCategory);
  completionForm.addEventListener("submit", completeSession);
  completionCancelButton.addEventListener("click", cancelCompletion);
  statusField.addEventListener("change", function () {
    if (!session) return;
    session.status = statusField.value;
    queueSave();
  });
  endSessionButton.addEventListener("click", endSession);

  initialize();
}());
