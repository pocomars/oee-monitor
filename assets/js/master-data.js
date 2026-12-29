(function () {
  "use strict";

  var errorBox = document.getElementById("master-data-error");
  var combinationForm = document.getElementById("master-combination-form");
  var combinationBody = document.getElementById("master-combinations-list");
  var qrForm = document.getElementById("master-qr-form");
  var qrBaseUrl = qrForm.elements.baseUrl;
  var qrAddressHint = document.getElementById("master-qr-address-hint");
  var qrErrorBox = document.getElementById("master-qr-error");
  var qrList = document.getElementById("master-qr-list");
  var catalogConfig = {
    machines: { label: "mesin", listId: "master-machines-list", countId: "master-machines-count" },
    lines: { label: "line", listId: "master-lines-list", countId: "master-lines-count" },
    parts: { label: "part", listId: "master-parts-list", countId: "master-parts-count" }
  };
  var currentData = { machines: [], lines: [], parts: [], combinations: [] };

  function readResponse(response) {
    return response.text().then(function (text) {
      var body;
      try {
        body = JSON.parse(text);
      } catch (error) {
        throw new Error("Respons server tidak valid.");
      }
      if (!response.ok) throw new Error(body.error || "Permintaan gagal.");
      return body;
    });
  }

  function showError(error) {
    errorBox.textContent = error.message;
    errorBox.hidden = false;
  }

  function clearError() {
    errorBox.textContent = "";
    errorBox.hidden = true;
  }

  function renderCatalog(type, items) {
    var config = catalogConfig[type];
    var list = document.getElementById(config.listId);
    var activeCount = items.filter(function (item) { return item.isActive; }).length;
    list.replaceChildren();
    document.getElementById(config.countId).textContent = activeCount + " aktif";

    if (!items.length) {
      var empty = document.createElement("li");
      empty.className = "master-data-empty";
      empty.textContent = "Belum ada " + config.label + ".";
      list.appendChild(empty);
      return;
    }

    items.forEach(function (item) {
      var row = document.createElement("li");
      var name = document.createElement("span");
      var status = document.createElement("span");
      var button = document.createElement("button");
      row.className = "master-data-item";
      name.className = "master-data-item-name";
      name.textContent = item.name;
      status.className = item.isActive ? "master-data-status is-active" : "master-data-status";
      status.textContent = item.isActive ? "Aktif" : "Nonaktif";
      button.className = "secondary-button master-data-toggle";
      button.type = "button";
      button.textContent = item.isActive ? "Nonaktifkan" : "Aktifkan";
      button.addEventListener("click", function () {
        button.disabled = true;
        fetch("/api/admin/master-data/" + type + "/" + encodeURIComponent(item.id), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !item.isActive })
        })
          .then(readResponse)
          .then(loadMasterData)
          .catch(function (error) {
            button.disabled = false;
            showError(error);
          });
      });
      row.appendChild(name);
      row.appendChild(status);
      row.appendChild(button);
      list.appendChild(row);
    });
  }

  function appendOptions(select, items, placeholder) {
    select.replaceChildren();
    var initial = document.createElement("option");
    initial.value = "";
    initial.textContent = placeholder;
    select.appendChild(initial);
    items.filter(function (item) { return item.isActive; }).forEach(function (item) {
      var option = document.createElement("option");
      option.value = String(item.id);
      option.textContent = item.name;
      select.appendChild(option);
    });
    select.disabled = select.options.length === 1;
  }

  function renderCombinations(combinations) {
    combinationBody.replaceChildren();
    if (!combinations.length) {
      var emptyRow = document.createElement("tr");
      var emptyCell = document.createElement("td");
      emptyRow.className = "empty-row";
      emptyCell.colSpan = 5;
      emptyCell.textContent = "Belum ada kombinasi produksi.";
      emptyRow.appendChild(emptyCell);
      combinationBody.appendChild(emptyRow);
      return;
    }

    combinations.forEach(function (combination) {
      var row = document.createElement("tr");
      [combination.machine, combination.line, combination.part].forEach(function (value) {
        var cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
      });
      var statusCell = document.createElement("td");
      statusCell.textContent = !combination.catalogsActive
        ? "Master nonaktif"
        : combination.isActive ? "Aktif" : "Nonaktif";
      var actionCell = document.createElement("td");
      var button = document.createElement("button");
      button.className = "secondary-button";
      button.type = "button";
      button.textContent = combination.isActive ? "Nonaktifkan" : "Aktifkan";
      button.addEventListener("click", function () {
        button.disabled = true;
        fetch("/api/admin/master-data/combinations/" + encodeURIComponent(combination.id), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !combination.isActive })
        })
          .then(readResponse)
          .then(loadMasterData)
          .catch(function (error) {
            button.disabled = false;
            showError(error);
          });
      });
      actionCell.appendChild(button);
      row.appendChild(statusCell);
      row.appendChild(actionCell);
      combinationBody.appendChild(row);
    });
  }

  function normalizedQrBaseUrl() {
    var url;
    try {
      url = new URL(qrBaseUrl.value.trim());
    } catch (error) {
      throw new Error("Masukkan alamat server lengkap, misalnya http://192.168.1.20:3000.");
    }
    if ((url.protocol !== "http:" && url.protocol !== "https:") ||
        url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
      throw new Error("Alamat QR harus berupa alamat dasar server tanpa path atau kredensial.");
    }
    return url.origin;
  }

  function renderOperatorQrs(combinations, baseUrl) {
    var pairs = new Map();
    combinations.filter(function (combination) {
      return combination.isActive && combination.catalogsActive;
    }).forEach(function (combination) {
      var key = combination.machine + "\u0000" + combination.line;
      if (!pairs.has(key)) {
        pairs.set(key, {
          id: combination.id,
          machine: combination.machine,
          line: combination.line
        });
      }
    });

    qrList.replaceChildren();
    if (!pairs.size) {
      var empty = document.createElement("p");
      empty.className = "master-qr-empty";
      empty.textContent = "Aktifkan kombinasi mesin dan line terlebih dahulu untuk membuat QR.";
      qrList.appendChild(empty);
      return;
    }

    pairs.forEach(function (pair) {
      var card = document.createElement("article");
      var title = document.createElement("h3");
      var image = document.createElement("img");
      var download = document.createElement("a");
      var endpoint = "/api/admin/master-data/combinations/" +
        encodeURIComponent(pair.id) + "/qr?baseUrl=" + encodeURIComponent(baseUrl);

      card.className = "master-qr-card";
      title.textContent = pair.machine + " · " + pair.line;
      image.className = "master-qr-image";
      image.alt = "QR operator untuk " + pair.machine + " dan " + pair.line;
      image.loading = "lazy";
      image.src = endpoint;
      image.addEventListener("error", function () {
        image.hidden = true;
        var imageError = document.createElement("p");
        imageError.className = "master-qr-image-error";
        imageError.textContent = "QR gagal dimuat. Coba perbarui.";
        card.insertBefore(imageError, download);
      }, { once: true });
      download.className = "secondary-button";
      download.href = endpoint + "&download=1";
      download.textContent = "Unduh PNG";
      download.setAttribute("download", "");

      card.appendChild(title);
      card.appendChild(image);
      card.appendChild(download);
      qrList.appendChild(card);
    });
  }

  function refreshOperatorQrs() {
    qrErrorBox.textContent = "";
    qrErrorBox.hidden = true;
    qrErrorBox.classList.remove("is-visible");
    try {
      renderOperatorQrs(currentData.combinations, normalizedQrBaseUrl());
    } catch (error) {
      qrList.replaceChildren();
      qrErrorBox.textContent = error.message;
      qrErrorBox.hidden = false;
      qrErrorBox.classList.add("is-visible");
    }
  }

  function updateQrAddressHint() {
    try {
      var url = new URL(qrBaseUrl.value);
      if ((url.protocol !== "http:" && url.protocol !== "https:") ||
          url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
        qrAddressHint.textContent = "Masukkan alamat dasar server dengan http:// atau https:// tanpa path.";
        return;
      }
      if (url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]") {
        qrAddressHint.textContent = "Alamat localhost hanya bisa dipakai di komputer server. Untuk scan dari HP, ganti dengan IP LAN komputer server.";
        return;
      }
    } catch (error) {
      qrAddressHint.textContent = "Gunakan alamat lengkap yang diawali http:// atau https://.";
      return;
    }
    qrAddressHint.textContent = "QR memakai alamat ini. Perbarui dan cetak ulang QR jika IP server berubah.";
  }

  function loadMasterData() {
    return fetch("/api/admin/master-data")
      .then(readResponse)
      .then(function (data) {
        clearError();
        currentData = data;
        Object.keys(catalogConfig).forEach(function (type) {
          renderCatalog(type, currentData[type]);
        });
        appendOptions(combinationForm.elements.machineId, currentData.machines, "Pilih mesin");
        appendOptions(combinationForm.elements.lineId, currentData.lines, "Pilih line");
        appendOptions(combinationForm.elements.partId, currentData.parts, "Pilih part");
        renderCombinations(currentData.combinations);
        refreshOperatorQrs();
      })
      .catch(showError);
  }

  qrBaseUrl.value = window.location.origin;
  updateQrAddressHint();
  qrBaseUrl.addEventListener("input", updateQrAddressHint);
  qrForm.addEventListener("submit", function (event) {
    event.preventDefault();
    refreshOperatorQrs();
  });

  document.querySelectorAll(".master-data-form").forEach(function (form) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      clearError();
      var type = form.dataset.catalog;
      var submitButton = form.querySelector('button[type="submit"]');
      submitButton.disabled = true;
      fetch("/api/admin/master-data/" + type, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.elements.name.value })
      })
        .then(readResponse)
        .then(function () {
          form.reset();
          return loadMasterData();
        })
        .catch(showError)
        .then(function () {
          submitButton.disabled = false;
        });
    });
  });

  combinationForm.addEventListener("submit", function (event) {
    event.preventDefault();
    clearError();
    var submitButton = combinationForm.querySelector('button[type="submit"]');
    submitButton.disabled = true;
    fetch("/api/admin/master-data/combinations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        machineId: Number(combinationForm.elements.machineId.value),
        lineId: Number(combinationForm.elements.lineId.value),
        partId: Number(combinationForm.elements.partId.value)
      })
    })
      .then(readResponse)
      .then(function () {
        combinationForm.reset();
        return loadMasterData();
      })
      .catch(showError)
      .then(function () {
        submitButton.disabled = false;
      });
  });

  loadMasterData();
}());
