(function () {
  "use strict";

  var button = document.getElementById("download-backup");
  var restoreButton = document.getElementById("restore-backup");
  var restoreFile = document.getElementById("restore-backup-file");
  var status = document.getElementById("backup-status");
  var errorBox = document.getElementById("backup-error");

  button.addEventListener("click", function () {
    button.disabled = true;
    status.textContent = "Menyiapkan file backup...";
    errorBox.textContent = "";
    errorBox.classList.remove("is-visible");

    fetch("/api/admin/backup")
      .then(function (response) {
        if (!response.ok) {
          return response.json().then(function (body) {
            throw new Error(body.error || "Backup gagal dibuat.");
          });
        }
        var disposition = response.headers.get("Content-Disposition") || "";
        var filenameMatch = disposition.match(/filename="([^"]+)"/i);
        return response.blob().then(function (blob) {
          return {
            blob: blob,
            filename: filenameMatch ? filenameMatch[1] : "oee-monitor-backup.json"
          };
        });
      })
      .then(function (download) {
        var url = URL.createObjectURL(download.blob);
        var link = document.createElement("a");
        link.href = url;
        link.download = download.filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(function () {
          URL.revokeObjectURL(url);
        }, 1000);
        status.textContent = "Backup berhasil diunduh. Simpan file ini di tempat yang aman.";
      })
      .catch(function (error) {
        errorBox.textContent = "Backup gagal: " + error.message;
        errorBox.classList.add("is-visible");
        status.textContent = "";
      })
      .then(function () {
        button.disabled = false;
      });
  });

  restoreButton.addEventListener("click", function () {
    var file = restoreFile.files && restoreFile.files[0];
    if (!file) {
      errorBox.textContent = "Pilih file backup JSON terlebih dahulu.";
      errorBox.classList.add("is-visible");
      status.textContent = "";
      return;
    }
    if (!window.confirm("Pulihkan data dari file ini? Seluruh data aplikasi saat ini akan diganti.")) {
      return;
    }

    restoreButton.disabled = true;
    button.disabled = true;
    status.textContent = "Memvalidasi dan memulihkan backup...";
    errorBox.textContent = "";
    errorBox.classList.remove("is-visible");

    file.text()
      .then(function (text) {
        var backup;
        try {
          backup = JSON.parse(text);
        } catch (error) {
          throw new Error("File bukan JSON yang valid.");
        }
        return fetch("/api/admin/backup/restore", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(backup)
        });
      })
      .then(function (response) {
        return response.json().then(function (body) {
          if (!response.ok) throw new Error(body.error || "Backup gagal dipulihkan.");
          return body;
        });
      })
      .then(function (result) {
        status.textContent = "Backup berhasil dipulihkan.";
        restoreFile.value = "";
        window.alert("Pemulihan selesai. Muat ulang halaman untuk melihat data terbaru.");
        console.log("Restore result:", result);
      })
      .catch(function (error) {
        errorBox.textContent = "Pemulihan gagal: " + error.message;
        errorBox.classList.add("is-visible");
        status.textContent = "";
      })
      .then(function () {
        restoreButton.disabled = false;
        button.disabled = false;
      });
  });
}());
