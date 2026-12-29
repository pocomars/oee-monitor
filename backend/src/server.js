const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });

const express = require("express");
const helmet = require("helmet");
const apiRouter = require("./routes/api");
const pool = require("./config/database");
const errorHandler = require("./middleware/error-handler");
const authService = require("./services/auth-service");
const { createScheduledBackupService } = require("./services/scheduled-backup-service");
const { getSessionUser } = require("./middleware/authentication");

const app = express();
const projectRoot = path.resolve(__dirname, "../..");
const allowedPages = new Set([
  "live.html",
  "operator.html",
  "operator-session.html",
  "machines.html",
  "reports.html",
  "downtime.html",
  "admin.html",
  "master-data.html"
]);
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "0.0.0.0";
const scheduledBackup = createScheduledBackupService({
  directory: process.env.OEE_BACKUP_DIR,
  intervalHours: process.env.OEE_BACKUP_INTERVAL_HOURS
});

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT harus berupa angka antara 1 dan 65535.");
}
if (!host.trim()) {
  throw new Error("HOST tidak boleh kosong.");
}

app.disable("x-powered-by");
app.use(helmet({ strictTransportSecurity: false }));
app.use(express.json({ limit: "25mb" }));
app.use("/api", apiRouter);
app.use("/assets", express.static(path.join(projectRoot, "assets")));

app.get(["/login", "/login.html"], function (req, res) {
  res.sendFile(path.join(projectRoot, "pages", "login.html"));
});

app.get(["/", "/index.html"], function (req, res) {
  if (!getSessionUser(req)) return res.redirect("/login.html");
  res.sendFile(path.join(projectRoot, "index.html"));
});

app.get("/pages/:page", function (req, res, next) {
  if (!allowedPages.has(req.params.page)) return next();
  const user = getSessionUser(req);
  if (!user) {
    return res.redirect("/login.html?next=" + encodeURIComponent(req.originalUrl));
  }
  if ((req.params.page === "admin.html" || req.params.page === "master-data.html") && user.role !== "admin") {
    return res.redirect("/pages/operator.html");
  }
  if ((req.params.page === "operator.html" || req.params.page === "operator-session.html") &&
      user.role !== "operator") {
    return res.redirect("/pages/admin.html");
  }
  return res.sendFile(path.join(projectRoot, "pages", req.params.page));
});

app.use(function (req, res) {
  res.status(404).send("Halaman tidak ditemukan.");
});
app.use(errorHandler);

let server;

authService.ensureBootstrapAdmin()
  .then(function () {
    server = app.listen(port, host, function () {
      console.log("OEE Monitor berjalan di http://" + host + ":" + port);
      scheduledBackup.start();
    });
  })
  .catch(function (error) {
    console.error("Gagal menyiapkan akun admin awal:", error.message);
    pool.end().catch(function (closeError) {
      console.error("Gagal menutup koneksi database:", closeError);
    }).finally(function () {
      process.exitCode = 1;
    });
  });

function shutdown() {
  if (!server) return;
  const activeServer = server;
  server = null;
  activeServer.close(function () {
    scheduledBackup.stop().then(function () {
      return pool.end();
    }).then(function () {
      process.exit(0);
    }).catch(function (error) {
      console.error("Gagal menutup koneksi database:", error);
      process.exit(1);
    });
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
