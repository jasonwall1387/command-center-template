-- Command Center heartbeats - Cloudflare D1 schema.
-- Apply once against the D1 database whose id you put in heartbeat/config.json
-- (and in CFG.d1DatabaseId in command-center.html for the Automation health panel):
--   wrangler d1 execute <DB_NAME> --remote --file heartbeat/schema.sql
-- The Automation health panel reads job_runs; heartbeat.mjs writes to it.

CREATE TABLE IF NOT EXISTS job_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok','error','partial')),
  summary TEXT,
  meta TEXT
);
CREATE INDEX IF NOT EXISTS idx_job_runs_job_finished ON job_runs (job, finished_at DESC);
