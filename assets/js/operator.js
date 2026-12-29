(function () {
  "use strict";

  var form = document.getElementById("operator-entry-form");
  var errorBox = document.getElementById("operator-form-error");
  var syncState = document.getElementById("operator-sync-state");
  var syncIndicator = document.getElementById("operator-sync-indicator");
  var startButton = document.getElementById("start-session");
  var endButton = document.getElementById("end-session");
  var countActions = document.getElementById("operator-count-actions");
  var simulateOkButton = document.getElementById("simulate-ok");
  var simulateNgButton = document.getElementById("simulate-ng");
  var ngTypeInput = document.getElementById("ng-type");
  var lockedFields = [
    form.elements.machine,
    form.elements.line,
    form.elements.part,
    form.elements.operator,
    form.elements.shift,
    form.elements.targetCount
  ];
  var sessionStorageKey = "oee-operator-active-session";
  var saveTimer = 0;
  var saveInProgress = false;
  var saveQueued = false;
  var changeVersion = 0;
  var sessionActive = false;
  var operatorCombinations = [];
  var ngCountsByType = Object.create(null);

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
    var timeoutId = window.setTimeout(function () {
      controller.abort();
    }, 10000);
    var requestOptions = Object.assign({}, options || {}, { signal: controller.signal });

    return fetch(url, requestOptions)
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

  function setSyncState(message, state) {
    syncState.textContent = message;
    syncIndicator.className = "operator-sync-indicator is-" + state;
  }

  function showStorageError(error) {
    errorBox.textContent = "Status sesi browser tidak dapat disimpan: " + error.message;
    errorBox.classList.add("is-visible");
  }

  function clearSessionDraft() {
    try {
      sessionStorage.removeItem(sessionStorageKey);
    } catch (error) {
      showStorageError(error);
    }
  }

  function setSessionActive(active) {
    sessionActive = active;
    lockedFields.forEach(function (field) {
      field.disabled = active;
    });
    startButton.disabled = active || operatorCombinations.length === 0;
    startButton.hidden = active;
    endButton.hidden = true;
    countActions.hidden = true;
    updateCounterAvailability();
  }

  function updateCounterAvailability() {
    var canCount = sessionActive && form.elements.status.value === "Running";
    simulateOkButton.disabled = !canCount;
    simulateNgButton.disabled = !canCount;
  }

  function saveSessionDraft() {
    if (!sessionActive) return;
    try {
      var categoryCounts = Object.create(null);
      Object.keys(ngCountsByType).forEach(function (category) {
        categoryCounts[category] = ngCountsByType[category];
      });
      sessionStorage.setItem(sessionStorageKey, JSON.stringify({
        date: localDateValue(),
        machine: form.elements.machine.value,
        line: form.elements.line.value,
        part: form.elements.part.value,
        operator: form.elements.operator.value.trim(),
        shift: form.elements.shift.value,
        status: form.elements.status.value,
        goodCount: Number(form.elements.goodCount.value),
        rejectCount: Number(form.elements.rejectCount.value),
        targetCount: Number(form.elements.targetCount.value),
        ngCountsByType: categoryCounts
      }));
    } catch (error) {
      showStorageError(error);
    }
  }

  function hasOption(field, value) {
    return Array.prototype.some.call(field.options, function (option) {
      return option.value === value;
    });
  }

  function isValidNgCountsByType(value, rejectCount) {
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

  function uniqueValues(combinations, key) {
    return Array.from(new Set(combinations.map(function (combination) {
      return combination[key];
    }))).sort(function (left, right) {
      return left.localeCompare(right, "id");
    });
  }

  function setSelectOptions(field, values, placeholder, selectedValue) {
    field.replaceChildren();
    var placeholderOption = document.createElement("option");
    placeholderOption.value = "";
    placeholderOption.textContent = placeholder;
    field.appendChild(placeholderOption);
    values.forEach(function (value) {
      var option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      field.appendChild(option);
    });
    field.disabled = values.length === 0;
    if (selectedValue && values.includes(selectedValue)) field.value = selectedValue;
  }

  function populateMachineOptions(selectedMachine, selectedLine) {
    setSelectOptions(
      form.elements.machine,
      uniqueValues(operatorCombinations, "machine"),
      operatorCombinations.length ? "Pilih mesin" : "Belum ada kombinasi aktif",
      selectedMachine
    );
    populateLineOptions(selectedLine);
  }

  function populateLineOptions(selectedLine) {
    var availableLines = operatorCombinations.filter(function (combination) {
      return combination.machine === form.elements.machine.value;
    });
    setSelectOptions(form.elements.line, uniqueValues(availableLines, "line"), "Pilih line", selectedLine);
    populatePartOptions();
  }

  function populatePartOptions(selectedPart) {
    var availableParts = operatorCombinations.filter(function (combination) {
      return combination.machine === form.elements.machine.value &&
        combination.line === form.elements.line.value;
    });
    setSelectOptions(form.elements.part, uniqueValues(availableParts, "part"), "Pilih part", selectedPart);
  }

  function setOperatorCombinations(combinations) {
    if (!Array.isArray(combinations) || combinations.some(function (combination) {
      return !combination || typeof combination.machine !== "string" ||
        typeof combination.line !== "string" || typeof combination.part !== "string";
    })) {
      throw new Error("Daftar kombinasi mesin, line, dan part dari server tidak valid.");
    }
    operatorCombinations = combinations;
    populateMachineOptions();
    startButton.disabled = sessionActive || operatorCombinations.length === 0;
  }

  function applyQrSelection() {
    var params = new URLSearchParams(window.location.search);
    var machine = params.get("machine");
    var line = params.get("line");
    if (!machine && !line) return false;

    var isAllowed = machine && line && operatorCombinations.some(function (combination) {
      return combination.machine === machine && combination.line === line;
    });
    if (!isAllowed) {
      errorBox.textContent = "Kombinasi dari QR tidak aktif atau tidak cocok. Pilih mesin dan line secara manual.";
      errorBox.classList.add("is-visible");
      return false;
    }

    populateMachineOptions(machine, line);
    return true;
  }

  function restoreSessionDraft() {
    var saved;
    try {
      saved = sessionStorage.getItem(sessionStorageKey);
    } catch (error) {
      showStorageError(error);
      return;
    }
    if (!saved) return;

    var draft;
    try {
      draft = JSON.parse(saved);
    } catch (error) {
      clearSessionDraft();
      errorBox.textContent = "Sesi tersimpan tidak dapat dibaca. Silakan mulai sesi baru.";
      errorBox.classList.add("is-visible");
      return;
    }

    if (draft.date !== localDateValue()) {
      clearSessionDraft();
      return;
    }

    if (draft.operator !== form.elements.operator.value) {
      clearSessionDraft();
      errorBox.textContent = "Sesi tersimpan milik akun operator lain. Silakan mulai sesi baru.";
      errorBox.classList.add("is-visible");
      return;
    }

    if (!hasOption(form.elements.machine, draft.machine) ||
        !hasOption(form.elements.shift, draft.shift) ||
        (!hasOption(form.elements.status, draft.status) && draft.status !== "Selesai") ||
        typeof draft.operator !== "string" ||
        !Number.isSafeInteger(draft.goodCount) || draft.goodCount < 0 ||
        !Number.isSafeInteger(draft.rejectCount) || draft.rejectCount < 0 ||
        !Number.isSafeInteger(draft.targetCount) || draft.targetCount < 1) {
      clearSessionDraft();
      errorBox.textContent = "Sesi tersimpan tidak valid. Silakan mulai sesi baru.";
      errorBox.classList.add("is-visible");
      return;
    }
    if (draft.ngCountsByType === undefined) draft.ngCountsByType = {};
    if (!isValidNgCountsByType(draft.ngCountsByType, draft.rejectCount)) {
      clearSessionDraft();
      errorBox.textContent = "Rincian jenis NG pada sesi tersimpan tidak valid. Silakan mulai sesi baru.";
      errorBox.classList.add("is-visible");
      return;
    }

    form.elements.machine.value = draft.machine;
    populateLineOptions(draft.line);
    populatePartOptions(draft.part);
    if (!hasOption(form.elements.line, draft.line) || !hasOption(form.elements.part, draft.part)) {
      clearSessionDraft();
      errorBox.textContent = "Kombinasi sesi tersimpan sudah tidak aktif. Silakan mulai sesi baru.";
      errorBox.classList.add("is-visible");
      return;
    }
    form.elements.operator.value = draft.operator;
    form.elements.shift.value = draft.shift;
    if (hasOption(form.elements.status, draft.status)) {
      form.elements.status.value = draft.status;
    }
    form.elements.goodCount.value = String(draft.goodCount);
    form.elements.rejectCount.value = String(draft.rejectCount);
    form.elements.targetCount.value = String(draft.targetCount);
    ngCountsByType = Object.assign(Object.create(null), draft.ngCountsByType);
    window.location.assign("/pages/operator-session.html");
  }

  function queueLiveUpdate() {
    if (!sessionActive) return;
    changeVersion += 1;
    saveSessionDraft();
    window.clearTimeout(saveTimer);
    errorBox.textContent = "";
    errorBox.classList.remove("is-visible");
    setSyncState("Sinyal simulasi diterima · menyimpan update live...", "saving");
    saveTimer = window.setTimeout(saveLiveUpdate, 150);
  }

  function saveLiveUpdate() {
    if (!sessionActive || !form.checkValidity()) return;
    if (saveInProgress) {
      saveQueued = true;
      return;
    }

    var version = changeVersion;
    var categoryCounts = Object.create(null);
    Object.keys(ngCountsByType).forEach(function (category) {
      categoryCounts[category] = ngCountsByType[category];
    });
    var payload = {
      date: localDateValue(),
      machine: form.elements.machine.value,
      line: form.elements.line.value,
      part: form.elements.part.value,
      operator: form.elements.operator.value.trim(),
      shift: form.elements.shift.value,
      status: form.elements.status.value,
      goodCount: Number(form.elements.goodCount.value),
      rejectCount: Number(form.elements.rejectCount.value),
      targetCount: Number(form.elements.targetCount.value),
      ngCountsByType: categoryCounts
    };

    saveInProgress = true;
    setSyncState("Menyimpan update live...", "saving");
    requestApi("/api/live-production", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }, "Server tidak merespons saat menyimpan. Periksa koneksi, lalu coba lagi.")
      .then(function (result) {
        if (!result.entry) throw new Error("Server tidak mengembalikan data live yang disimpan.");
        setConnectionStatus(true);
        setSyncState("Tersimpan otomatis pukul " +
          new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) +
          " · dashboard Live diperbarui.", "saved");
      })
      .catch(function (error) {
        setConnectionStatus(false);
        errorBox.textContent = "Update produksi tidak berhasil disimpan: " + error.message;
        errorBox.classList.add("is-visible");
        setSyncState("Gagal tersimpan · klik hitungan OK/NG untuk mencoba lagi.", "waiting");
      })
      .then(function () {
        saveInProgress = false;
        if (saveQueued || version !== changeVersion) {
          saveQueued = false;
          window.clearTimeout(saveTimer);
          saveLiveUpdate();
        }
      });
  }

  function saveInitialSessionAndOpenPage() {
    var categoryCounts = Object.create(null);
    Object.keys(ngCountsByType).forEach(function (category) {
      categoryCounts[category] = ngCountsByType[category];
    });
    var payload = {
      date: localDateValue(),
      machine: form.elements.machine.value,
      line: form.elements.line.value,
      part: form.elements.part.value,
      operator: form.elements.operator.value.trim(),
      shift: form.elements.shift.value,
      status: form.elements.status.value,
      goodCount: Number(form.elements.goodCount.value),
      rejectCount: Number(form.elements.rejectCount.value),
      targetCount: Number(form.elements.targetCount.value),
      ngCountsByType: categoryCounts
    };

    requestApi("/api/live-production", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    }, "Server tidak merespons saat menyimpan sesi. Periksa koneksi, lalu coba lagi.")
      .then(function (result) {
        if (!result.entry) throw new Error("Server tidak mengembalikan sesi yang disimpan.");
        setConnectionStatus(true);
        window.location.assign("/pages/operator-session.html");
      })
      .catch(function (error) {
        setSessionActive(false);
        clearSessionDraft();
        startButton.textContent = "Mulai hitung OK/NG";
        setConnectionStatus(false);
        errorBox.textContent = "Sesi shift tidak dapat disimpan: " + error.message;
        errorBox.classList.add("is-visible");
        setSyncState("Gagal menyimpan sesi · periksa koneksi lalu coba lagi.", "waiting");
      });
  }

  function startSession(event) {
    event.preventDefault();
    if (sessionActive) return;
    if (!form.reportValidity()) return;

    errorBox.textContent = "";
    errorBox.classList.remove("is-visible");
    startButton.disabled = true;
    startButton.textContent = "Memulai sesi...";
    setSyncState("Memeriksa hitungan mesin dan shift...", "saving");

    var sessionQuery = new URLSearchParams({
      date: localDateValue(),
      machine: form.elements.machine.value,
      line: form.elements.line.value,
      shift: form.elements.shift.value
    });
    requestApi(
      "/api/live-production/session?" + sessionQuery.toString(),
      null,
      "Server tidak merespons saat memeriksa sesi. Periksa koneksi, lalu coba lagi."
    )
      .then(function (result) {
        var existingEntry = result.entry;

        if (existingEntry) {
          if (!hasOption(form.elements.status, existingEntry.status)) {
            throw new Error("Data sesi tersimpan memiliki part atau status yang tidak dikenali.");
          }
          if (existingEntry.line && existingEntry.line !== form.elements.line.value) {
            throw new Error("Data sesi tersimpan memiliki line yang berbeda dari pilihan.");
          }
          if (!hasOption(form.elements.part, existingEntry.part)) {
            throw new Error("Data sesi tersimpan memiliki part yang tidak diizinkan untuk kombinasi ini.");
          }
          form.elements.part.value = existingEntry.part;
          form.elements.status.value = existingEntry.status;
          form.elements.goodCount.value = String(existingEntry.goodCount);
          form.elements.rejectCount.value = String(existingEntry.rejectCount);
          form.elements.targetCount.value = String(existingEntry.targetCount);
          ngCountsByType = Object.assign(
            Object.create(null),
            existingEntry.ngCountsByType || {}
          );
        } else {
          form.elements.goodCount.value = "0";
          form.elements.rejectCount.value = "0";
          ngCountsByType = Object.create(null);
        }

        setSessionActive(true);
        changeVersion += 1;
        saveSessionDraft();
        setSyncState(existingEntry
          ? "Sesi shift yang sama ditemukan · hitungan dilanjutkan."
          : "Sesi shift baru dimulai · hitungan OK/NG dimulai dari 0.", "saving");
        saveInitialSessionAndOpenPage();
      })
      .catch(function (error) {
        startButton.disabled = operatorCombinations.length === 0;
        startButton.textContent = "Mulai hitung OK/NG";
        setConnectionStatus(false);
        errorBox.textContent = "Sesi shift tidak dapat dimulai: " + error.message;
        errorBox.classList.add("is-visible");
        setSyncState("Gagal memulai sesi · periksa koneksi lalu coba lagi.", "waiting");
      });
  }

  function incrementCount(field) {
    if (!sessionActive || form.elements.status.value !== "Running") return;
    field.value = String(Number(field.value) + 1);
    queueLiveUpdate();
  }

  function incrementNgCount() {
    if (!sessionActive || form.elements.status.value !== "Running") return;
    var category = ngTypeInput.value.trim();
    if (!category) {
      errorBox.textContent = "Isi jenis NG sebelum menambahkan hitungan.";
      errorBox.classList.add("is-visible");
      ngTypeInput.focus();
      return;
    }

    errorBox.textContent = "";
    errorBox.classList.remove("is-visible");
    form.elements.rejectCount.value = String(Number(form.elements.rejectCount.value) + 1);
    ngCountsByType[category] = Number(ngCountsByType[category] || 0) + 1;
    queueLiveUpdate();
  }

  function endSession() {
    window.clearTimeout(saveTimer);
    setSessionActive(false);
    startButton.textContent = "Mulai hitung OK/NG";
    clearSessionDraft();
    setSyncState("Sesi diakhiri · data terakhir tetap tersimpan di dashboard Live.", "saved");
  }

  function initializeOperator() {
    fetch("/api/auth/me")
      .then(function (response) {
        if (response.status === 401) {
          window.location.assign("/login.html");
          return null;
        }
        return readApiResponse(response);
      })
      .then(function (result) {
        if (!result) return;
        if (!result.user || typeof result.user.username !== "string") {
          throw new Error("Informasi operator dari server tidak valid.");
        }
        form.elements.operator.value = result.user.username;
        return fetch("/api/master-data/options")
          .then(readApiResponse)
          .then(function (options) {
            setOperatorCombinations(options.combinations);
            setConnectionStatus(true);
            if (!operatorCombinations.length) {
              startButton.disabled = true;
              errorBox.textContent = "Belum ada kombinasi mesin, line, dan part yang aktif. Hubungi admin.";
              errorBox.classList.add("is-visible");
              setSyncState("Admin perlu menyiapkan master data sebelum sesi dapat dimulai.", "waiting");
              return;
            }
            var qrSelectionApplied = applyQrSelection();
            restoreSessionDraft();
            if (qrSelectionApplied && !sessionActive) {
              setSyncState("Mesin dan line dipilih dari QR · pilih part, shift, dan target untuk mulai.", "saved");
            }
          });
      })
      .catch(function (error) {
        setConnectionStatus(false);
        errorBox.textContent = "Identitas operator tidak dapat diverifikasi: " + error.message;
        errorBox.classList.add("is-visible");
      });
  }

  form.addEventListener("submit", startSession);
  form.elements.machine.addEventListener("change", function () {
    populateLineOptions();
  });
  form.elements.line.addEventListener("change", function () {
    populatePartOptions();
  });
  form.elements.status.addEventListener("change", function () {
    updateCounterAvailability();
    queueLiveUpdate();
  });
  simulateOkButton.addEventListener("click", function () {
    incrementCount(form.elements.goodCount);
  });
  simulateNgButton.addEventListener("click", function () {
    incrementNgCount();
  });
  endButton.addEventListener("click", endSession);

  initializeOperator();
}());
