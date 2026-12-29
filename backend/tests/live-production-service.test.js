const test = require("node:test");
const assert = require("node:assert/strict");
const summarizeDowntime = require("../src/services/downtime-calculator");

test("sums overlapping downtime events once and rounds up to whole minutes", function () {
  const summary = summarizeDowntime([
    {
      started_at: "2026-12-24T01:00:00.000Z",
      ended_at: "2026-12-24T01:02:30.000Z",
      reason: "Menunggu material"
    },
    {
      started_at: "2026-12-24T01:01:00.000Z",
      ended_at: "2026-12-24T01:03:00.000Z",
      reason: "Mesin macet"
    }
  ]);

  assert.equal(summary.minutes, 3);
  assert.equal(summary.reason, "Menunggu material; Mesin macet");
});

test("uses an empty downtime reason when no events were recorded", function () {
  assert.deepEqual(summarizeDowntime([]), { minutes: 0, reason: "" });
});
