const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  createScheduledBackupService,
  parseIntervalHours
} = require("../src/services/scheduled-backup-service");

test("uses a 24-hour default and validates configured backup intervals", function () {
  assert.equal(parseIntervalHours(undefined), 24);
  assert.equal(parseIntervalHours("2"), 2);
  assert.throws(function () { parseIntervalHours("0"); }, /antara 1 dan 720/);
  assert.throws(function () { parseIntervalHours("1.5"); }, /antara 1 dan 720/);
});

test("writes scheduled backups atomically and prevents overlapping snapshots", async function () {
  const directory = await fs.promises.mkdtemp(path.join(os.tmpdir(), "oee-backup-test-"));
  let resolveBackup;
  let backupCalls = 0;
  const service = createScheduledBackupService({
    directory: directory,
    intervalHours: 24,
    createBackup: function () {
      backupCalls += 1;
      return new Promise(function (resolve) {
        resolveBackup = resolve;
      });
    },
    logger: { info: function () {}, error: function () {} }
  });

  try {
    const first = service.writeScheduledBackup();
    const overlapping = service.writeScheduledBackup();
    assert.equal(backupCalls, 1);
    resolveBackup({
      generatedAt: "2026-12-18T03:04:05.006Z",
      format: "oee-monitor-backup",
      formatVersion: 1,
      data: {}
    });

    const destination = await first;
    assert.equal(await overlapping, destination);
    assert.equal(path.basename(destination), "oee-monitor-backup-2026-12-18T03-04-05-006Z.json");
    const stored = JSON.parse(await fs.promises.readFile(destination, "utf8"));
    assert.equal(stored.format, "oee-monitor-backup");
    assert.equal(backupCalls, 1);
  } finally {
    await fs.promises.rm(directory, { recursive: true, force: true });
  }
});

test("starts an immediate backup, schedules repeats, and stops its timer", async function () {
  let callback;
  let delay;
  let timerCleared = false;
  let resolveBackup;
  const service = createScheduledBackupService({
    directory: path.join(os.tmpdir(), "oee-scheduled-start-test"),
    intervalHours: 3,
    createBackup: function () {
      return new Promise(function (resolve) { resolveBackup = resolve; });
    },
    setInterval: function (fn, interval) {
      callback = fn;
      delay = interval;
      return 123;
    },
    clearInterval: function (timer) {
      timerCleared = timer === 123;
    },
    makeDirectory: async function () {},
    writeFile: async function () {},
    renameFile: async function () {},
    logger: { info: function () {}, error: function () {} }
  });

  service.start();
  assert.equal(delay, 3 * 60 * 60 * 1000);
  assert.equal(typeof callback, "function");
  resolveBackup({ generatedAt: "2026-12-18T00:00:00.000Z" });
  await service.stop();
  assert.equal(timerCleared, true);
});
