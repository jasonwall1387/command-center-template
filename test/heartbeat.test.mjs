// test/heartbeat.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { heartbeat, getToken } from "../heartbeat/heartbeat.mjs";

// getToken() prefers the ambient CF_API_TOKEN over the cfg passed in (12-factor: env wins at
// runtime). Tests must not inherit that - on a machine where the var is set, a REAL token would
// flow into assertions (and their failure output). Scrub it for the whole test process.
// Same for INFISICAL_PROJECT_ID: the default-flags assertions below must not pick up a real
// project id from the machine running the suite.
delete process.env.CF_API_TOKEN;
delete process.env.INFISICAL_PROJECT_ID;

const cfg = { cfAccountId: "acct", d1DatabaseId: "db", cfApiToken: "tok" };
const okFetch = (capture) => async (url, opts) => {
  capture.url = url;
  capture.auth = opts.headers.Authorization;
  capture.body = JSON.parse(opts.body);
  return { json: async () => ({ success: true, result: [{}] }) };
};

test("inserts a job_runs row via the D1 REST API", async () => {
  const cap = {};
  const r = await heartbeat("example-job", "ok", { summary: "5 processed", cfg, fetchImpl: okFetch(cap) });
  assert.equal(cap.url, "https://api.cloudflare.com/client/v4/accounts/acct/d1/database/db/query");
  assert.equal(cap.auth, "Bearer tok");
  assert.match(cap.body.sql, /INSERT INTO job_runs/);
  assert.equal(cap.body.params[0], "example-job");
  assert.equal(cap.body.params[3], "ok");
  assert.equal(cap.body.params[4], "5 processed");
  assert.equal(r.status, "ok");
});

test("started defaults to finish time and passes through when given", async () => {
  const cap = {};
  await heartbeat("x", "ok", { cfg, fetchImpl: okFetch(cap), started: "2026-07-15T05:00:00Z" });
  assert.equal(cap.body.params[1], "2026-07-15T05:00:00Z");
  const cap2 = {};
  await heartbeat("x", "ok", { cfg, fetchImpl: okFetch(cap2) });
  assert.equal(cap2.body.params[1], cap2.body.params[2]); // started === finished
});

test("rejects on D1 failure so the CLI can log and swallow", async () => {
  const fetchImpl = async () => ({ json: async () => ({ success: false, errors: [{ message: "no such table" }] }) });
  await assert.rejects(() => heartbeat("x", "ok", { cfg, fetchImpl }), /D1 insert failed/);
});

test("rejects invalid status and missing job", async () => {
  await assert.rejects(() => heartbeat("x", "meh", { cfg }), /usage/);
  await assert.rejects(() => heartbeat("", "ok", { cfg }), /usage/);
});

// getToken: the Infisical fallback must pass explicit flags. A bare `infisical secrets get`
// resolves the CLI defaults (env=dev, path=/) and silently finds nothing when the secret
// lives in any other environment or folder.
const execCapture = (output) => {
  const cap = { calls: [] };
  cap.impl = (cmd) => { cap.calls.push(cmd); return output; };
  return cap;
};

test("getToken prefers CF_API_TOKEN env, then config, and only then Infisical", () => {
  const cap = execCapture("tok-mock-infisical\n");
  process.env.CF_API_TOKEN = "tok-mock-env";
  try {
    assert.equal(getToken({ cfApiToken: "tok-mock-config" }, cap.impl), "tok-mock-env");
  } finally {
    delete process.env.CF_API_TOKEN;
  }
  assert.equal(getToken({ cfApiToken: "tok-mock-config" }, cap.impl), "tok-mock-config");
  assert.equal(cap.calls.length, 0); // Infisical untouched by the first two sources
  assert.equal(getToken({}, cap.impl), "tok-mock-infisical");
  assert.equal(cap.calls.length, 1);
});

test("Infisical command carries the configured project, env, and path flags", () => {
  const cap = execCapture("tok-mock\n");
  getToken({
    infisicalSecretName: "MY_CF_TOKEN",
    infisicalProjectId: "proj-mock-1234",
    infisicalEnv: "staging",
    infisicalPath: "/automation",
  }, cap.impl);
  assert.equal(cap.calls[0],
    "infisical secrets get MY_CF_TOKEN --projectId proj-mock-1234 --env=staging --path=/automation --plain --silent");
});

test("Infisical defaults: CF_D1_TOKEN, env=prod, path=/, projectId flag omitted when unset", () => {
  const cap = execCapture("tok-mock\n");
  getToken({}, cap.impl);
  assert.equal(cap.calls[0], "infisical secrets get CF_D1_TOKEN --env=prod --path=/ --plain --silent");
});

test("INFISICAL_PROJECT_ID env fills the projectId flag when the config key is absent", () => {
  const cap = execCapture("tok-mock\n");
  process.env.INFISICAL_PROJECT_ID = "proj-mock-from-env";
  try { getToken({}, cap.impl); } finally { delete process.env.INFISICAL_PROJECT_ID; }
  assert.equal(cap.calls[0],
    "infisical secrets get CF_D1_TOKEN --projectId proj-mock-from-env --env=prod --path=/ --plain --silent");
});

test("getToken keeps only the last line of Infisical output", () => {
  const cap = execCapture("A new CLI version is available\ntok-mock-last\n");
  assert.equal(getToken({}, cap.impl), "tok-mock-last");
});

test("getToken throws its own message when Infisical fails or returns nothing", () => {
  assert.throws(() => getToken({}, () => ""), /no Cloudflare API token/);
  const boom = () => { throw new Error("spawn infisical ENOENT"); };
  assert.throws(() => getToken({}, boom), /no Cloudflare API token/);
});
