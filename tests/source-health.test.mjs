import test from "node:test";
import assert from "node:assert/strict";
import {
  degradedSourceState,
  detectCountAnomaly,
  healthySourceState,
  shouldAlertFailure,
  shouldAlertSource,
  shouldAlertSourceRecovery,
  summarizeSourceHealth
} from "../scripts/lib/source-health.mjs";
import { buildSourceHealthNotification } from "../scripts/notify-changes.mjs";

test("detects a material source count drop but allows small changes", () => {
  assert.match(detectCountAnomaly(100, 40), /100.*40/);
  assert.equal(detectCountAnomaly(100, 90), null);
  assert.equal(detectCountAnomaly(8, 1), null);
});

test("tracks source recovery and consecutive failures", () => {
  const firstFailure = degradedSourceState({ lastSuccessAt: "2026-07-13T00:00:00.000Z" }, {
    label: "中高协青少年",
    checkedAt: "2026-07-13T01:00:00.000Z",
    error: "502"
  });
  const secondFailure = degradedSourceState(firstFailure, {
    label: "中高协青少年",
    checkedAt: "2026-07-13T02:00:00.000Z",
    error: "502"
  });
  const recovered = healthySourceState(secondFailure, {
    label: "中高协青少年",
    checkedAt: "2026-07-13T03:00:00.000Z",
    itemCount: 120,
    durationMs: 500
  });

  assert.equal(secondFailure.consecutiveFailures, 2);
  assert.equal(recovered.recovered, true);
  assert.equal(recovered.consecutiveFailures, 0);
  assert.equal(summarizeSourceHealth({ source: secondFailure }).overallStatus, "degraded");
});

test("rate limits repeated source failure alerts", () => {
  assert.equal(shouldAlertFailure(1), true);
  assert.equal(shouldAlertFailure(2), false);
  assert.equal(shouldAlertFailure(3), true);
  assert.equal(shouldAlertFailure(12), true);
});

test("formats source degradation and recovery notifications", () => {
  const markdown = buildSourceHealthNotification({
    checkedAt: "2026-07-13T05:00:00.000Z",
    sources: {
      failed: { label: "中高协青少年", status: "degraded", consecutiveFailures: 1, error: "502" },
      recovered: { label: "大正高尔夫", status: "healthy", recovered: true, itemCount: 80 }
    }
  });
  assert.match(markdown, /【报警】1 个信息源更新异常/);
  assert.match(markdown, /中高协青少年.*502/);
  assert.match(markdown, /【恢复】1 个信息源已恢复/);
});

test("advisory announcement sources never spam alerts on transient failures", () => {
  // 单次/少量网络抖动不算告警
  assert.equal(shouldAlertSource("cgaAnnouncements", 1), false);
  assert.equal(shouldAlertSource("cgaAnnouncements", 5), false);
  assert.equal(shouldAlertSource("cgaAnnouncements", 11), false);
  // 长期连续失败才提醒一次
  assert.equal(shouldAlertSource("cgaAnnouncements", 12), true);
  assert.equal(shouldAlertSource("cgaAnnouncements", 13), false);
});

test("critical event sources keep the sensitive alert cadence", () => {
  assert.equal(shouldAlertSource("cgaJunior", 1), true);
  assert.equal(shouldAlertSource("cgaJunior", 2), false);
  assert.equal(shouldAlertSource("cgaJunior", 3), true);
  assert.equal(shouldAlertSource("dazheng", 12), true);
});

test("recovery alerts: advisory only after a long outage, critical always", () => {
  assert.equal(shouldAlertSourceRecovery("cgaAnnouncements", { recovered: true, recoveredFromFailures: 1 }), false);
  assert.equal(shouldAlertSourceRecovery("cgaAnnouncements", { recovered: true, recoveredFromFailures: 12 }), true);
  assert.equal(shouldAlertSourceRecovery("dazheng", { recovered: true, recoveredFromFailures: 1 }), true);
});

test("advisory source degradation does not mark overall health degraded", () => {
  const summary = summarizeSourceHealth({
    cgaJunior: { status: "healthy", consecutiveFailures: 0 },
    cgaAnnouncements: { status: "degraded", consecutiveFailures: 1, error: "fetch failed" }
  });
  assert.equal(summary.overallStatus, "healthy");
  assert.equal(summary.degradedCount, 0);
  assert.equal(summary.advisoryDegradedCount, 1);
});

test("advisory-only degradation produces no health notification", () => {
  const markdown = buildSourceHealthNotification({
    checkedAt: "2026-12-11T09:00:00.000Z",
    sources: {
      cgaAnnouncements: { label: "中高协官方公告", status: "degraded", consecutiveFailures: 1, error: "fetch failed" },
      cgaJunior: { label: "中高协青少年", status: "healthy", consecutiveFailures: 0, itemCount: 559 }
    }
  });
  assert.equal(markdown, "");
});
