function calculateMetrics(report) {
  const operatingMinutes = report.plannedMinutes - report.downtimeMinutes;
  const availability = operatingMinutes / report.plannedMinutes;
  const performance = operatingMinutes > 0
    ? (report.cycleSeconds * report.totalCount) / (operatingMinutes * 60)
    : 0;
  const quality = report.totalCount > 0 ? report.goodCount / report.totalCount : 0;

  return {
    availability: availability,
    performance: performance,
    quality: quality,
    oee: availability * performance * quality
  };
}

module.exports = calculateMetrics;
