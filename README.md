# Command Center

A single-file, mock-first daily dashboard that runs as a Claude artifact over your own claude.ai connectors.

## 1. What this is

This is a private, live dashboard over YOUR claude.ai connectors, hosted for free as a Claude artifact. It reads your calendar, tasks, inbox, metrics, and automation health through the MCP connectors you have already added in claude.ai, and renders them as a one-page cockpit you open each morning.

(screenshot: add your own mock-mode capture here)

Artifacts with MCP can never be shared publicly - this is a personal cockpit, and your credentials never leave your account. When an artifact declares MCP connectors, claude.ai locks it to your session: there is no public share link, no exported copy that carries your tokens, and no server in the middle. The page calls `window.claude.mcp` in your own browser, against your own connected accounts.

## 2. Quick demo

You do not need any connectors to see the whole thing. Everything renders from `fixtures.json` in mock mode.

```bash
python -m http.server 8787
```

Then open:

- `http://localhost:8787/command-center.html?mock=1` - the full dashboard with fake data.
- `http://localhost:8787/command-center.html?mock=1&fail=unreadThreads:needs_reauth` - an error-state tour. The `fail` parameter takes a comma-separated list of `callKey:errorCode` pairs and forces those panels into the matching error branch, so you can see exactly how a reconnect prompt or a stale-data banner looks before it ever happens against a live connector.

Mock mode is the contract: if a panel looks wrong in `?mock=1`, it is a bug in the page, not in your connectors.

## 3. Requirements

- A claude.ai paid plan (artifacts with MCP connectors are a paid feature).
- Claude Code CLI >= v2.1.209 (used to publish and to confirm connector display names with `claude mcp list`).
- The connectors you actually want on the page. The template ships panels for Google Calendar, Todoist, Gmail, Cloudflare, Supabase, and Apollo.io - all of them optional except the ones your panels use. Delete the panels you do not want (see Configure) and you only need those connectors.

## 4. Configure

Everything you edit lives in `command-center.html`. There are three things to touch.

**The USER CONFIG block.** At the top of the `<script>` it is fenced off between comment bars:

```js
const CFG = {
  tz: "America/Chicago",                       // your IANA timezone
  d1DatabaseId: "YOUR-D1-DATABASE-UUID",       // Cloudflare D1 db holding job_runs (health panel; optional)
  supabaseProjectRef: "YOUR-PROJECT-REF",      // Supabase project for the metrics panel (optional)
  metricsSql: "SELECT (SELECT count(*) FROM your_table)::int AS example_count;",
};
```

Any value left as its `YOUR-` placeholder disables its panel with a "configure ... to enable this panel" note instead of erroring. Fill in only what you use.

**The JOBS table.** Right above the Automation health panel, `JOBS` lists your scheduled automations and when each is expected to run. `kind:"daily"` needs `at:"HH:MM"`; `kind:"hourly"` needs `windowStart`/`windowEnd`. `graceMin` is how late a run can be before the tile turns red. These entries drive the green/amber/red health tiles and must match the `job` names your heartbeats write (see Heartbeats).

**Deleting a panel.** To remove a panel completely, do all three of these:

1. Remove its `panelX()` call from the `boot(() => { ... })` line at the bottom.
2. Delete its `<section class="panel" id="p-...">` from the markup near the top.
3. Delete its entries from the `CALLS` map (the `server`/`tool`/`input` definitions it uses).

Leaving a stale `CALLS` entry is harmless, but leaving a `panelX()` call whose `<section>` you deleted will throw. Remove all three together.

## 5. The gotchas (read before touching CALLS)

Each of these cost a debug cycle against live connectors. Do not rediscover them.

1. **Connector display names come from `claude mcp list` and are not guessable.** `CALLS.<key>.server` must be the exact display name, for example `"Apollo.io"` and `"Cloudflare Developer Platform"`. Guess it and the panel shows `server_not_connected` forever. Run `claude mcp list` and copy the strings.
2. **Supabase `execute_sql` returns rows inside an untrusted-data TEXT envelope whose prose names the tag before the data block.** The payload arrives as a raw string, not JSON, and the envelope's own warning text names the `<untrusted-data-ID>` tag before the real data block appears - so the first tag you find is not the data. `parseSqlRows` collects every candidate and falls back to a bracket slice; do not "simplify" it to grab the first tag.
3. **Cloudflare `d1_database_query` returns the raw REST envelope as a top-level array.** It is `[ { results: [...rows], success, meta } ]`, not an unwrapped array of rows. `parseD1Rows` unwraps the wrapped forms before treating a bare array as the rows, or `[ { results } ]` gets mistaken for the rows themselves.
4. **Todoist `find-tasks-by-date` silently defaults to `limit:10` with `hasMore`.** Without an explicit `limit`, the panel caps at 10 tasks and the strip under-reports the real count with no error. The template passes `limit:50` and surfaces `hasMore` rather than swallowing it.
5. **A watch can miss its first delivery.** A `watchTool` subscription occasionally delivers nothing on load while sibling watches on the same connector are fine, and an empty body reads as broken. The loading watchdog exists for exactly this: it shows an honest "still waiting" note and the watch's own refresh recovers.

## 6. Publish

Publish from Claude Code, not the browser. The workflow:

1. **Confirm display names first.** Run `claude mcp list` and reconcile every `CALLS.<key>.server` against it before you publish. This is the single most common reason a freshly published dashboard shows `server_not_connected`.
2. **Declare the connectors in the Artifact manifest.** An artifact that uses MCP declares which connectors it may call. Paste-ready six-connector example:

```json
{
  "mcpServers": {
    "Google Calendar": {},
    "Todoist": {},
    "Gmail": {},
    "Cloudflare Developer Platform": {},
    "Supabase": {},
    "Apollo.io": {}
  }
}
```

   Keep only the connectors your surviving panels use; the keys must match the `claude mcp list` display names exactly, the same strings as `CALLS.<key>.server`.
3. **Observe one real call per tool.** Before trusting a panel, let it make exactly one real call against the live connector and read the actual payload shape. Connector envelopes drift from their docs (see the gotchas); one observed call per tool is worth more than any schema.
4. **Redeploys keep the URL.** Re-publishing the same artifact updates it in place - the URL is stable, so you can iterate without re-bookmarking.

## 7. Heartbeats (optional)

The Automation health panel is driven by a `job_runs` table your automations write to. To enable it:

1. Apply the schema into a Cloudflare D1 database:

```bash
wrangler d1 execute <DB_NAME> --remote --file heartbeat/schema.sql
```

2. Copy `heartbeat/config.example.json` to `heartbeat/config.json` and fill in `cfAccountId` and `d1DatabaseId`. Put the same `d1DatabaseId` into `CFG.d1DatabaseId` in `command-center.html`.

   The Cloudflare API token is resolved from `CF_API_TOKEN`, else `cfApiToken` in the config, else the Infisical CLI. The Infisical lookup always passes explicit flags, because a bare `infisical secrets get` resolves the CLI defaults (`env=dev`, `path=/`) and silently finds nothing when the secret lives anywhere else:

   - `infisicalSecretName` - the secret name (default `CF_D1_TOKEN`)
   - `infisicalProjectId` - the project id; falls back to the `INFISICAL_PROJECT_ID` environment variable, and the flag is omitted when neither is set (a workspace linked with `infisical init` still resolves)
   - `infisicalEnv` - the environment slug (default `prod`)
   - `infisicalPath` - the folder path (default `/`)

   The lookup runs through a shell on purpose: on Windows the Infisical CLI is an npm `.cmd` shim that only a shell can execute.
3. At the end of each automation, record a run:

```bash
node heartbeat/heartbeat.mjs <job> <ok|error|partial> --summary "5 processed, 0 errors"
```

Set each automation's expected cadence in the `JOBS` table so the panel knows when a run is late.

**The early-exit trap.** Call the heartbeat on EVERY exit path, including "nothing to do" runs. The most common false red is an automation that returns early ("no new items") without recording a run - the panel then reports it as missing and turns red. A "nothing to do" run is still a healthy run; heartbeat it as `ok`. The heartbeat is written so a failure to record can never fail the calling job: the CLI always exits 0.

## 8. Design notes

**Error doctrine.** Failures are contained per panel - one dead connector never blanks the page. Copy branches on the error code (a `needs_reauth` says "reconnect", a transient `server_unavailable` says "showing last good data"). On an authorization denial the panel retracts its stale data rather than showing something you no longer have access to. Staleness is driven by each delivery's `storedAt` stamp, never re-stamped on render, so "updated 4m ago" is honest. Writes (complete a task, archive a thread, create a draft) are never auto-retried - a failed write is not proof it did not happen, so the page surfaces the error and lets you decide.

**Why single-file.** The whole dashboard is one HTML file with no build step. It is the unit an artifact actually is, it is trivial to publish and diff, and there is nothing to install or keep in sync.

**Why mock-first.** `fixtures.json` documents every connector's real payload shape and lets the entire UI - including every error state - render with zero connectors via `?mock=1`. You develop and review against fixtures, then observe one real call per tool to confirm. Mock mode is the contract the live page must match.

**Tests.** `test/` covers the parser gotchas (`parseD1Rows`, `parseSqlRows`) and the heartbeat CLI. Run them with `npm test` (or `node --test` directly) from the repo root.
