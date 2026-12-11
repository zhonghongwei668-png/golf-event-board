import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isAdvisorySource } from "./lib/source-health.mjs";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const health = JSON.parse(await readFile(path.join(rootDir, "data", "source-health.json"), "utf8"));

const entries = Object.entries(health.sources || {});
// 关键源（赛事数据）：CLPGA / 中高协业余 / 中高协青少年 / 大正 等
const criticalFailed = entries
  .filter(([key, source]) => !isAdvisorySource(key) && source.status === "degraded")
  .map(([, source]) => `${source.label}: ${source.error}`);
// 公告类附属源：网络抖动常见，不阻断流水线，只作提示（告警由 notify 侧按长阈值处理）
const advisoryFailed = entries
  .filter(([key, source]) => isAdvisorySource(key) && source.status === "degraded")
  .map(([key, source]) => `${key}(${source.label}): ${source.error}`);

for (const line of advisoryFailed) {
  console.warn(`公告源暂不可用（不阻断）: ${line}`);
}

if (criticalFailed.length) {
  console.error(`信息源健康检查失败:\n- ${criticalFailed.join("\n- ")}`);
  process.exitCode = 1;
} else {
  console.log(`Validated ${entries.length} source health checks (critical ok${advisoryFailed.length ? `; ${advisoryFailed.length} advisory degraded` : ""})`);
}
