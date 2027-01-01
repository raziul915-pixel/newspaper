/**
 * রবিরেখা (Robirekha) — Tier-3 Exact-Time Cloudflare Worker Cron Trigger
 * Fires at the exact second of 6:00 AM, 2:00 PM, and 10:00 PM BST (00:00, 08:00, 16:00 UTC)
 * and dispatches the GitHub Actions 8-hour updater with zero GitHub cron queue jitter!
 *
 * Required Worker Secret:
 *   GH_DISPATCH_TOKEN — Fine-grained GitHub PAT with Actions: Read & Write on raziul915-pixel/newspaper
 */

export default {
  async scheduled(event, env, ctx) {
    const repo = env.GITHUB_REPO || "raziul915-pixel/newspaper";
    const workflow = env.WORKFLOW_FILE || "daily-edition.yml";
    if (!env.GH_DISPATCH_TOKEN) {
      console.error("Missing GH_DISPATCH_TOKEN secret");
      return;
    }

    const res = await fetch(
      `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`,
      {
        method: "POST",
        headers: {
          "Accept": "application/vnd.github+json",
          "Authorization": `Bearer ${env.GH_DISPATCH_TOKEN}`,
          "User-Agent": "RobirekhaCronWorker/1.0",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ref: "main" }),
      }
    );

    if (!res.ok) {
      const body = await res.text();
      console.error(`Dispatch failed (${res.status}): ${body}`);
      throw new Error(`GitHub dispatch failed: ${res.status}`);
    }
    console.log(`Dispatched ${repo}/${workflow} cleanly at ${new Date().toISOString()}`);
  },

  async fetch() {
    return new Response("Robirekha Exact-Time 8h Cron Worker is active.", {
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  },
};
