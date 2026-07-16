// test/heartbeat.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { heartbeat } from "../heartbeat/heartbeat.mjs";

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
