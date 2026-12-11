export function detectCountAnomaly(previousCount, currentCount, options = {}) {
  const minimumPrevious = options.minimumPrevious ?? 10;
  const minimumDrop = options.minimumDrop ?? 5;
  const minimumRatio = options.minimumRatio ?? 0.65;
  if (!Number.isFinite(previousCount) || previousCount < minimumPrevious) return null;
  const drop = previousCount - currentCount;
  if (drop < minimumDrop || currentCount >= previousCount * minimumRatio) return null;
  return `抓取数量从 ${previousCount} 降至 ${currentCount}，低于安全阈值`;
}

// 公告类源属于「附属信息」：它们只补充竞赛规程/补充通知，不承载赛事报名数据本身。
// 源站（尤其 cgagolf.org.cn）从 GitHub runner 访问时有网络抖动，单次 fetch 失败是常态。
// 因此：这些源不参与「整个 run 失败」判定，也不在首次失败时告警；只有长期（≥ 12 小时）
// 连续失败才提醒一次，避免网络抖动把健康提醒刷屏。
export const ADVISORY_SOURCE_KEYS = new Set([
  "dazhengAnnouncements",
  "cgaAnnouncements",
  "rungolfAnnouncements"
]);

export const ADVISORY_ALERT_THRESHOLD = 12;

export function isAdvisorySource(key) {
  return ADVISORY_SOURCE_KEYS.has(key);
}

export function healthySourceState(previous = {}, details = {}) {
  const wasDegraded = previous.status === "degraded";
  return {
    label: details.label || previous.label || "信息源",
    status: "healthy",
    checkedAt: details.checkedAt,
    lastSuccessAt: details.checkedAt,
    consecutiveFailures: 0,
    itemCount: details.itemCount,
    previousItemCount: Number.isFinite(previous.itemCount) ? previous.itemCount : null,
    durationMs: details.durationMs,
    recovered: wasDegraded,
    // 记录「恢复前连续失败了多少次」，供恢复提醒判断是否需要告知
    recoveredFromFailures: wasDegraded ? Number(previous.consecutiveFailures || 0) : 0,
    error: ""
  };
}

export function degradedSourceState(previous = {}, details = {}) {
  return {
    label: details.label || previous.label || "信息源",
    status: "degraded",
    checkedAt: details.checkedAt,
    lastSuccessAt: previous.lastSuccessAt || "",
    consecutiveFailures: Number(previous.consecutiveFailures || 0) + 1,
    itemCount: Number.isFinite(details.itemCount)
      ? details.itemCount
      : Number.isFinite(previous.itemCount) ? previous.itemCount : details.fallbackCount || 0,
    previousItemCount: Number.isFinite(previous.itemCount) ? previous.itemCount : null,
    durationMs: details.durationMs,
    recovered: false,
    recoveredFromFailures: 0,
    error: details.error || "未知错误"
  };
}

export function shouldAlertFailure(consecutiveFailures) {
  return consecutiveFailures === 1 || consecutiveFailures === 3 || consecutiveFailures === 6 || consecutiveFailures % 12 === 0;
}

// 按源类型决定是否告警：关键源沿用 1/3/6/12 的频率；公告类附属源只在长期失败时提醒。
export function shouldAlertSource(key, consecutiveFailures) {
  if (isAdvisorySource(key)) {
    return consecutiveFailures >= ADVISORY_ALERT_THRESHOLD
      && consecutiveFailures % ADVISORY_ALERT_THRESHOLD === 0;
  }
  return shouldAlertFailure(consecutiveFailures);
}

// 恢复提醒：关键源恢复即告知；公告类附属源只在「曾达到告警阈值」的恢复时告知。
export function shouldAlertSourceRecovery(key, source = {}) {
  if (!source.recovered) return false;
  if (isAdvisorySource(key)) {
    return Number(source.recoveredFromFailures || 0) >= ADVISORY_ALERT_THRESHOLD;
  }
  return true;
}

export function summarizeSourceHealth(sources = {}) {
  const entries = Object.entries(sources);
  // overallStatus 只由关键源决定，避免公告源网络抖动把状态标成 degraded
  const criticalDegraded = entries.filter(([key, source]) => (
    !isAdvisorySource(key) && source.status === "degraded"
  ));
  const degradedEntries = entries.filter(([, source]) => source.status === "degraded");
  return {
    overallStatus: criticalDegraded.length ? "degraded" : "healthy",
    degradedCount: criticalDegraded.length,
    advisoryDegradedCount: degradedEntries.length - criticalDegraded.length,
    recoveredCount: entries.filter(([, source]) => source.recovered).length
  };
}
