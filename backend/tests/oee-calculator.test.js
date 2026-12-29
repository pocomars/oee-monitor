const test = require("node:test");
const assert = require("node:assert/strict");
const calculateMetrics = require("../src/services/oee-calculator");

test("calculates OEE components from production inputs", function () {
  const result = calculateMetrics({
    plannedMinutes: 450,
    downtimeMinutes: 45,
    cycleSeconds: 2.5,
    totalCount: 9720,
    goodCount: 9600
  });

  assert.equal(result.availability, 0.9);
  assert.equal(result.performance, 1);
  assert.equal(result.quality, 9600 / 9720);
  assert.equal(result.oee, 0.9 * (9600 / 9720));
});

test("returns zero performance and OEE when downtime consumes the full shift", function () {
  const result = calculateMetrics({
    plannedMinutes: 60,
    downtimeMinutes: 60,
    cycleSeconds: 2,
    totalCount: 100,
    goodCount: 95
  });

  assert.equal(result.availability, 0);
  assert.equal(result.performance, 0);
  assert.equal(result.quality, 0.95);
  assert.equal(result.oee, 0);
});
