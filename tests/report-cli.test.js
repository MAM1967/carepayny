// scripts/weekly-report.mjs from the command line: bad input stops the script before any
// network call; good input runs end to end against a fetch stub (tests/fixtures/mock-fetch.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseCli, UNAVAILABLE } from "../src/lib/report.js";

const SCRIPT = fileURLToPath(new URL("../scripts/weekly-report.mjs", import.meta.url));
const MOCK = new URL("./fixtures/mock-fetch.mjs", import.meta.url).href;
const ENV = { ...process.env, CF_API_TOKEN: "test-token", CF_ACCOUNT_ID: "test-account", MOCK_LOG: "1" };

function run(args) {
  const r = spawnSync(process.execPath, ["--import", MOCK, SCRIPT, ...args], { env: ENV, encoding: "utf8" });
  return { code: r.status, out: r.stdout, err: r.stderr, calledNetwork: r.stderr.includes("MOCK ") };
}

// --- Subscriber and Search Console counts

test("CLI: --resend-active 0 reports 0, and leaving it out reports unavailable", () => {
  const zero = run(["--from", "2026-12-07", "--to", "2026-12-13", "--resend-active", "0"]);
  assert.equal(zero.code, 0, zero.err);
  assert.match(zero.out, /Active Resend subscribers: 0\n/);
  const left = run(["--from", "2026-12-07", "--to", "2026-12-13"]);
  assert.equal(left.code, 0, left.err);
  assert.match(left.out, /Active Resend subscribers: unavailable/);
  assert.match(left.out, /Search Console clicks: unavailable; impressions: unavailable/);
});

test("CLI: a blank, missing or bad count is an error, never 0 or 1", () => {
  const cases = [
    ["--resend-active", ""],                 // blank: used to report 0
    ["--resend-active"],                     // no value: used to report 1
    ["--resend-active", "--json"],           // no value before the next flag
    ["--resend-active", "-3"],
    ["--resend-active", "2.5"],
    ["--resend-active", "12abc"],
    ["--search-console-clicks", "lots"]
  ];
  for (const extra of cases) {
    const r = run(["--from", "2026-12-07", "--to", "2026-12-13", ...extra]);
    assert.equal(r.code, 2, `${JSON.stringify(extra)} should fail`);
    assert.match(r.err, /Error: /);
    assert.equal(r.out, "", `${JSON.stringify(extra)} printed a report`);
    assert.ok(!r.calledNetwork, `${JSON.stringify(extra)} called Cloudflare`);
  }
});

// --- Dates

test("CLI: --from and --to go together", () => {
  for (const args of [["--from", "2026-12-07"], ["--to", "2026-12-13"]]) {
    const r = run(args);
    assert.equal(r.code, 2, `${args} should fail`);
    assert.match(r.err, /Give both --from and --to, or neither/);
    assert.ok(!r.calledNetwork);
  }
});

test("CLI: invalid and reversed date ranges are rejected", () => {
  const cases = [
    [["--from", "2026-12-13", "--to", "2026-12-07"], /is after --to/],
    [["--from", "2026-02-30", "--to", "2026-03-02"], /real date/],
    [["--from", "12/07/2026", "--to", "2026-12-13"], /real date/],
    [["--from", "2026-12-07", "--to", ""], /real date|needs a value/],
    [["--from", "2026-12-07", "--to", "--json"], /needs a value/]
  ];
  for (const [args, msg] of cases) {
    const r = run(args);
    assert.equal(r.code, 2, `${args} should fail`);
    assert.match(r.err, msg);
    assert.ok(!r.calledNetwork);
  }
});

test("CLI: a good range reports exactly that range and queries that window", () => {
  const r = run(["--from", "2026-12-07", "--to", "2026-12-13", "--resend-active", "12"]);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /weekly report: 2026-12-07 to 2026-12-13/);
  assert.match(r.err, /timestamp >= toDateTime\('2026-12-07 05:00:00'\) AND timestamp < toDateTime\('2026-12-14 05:00:00'\)/);
  assert.match(r.out, /Calculator results \(after a person changed an answer\): 2/);
  assert.match(r.out, /Visits on carepayny.com: 9/);
  assert.match(r.out, /Active Resend subscribers: 12/);
  // A one-day range is fine.
  assert.equal(run(["--from", "2026-12-14", "--to", "2026-12-14"]).code, 0);
});

test("CLI: unknown, repeated and stray arguments are errors", () => {
  for (const args of [["--form", "2026-12-07"], ["--json", "--json"], ["2026-12-07"], ["--dataset", "other_table"]]) {
    const r = run(args);
    assert.equal(r.code, 2, `${args} should fail`);
    assert.ok(!r.calledNetwork);
  }
});

// --- parseCli directly

test("parseCli: no dates means the last full Monday-Sunday week; counts are whole numbers", () => {
  const p = parseCli(["--resend-active", "0"], new Date("2026-12-14T15:00:00Z"));
  assert.deepEqual(p.week, { from: "2026-12-07", to: "2026-12-13" });
  assert.deepEqual(p.manual, { resendActive: 0 });
  assert.equal(p.dataset, "carepayny_events");
  assert.deepEqual(parseCli([], new Date("2026-12-14T15:00:00Z")).manual, {});
  assert.notEqual(UNAVAILABLE, 0);
});
