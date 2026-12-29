const fs = require("fs");
const path = require("path");

const DEFAULT_INTERVAL_HOURS = 24;
const MAX_INTERVAL_HOURS = 720;

function parseIntervalHours(value) {
  if (value === undefined || value === "") return DEFAULT_INTERVAL_HOURS;
  const hours = Number(value);
  if (!Number.isInteger(hours) || hours < 1 || hours > MAX_INTERVAL_HOURS) {
    throw new Error("OEE_BACKUP_INTERVAL_HOURS harus berupa bilangan bulat antara 1 dan 720.");
  }
  return hours;
}

function createScheduledBackupService(options) {
  const settings = options || {};
  const intervalHours = parseIntervalHours(settings.intervalHours);
  const projectRoot = path.resolve(__dirname, "../../..");
  const configuredDirectory = settings.directory || "backups";
  const directory = path.isAbsolute(configuredDirectory)
    ? path.resolve(configuredDirectory)
    : path.resolve(projectRoot, configuredDirectory);
  const writeFile = settings.writeFile || fs.promises.writeFile.bind(fs.promises);
  const renameFile = settings.renameFile || fs.promises.rename.bind(fs.promises);
  const makeDirectory = settings.makeDirectory || fs.promises.mkdir.bind(fs.promises);
  const removeFile = settings.removeFile || fs.promises.unlink.bind(fs.promises);
  const setTimer = settings.setInterval || setInterval;
  const clearTimer = settings.clearInterval || clearInterval;
  const logger = settings.logger || console;
  const createBackup = settings.createBackup || function () {
    return require("./backup-service").createBackup();
  };
  let timer = null;
  let inFlight = null;

  async function writeScheduledBackup() {
    if (inFlight) return inFlight;
    inFlight = (async function () {
      const backup = await createBackup();
      const timestamp = backup.generatedAt.replace(/[:.]/g, "-");
      const filename = "oee-monitor-backup-" + timestamp + ".json";
      const destination = path.join(directory, filename);
      const temporaryPath = destination + ".tmp";

      await makeDirectory(directory, { recursive: true });
      try {
        await writeFile(temporaryPath, JSON.stringify(backup), { encoding: "utf8", flag: "wx" });
        await renameFile(temporaryPath, destination);
      } catch (error) {
        try {
          await removeFile(temporaryPath);
        } catch (cleanupError) {
          if (cleanupError.code !== "ENOENT") error.cleanupError = cleanupError;
        }
        throw error;
      }
      logger.info("Backup otomatis berhasil dibuat:", destination);
      return destination;
    })();

    try {
      return await inFlight;
    } finally {
      inFlight = null;
    }
  }

  function runScheduledBackup() {
    writeScheduledBackup().catch(function (error) {
      logger.error("Backup otomatis gagal:", error);
    });
  }

  return {
    start() {
      if (timer) return;
      timer = setTimer(runScheduledBackup, intervalHours * 60 * 60 * 1000);
      runScheduledBackup();
    },
    async stop() {
      if (timer) {
        clearTimer(timer);
        timer = null;
      }
      if (inFlight) {
        try {
          await inFlight;
        } catch (error) {
          logger.error("Backup otomatis gagal saat server berhenti:", error);
        }
      }
    },
    writeScheduledBackup
  };
}

module.exports = { createScheduledBackupService, parseIntervalHours };
