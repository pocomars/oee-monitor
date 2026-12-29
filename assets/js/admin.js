(function () {
  "use strict";

  var form = document.getElementById("operator-account-form");
  var errorBox = document.getElementById("operator-account-error");
  var statusLabel = document.getElementById("operator-account-status");
  var listBody = document.getElementById("operator-list-body");
  var countLabel = document.getElementById("operator-count");
  var auditLogBody = document.getElementById("audit-log-body");
  var auditLogCount = document.getElementById("audit-log-count");
  var auditLogPage = 1;
  var auditLogTotalPages = 1;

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

  function renderOperators(operators) {
    listBody.replaceChildren();
    countLabel.textContent = operators.length + " operator";
    if (!operators.length) {
      var emptyRow = document.createElement("tr");
      emptyRow.className = "empty-row";
      var emptyCell = document.createElement("td");
      emptyCell.colSpan = 3;
      emptyCell.textContent = "Belum ada akun operator.";
      emptyRow.appendChild(emptyCell);
      listBody.appendChild(emptyRow);
      return;
    }

    operators.forEach(function (operator) {
      var row = document.createElement("tr");
      var usernameCell = document.createElement("td");
      var statusCell = document.createElement("td");
      var actionCell = document.createElement("td");
      var actionButton = document.createElement("button");
      usernameCell.textContent = operator.username;
      statusCell.textContent = operator.is_active ? "Aktif" : "Nonaktif";
      actionButton.className = "secondary-button";
      actionButton.type = "button";
      actionButton.textContent = operator.is_active ? "Nonaktifkan" : "Aktifkan";
      actionButton.addEventListener("click", function () {
        actionButton.disabled = true;
        fetch("/api/admin/operators/" + encodeURIComponent(operator.id), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: !operator.is_active })
        })
          .then(readResponse)
          .then(loadOperators)
          .catch(function (error) {
            actionButton.disabled = false;
            errorBox.textContent = error.message;
            errorBox.classList.add("is-visible");
          });
      });
      actionCell.appendChild(actionButton);
      row.appendChild(usernameCell);
      row.appendChild(statusCell);
      row.appendChild(actionCell);
      listBody.appendChild(row);
    });
  }

  function loadOperators() {
    return fetch("/api/admin/operators")
      .then(readResponse)
      .then(function (result) {
        renderOperators(result.operators);
      })
      .catch(function (error) {
        countLabel.textContent = "Tidak tersedia";
        listBody.querySelector("td").textContent = "Akun operator gagal dimuat.";
        errorBox.textContent = error.message;
        errorBox.classList.add("is-visible");
      });
  }

  function loadAuditLog() {
    var errorBox = document.getElementById("audit-log-error");
    errorBox.textContent = "";
    errorBox.classList.remove("is-visible");
    fetch("/api/admin/audit-logs?page=" + auditLogPage)
      .then(readResponse)
      .then(function (result) {
        auditLogBody.replaceChildren();
        auditLogTotalPages = result.pagination.totalPages;
        auditLogCount.textContent = result.pagination.total + " catatan";
        document.getElementById("audit-log-page").textContent =
          "Halaman " + result.pagination.page + " dari " + auditLogTotalPages;
        document.getElementById("audit-log-prev").disabled = auditLogPage <= 1;
        document.getElementById("audit-log-next").disabled = auditLogPage >= auditLogTotalPages;
        if (!result.events.length) {
          var emptyRow = document.createElement("tr");
          emptyRow.className = "empty-row";
          var emptyCell = document.createElement("td");
          emptyCell.colSpan = 5;
          emptyCell.textContent = "Belum ada aktivitas tercatat.";
          emptyRow.appendChild(emptyCell);
          auditLogBody.appendChild(emptyRow);
          return;
        }
        result.events.forEach(function (event) {
          var row = document.createElement("tr");
          var dateCell = document.createElement("td");
          var actorCell = document.createElement("td");
          var actionCell = document.createElement("td");
          var entityCell = document.createElement("td");
          var detailsCell = document.createElement("td");
          dateCell.textContent = new Date(event.createdAt).toLocaleString("id-ID");
          actorCell.textContent = event.actorUsername + " (" + event.actorRole + ")";
          actionCell.textContent = event.action;
          entityCell.textContent = event.entityType +
            (event.entityId ? " · " + event.entityId : "");
          detailsCell.textContent = JSON.stringify(event.details || {});
          row.appendChild(dateCell);
          row.appendChild(actorCell);
          row.appendChild(actionCell);
          row.appendChild(entityCell);
          row.appendChild(detailsCell);
          auditLogBody.appendChild(row);
        });
      })
      .catch(function (error) {
        auditLogCount.textContent = "Tidak tersedia";
        var cell = auditLogBody.querySelector("td");
        if (cell) cell.textContent = "Audit log gagal dimuat.";
        errorBox.textContent = error.message;
        errorBox.classList.add("is-visible");
      });
  }

  document.getElementById("audit-log-prev").addEventListener("click", function () {
    if (auditLogPage > 1) {
      auditLogPage -= 1;
      loadAuditLog();
    }
  });
  document.getElementById("audit-log-next").addEventListener("click", function () {
    if (auditLogPage < auditLogTotalPages) {
      auditLogPage += 1;
      loadAuditLog();
    }
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    errorBox.textContent = "";
    errorBox.classList.remove("is-visible");
    statusLabel.textContent = "";
    var submitButton = form.querySelector('button[type="submit"]');
    submitButton.disabled = true;

    fetch("/api/admin/operators", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: form.elements.username.value,
        password: form.elements.password.value
      })
    })
      .then(readResponse)
      .then(function () {
        form.reset();
        statusLabel.textContent = "Akun operator berhasil dibuat.";
        return loadOperators();
      })
      .catch(function (error) {
        errorBox.textContent = error.message;
        errorBox.classList.add("is-visible");
      })
      .then(function () {
        submitButton.disabled = false;
      });
  });

  loadOperators();
  loadAuditLog();
}());
