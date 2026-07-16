// heartbeat/heartbeat.mjs
// Append one job_runs heartbeat row to a Cloudflare D1 database.
// Contract: a heartbeat failure must NEVER fail the calling job - the CLI always exits 0.
// Token resolution: CF_API_TOKEN env, else config.cfApiToken, else Infisical (secret name configurable).
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

// Config lives next to this file. Copy config.example.json to config.json and fill it in.
function loadConfig() {
  return JSON.parse(readFileSync(join(HERE, "config.json"), "utf8").replace(/^\uFEFF/, ""));
}

function getToken(cfg) {
  if (process.env.CF_API_TOKEN) return process.env.CF_API_TOKEN;
  if (cfg.cfApiToken) return cfg.cfApiToken;
  const t = execSync(`infisical secrets get ${cfg.infisicalSecretName || "CF_D1_TOKEN"} --plain`,
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 30000 }).trim();
  if (t) return t.split(/\r?\n/).pop().trim();
  throw new Error("no Cloudflare API token available");
}

export async function heartbeat(job, status, { summary = "", started = null, meta = null, cfg = null, fetchImpl = fetch } = {}) {
  if (!job || !["ok", "error", "partial"].includes(status)) {
    throw new Error("usage: heartbeat <job> <ok|error|partial> [--summary ...] [--started ISO]");
  }
  const c = cfg || loadConfig();
  const finished = new Date().toISOString();
  const url = `https://api.cloudflare.com/client/v4/accounts/${c.cfAccountId}/d1/database/${c.d1DatabaseId}/query`;
  const res = await fetchImpl(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${getToken(c)}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      sql: "INSERT INTO job_runs (job, started_at, finished_at, status, summary, meta) VALUES (?, ?, ?, ?, ?, ?)",
      params: [job, started || finished, finished, status, summary, meta ? JSON.stringify(meta) : null],
    }),
  });
  const body = await res.json();
  if (!body.success) throw new Error("D1 insert failed: " + JSON.stringify(body.errors));
  return { job, status, finished };
}

// CLI entry. Detection by basename keeps this robust under Windows paths.
if (process.argv[1] && basename(process.argv[1]) === "heartbeat.mjs") {
  const [, , job, status, ...rest] = process.argv;
  let summary = "", started = null;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--summary") summary = rest[++i] || "";
    else if (rest[i] === "--started") started = rest[++i] || null;
  }
  heartbeat(job, status, { summary, started })
    .then((r) => console.log(`heartbeat ok: ${r.job} ${r.status}`))
    .catch((e) => console.error(`heartbeat skipped: ${e.message || e}`))
    .finally(() => process.exit(0));
}
