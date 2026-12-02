// 高尔夫赛事日历调度器：Cloudflare Worker cron 精确触发 GitHub workflow_dispatch
// 照搬合同助手 contract-reminder-scheduler / 每日汇率 daily-rates-scheduler 的成熟模式，
// 彻底摆脱 GitHub schedule 的降频/漂移/停摆问题。
const GITHUB_API_VERSION = "2026-03-10";

function requiredEnvironment(environment, name) {
  const value = environment[name]?.trim();
  if (!value) throw new Error(`Missing Worker secret or variable: ${name}`);
  return value;
}

function githubHeaders(token) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    "User-Agent": "golf-event-board-cloudflare-scheduler",
    "X-GitHub-Api-Version": GITHUB_API_VERSION,
  };
}

// 高尔夫数据抓取是幂等的（workflow 内有 concurrency + 通知去重），
// 无需「当天已发布」类守卫，直接派发即可。
export async function runScheduledDispatch(
  environment,
  fetchImpl = fetch,
  now = new Date(),
) {
  const token = requiredEnvironment(environment, "GITHUB_TOKEN");
  const owner = requiredEnvironment(environment, "GITHUB_OWNER");
  const repository = requiredEnvironment(environment, "GITHUB_REPO");
  const workflow = requiredEnvironment(environment, "GITHUB_WORKFLOW");
  const reference = requiredEnvironment(environment, "GITHUB_REF");

  const workflowUrl =
    `https://api.github.com/repos/${encodeURIComponent(owner)}/` +
    `${encodeURIComponent(repository)}/actions/workflows/` +
    `${encodeURIComponent(workflow)}`;
  const headers = githubHeaders(token);

  const dispatchResponse = await fetchImpl(`${workflowUrl}/dispatches`, {
    method: "POST",
    headers,
    body: JSON.stringify({ ref: reference }),
  });
  if (!dispatchResponse.ok) {
    throw new Error(
      `GitHub workflow dispatch failed (HTTP ${dispatchResponse.status})`,
    );
  }

  return {
    dispatched: true,
    at: now.toISOString(),
    status: dispatchResponse.status,
  };
}

const worker = {
  async scheduled(_controller, environment, context) {
    context.waitUntil(
      runScheduledDispatch(environment).then((result) => {
        console.log(JSON.stringify(result));
      }),
    );
  },
};

export default worker;
