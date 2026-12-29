function summarizeDowntime(rows) {
  const intervals = rows.map(function (row) {
    return {
      start: new Date(row.started_at).getTime(),
      end: new Date(row.ended_at).getTime(),
      reason: row.reason
    };
  }).sort(function (left, right) { return left.start - right.start; });
  let coveredMilliseconds = 0;
  let currentStart = null;
  let currentEnd = null;
  intervals.forEach(function (interval) {
    if (currentStart === null) {
      currentStart = interval.start;
      currentEnd = interval.end;
    } else if (interval.start <= currentEnd) {
      currentEnd = Math.max(currentEnd, interval.end);
    } else {
      coveredMilliseconds += currentEnd - currentStart;
      currentStart = interval.start;
      currentEnd = interval.end;
    }
  });
  if (currentStart !== null) coveredMilliseconds += currentEnd - currentStart;

  const reasons = Array.from(new Set(intervals.map(function (interval) {
    return interval.reason.trim();
  })));
  let downtimeReason = reasons.join("; ");
  if (downtimeReason.length > 100) downtimeReason = "Lihat catatan Downtime";

  return {
    minutes: Math.ceil(coveredMilliseconds / 60000),
    reason: downtimeReason
  };
}

module.exports = summarizeDowntime;
