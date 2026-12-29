const test = require("node:test");
const assert = require("node:assert/strict");
const { createReportAnalyticsService } = require("../src/services/report-analytics-service");

test("returns SQL-aggregated machine statistics with paginated machine rows", async function () {
  const calls = [];
  const service = createReportAnalyticsService({
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.startsWith("SELECT COUNT(DISTINCT")) {
        return { rows: [{ machine_count: 21, report_count: 120, average_oee: "0.68" }] };
      }
      return {
        rows: [{
          machine: "Mesin A",
          report_count: 12,
          latest_date: "2026-12-20",
          latest_oee: "0.72"
        }]
      };
    }
  });

  const result = await service.listMachineStats({ page: "2", pageSize: "10" });

  assert.deepEqual(result.summary, {
    machineCount: 21,
    reportCount: 120,
    averageOee: 0.68
  });
  assert.deepEqual(result.machines[0], {
    name: "Mesin A",
    reportCount: 12,
    latestDate: "2026-12-20",
    latestOee: 0.72
  });
  assert.deepEqual(result.pagination, { page: 2, pageSize: 10, total: 21, totalPages: 3 });
  assert.deepEqual(calls[1].values, [10, 10]);
  assert.match(calls[1].sql, /ARRAY_AGG/);
});

test("aggregates filtered downtime and limits its report list to one page", async function () {
  const calls = [];
  const service = createReportAnalyticsService({
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.startsWith("SELECT COUNT(*)::int AS report_count")) {
        return {
          rows: [{
            report_count: 80,
            affected_reports: 51,
            total_minutes: "630",
            average_minutes: "12.35"
          }]
        };
      }
      if (sql.includes("AS reason")) {
        return { rows: [{ reason: "Menunggu material", minutes: 350 }] };
      }
      if (sql.includes("AS downtime_reason")) {
        return {
          rows: [{
            date: "2026-12-20",
            machine: "Mesin A",
            shift: "Shift 1",
            downtime_minutes: 15,
            downtime_reason: "Menunggu material"
          }]
        };
      }
      return { rows: [{ name: "Mesin A" }, { name: "Mesin B" }] };
    }
  });

  const result = await service.listDowntimeSummary({
    date: "2026-12-20",
    machine: "Mesin A",
    page: "2"
  });

  assert.deepEqual(result.summary, {
    reportCount: 80,
    affectedReports: 51,
    totalMinutes: 630,
    averageMinutes: 12.35
  });
  assert.equal(result.reasons[0].minutes, 350);
  assert.equal(result.reports[0].downtimeMinutes, 15);
  assert.deepEqual(result.pagination, { page: 2, pageSize: 50, total: 51, totalPages: 2 });
  assert.deepEqual(calls[0].values, ["2026-12-20", "Mesin A"]);
  assert.deepEqual(calls[2].values, ["2026-12-20", "Mesin A", 50, 50]);
});
