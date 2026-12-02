import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workflowUrl = new URL("../.github/workflows/deploy.yml", import.meta.url);
const schedulerUrl = new URL("../cloudflare-scheduler/wrangler.jsonc", import.meta.url);

test("scheduled updates avoid GitHub Actions top-of-hour congestion", async () => {
  const workflow = await readFile(workflowUrl, "utf8");

  // 定时触发已迁移到 Cloudflare Worker（golf-event-board-scheduler），
  // deploy.yml 不再依赖 GitHub 原生 schedule（会降频/漂移/停摆）。
  assert.doesNotMatch(workflow, /^\s*schedule:/m);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /timeout-minutes: 12/);
  assert.match(workflow, /node-version: 22/);
  assert.match(workflow, /fetch-depth: 0/);

  // Worker 的 cron 用第 7 分钟（避开整点拥堵），每小时触发一次。
  const scheduler = await readFile(schedulerUrl, "utf8");
  assert.match(scheduler, /"7 \* \* \* \*"/);
  assert.match(scheduler, /"golf-event-board-scheduler"/);
});

test("push updates notify for event data already included in the commit", async () => {
  const workflow = await readFile(workflowUrl, "utf8");

  assert.match(workflow, /EVENT_BEFORE: \$\{\{ github\.event\.before \}\}/);
  assert.match(workflow, /git diff --quiet "\$EVENT_BEFORE" HEAD -- data\/events\.json/);
  assert.match(workflow, /outputs\.notify_changed == 'true'/);
  assert.match(workflow, /steps\.persist_changes\.outputs\.changed == 'true'/);
  assert.match(workflow, /NOTIFY_BASE_INPUT: \$\{\{ inputs\.notify_base_ref \}\}/);
  assert.match(workflow, /Notify-Replay-From:/);
  assert.match(workflow, /notify_base="\$commit_replay_base"/);
});

test("source health is notified, persisted, and enforced", async () => {
  const workflow = await readFile(new URL("../.github/workflows/deploy.yml", import.meta.url), "utf8");
  assert.match(workflow, /npm run notify -- --source-health/);
  assert.match(workflow, /git add data\/events\.json data\/source-health\.json data\/notification-state\.json/);
  assert.match(workflow, /name: Enforce source health\n\s+run: npm run health:check/);
});

test("failed DingTalk targets are persisted and retried before the next update", async () => {
  const workflow = await readFile(workflowUrl, "utf8");
  assert.match(workflow, /npm run notify -- --retry-pending/);
  assert.match(workflow, /data\/notification-state\.json/);
  assert.match(workflow, /name: Enforce DingTalk delivery\n\s+run: npm run notify:check/);
});
