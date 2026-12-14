// The weekly report: zero only when a count is known, one event source for taps and views,
// test hosts and the known scraper window left out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReport, toMarkdown, eventsSql, windowUtc, lastFullWeek, nyMidnightUtc, sumVisits, DIRECTORY_PAGE, PAY_GUIDE_PAGE, UNAVAILABLE } from "../src/lib/report.js";

const week = { from: "2026-12-07", to: "2026-12-13", dataset: "carepayny_events" };
const rows = [
  { e: "view", page: "/", kind: "", n: "10" },
  { e: "view", page: "/training/programs/", kind: "", n: "4" },
  { e: "view", page: "/es/training/programs/", kind: "", n: "1" },
  { e: "view", page: "/training/", kind: "", n: "7" },
  { e: "calc", page: "", kind: "", n: "2" },
  { e: "out", page: "", kind: "tel", n: "1" },
  { e: "out", page: "", kind: "map", n: "2" },
  { e: "out", page: "", kind: "web", n: "0" }
];

test("counts each category from the event rows", () => {
  const r = buildReport({ ...week, eventRows: rows, visitGroups: [] });
  assert.equal(r.events.pageViews, 22);
  assert.equal(r.events.calculatorResults, 2);
  assert.equal(r.events.directoryViews, 5, "/training/ is the guide, not the directory");
  assert.deepEqual(r.events.providerTaps, { tel: 1, map: 2, web: 0, total: 3 });
  assert.deepEqual(r.events.tapsPer100DirectoryViews, { numerator: 3, denominator: 5, value: 60 });
});

test("known zero is 0; a failed query is unavailable, never 0", () => {
  const empty = buildReport({ ...week, eventRows: [], visitGroups: [] });
  assert.equal(empty.events.calculatorResults, 0);
  assert.equal(empty.visits, 0);
  assert.equal(empty.events.tapsPer100DirectoryViews.value, "n/a (no directory views)");
  const failed = buildReport({ ...week, eventRows: null, visitGroups: null });
  assert.equal(failed.events.calculatorResults, UNAVAILABLE);
  assert.equal(failed.events.providerTaps.total, UNAVAILABLE);
  assert.equal(failed.events.tapsPer100DirectoryViews.denominator, UNAVAILABLE);
  assert.equal(failed.visits, UNAVAILABLE);
  assert.ok(toMarkdown(empty).includes("Calculator results (after a person changed an answer): 0 (no events recorded)"));
});

test("Search Console and Resend are unavailable unless supplied", () => {
  const r = buildReport({ ...week, eventRows: [], visitGroups: [] });
  assert.equal(r.searchConsole.clicks, UNAVAILABLE);
  assert.equal(r.resendActiveSubscribers, UNAVAILABLE);
  const s = buildReport({ ...week, eventRows: [], visitGroups: [], manual: { searchConsoleClicks: 0, resendActive: 12 } });
  assert.equal(s.searchConsole.clicks, 0);
  assert.equal(s.searchConsole.impressions, UNAVAILABLE);
  assert.equal(s.resendActiveSubscribers, 12);
});

test("visits count public hosts only", () => {
  const v = sumVisits([
    { sum: { visits: 110 }, dimensions: { requestHost: "carepayny.com" } },
    { sum: { visits: 3 }, dimensions: { requestHost: "www.carepayny.com" } },
    { sum: { visits: 20 }, dimensions: { requestHost: "carepayny.pages.dev" } },
    { sum: { visits: 5 }, dimensions: { requestHost: "abc123.carepayny.pages.dev" } }
  ]);
  assert.deepEqual(v, { visits: 113, testHostVisits: 25 });
});

test("directory page match covers every language and nothing else", () => {
  for (const p of ["/training/programs/", "/training/programs", "/zh/training/programs/"]) assert.ok(DIRECTORY_PAGE.test(p), p);
  for (const p of ["/training/", "/zh/training/", "/training/programs/x/", "/fr/training/programs/"]) assert.ok(!DIRECTORY_PAGE.test(p), p);
});

test("SQL uses the window and leaves out the known scraper rows", () => {
  const sql = eventsSql({ dataset: "carepayny_events_preview", ...windowUtc(week) });
  assert.ok(sql.includes("FROM carepayny_events_preview"));
  assert.ok(sql.includes("timestamp >= toDateTime('2026-12-07 05:00:00')"));
  assert.ok(sql.includes("timestamp < toDateTime('2026-12-14 05:00:00')"));
  assert.ok(sql.includes("NOT (blob1 = 'out' AND timestamp >= toDateTime('2026-11-20 19:55:00')"));
  assert.throws(() => eventsSql({ dataset: "x; DROP", start: "a", end: "b" }));
});

test("New York week boundaries handle daylight saving time", () => {
  assert.equal(nyMidnightUtc("2026-07-01"), "2026-07-01 04:00:00");
  assert.equal(nyMidnightUtc("2026-12-07"), "2026-12-07 05:00:00");
  assert.deepEqual(lastFullWeek(new Date("2026-12-14T15:00:00Z")), { from: "2026-12-07", to: "2026-12-13" });
  // Sunday night in New York is still the same week.
  assert.deepEqual(lastFullWeek(new Date("2026-12-14T03:00:00Z")), { from: "2026-11-30", to: "2026-12-06" });
});

// Real rows from the Dec 14, 2026 end-to-end trace on a preview deploy (test dataset).
import { readFileSync } from "node:fs";
test("end-to-end trace: every scripted browser event lands in the right report category", () => {
  const fx = JSON.parse(readFileSync(new URL("./fixtures/phase1-trace.json", import.meta.url)));
  const r = buildReport({ from: "2026-12-14", to: "2026-12-14", dataset: "carepayny_events_preview", eventRows: fx.rows, visitGroups: null });
  const s = fx.sentFromBrowser;
  assert.equal(r.events.pageViews, s.view);
  assert.equal(r.events.calculatorResults, s.calc);
  assert.equal(r.events.directoryViews, s.directoryView);
  assert.deepEqual(r.events.providerTaps, { tel: s.tel, map: s.map, web: s.web, total: 3 });
  assert.deepEqual(r.events.tapsPer100DirectoryViews, { numerator: 3, denominator: 1, value: 300 });
  assert.equal(r.visits, UNAVAILABLE);
});

// Phase 2: pay guide views, training-link taps by language and page, then the directory.
test("pay guide to training: views, link taps by language and page, directory, provider taps", () => {
  const rows2 = [
    { e: "view", page: "/pay/", kind: "", lang: "", n: "6" },
    { e: "view", page: "/es/pay/overtime/", kind: "", lang: "", n: "3" },
    { e: "view", page: "/cdpap/help/", kind: "", lang: "", n: "9" },
    { e: "view", page: "/ru/training/programs/", kind: "", lang: "", n: "2" },
    { e: "train", page: "/pay/", kind: "", lang: "en", n: "2" },
    { e: "train", page: "/es/pay/overtime/", kind: "", lang: "es", n: "1" },
    { e: "out", page: "", kind: "web", lang: "", n: "1" }
  ];
  const r = buildReport({ ...week, eventRows: rows2, visitGroups: [] });
  assert.equal(r.events.payGuideViews, 9);
  assert.deepEqual(r.events.trainingLinkTaps, { total: 3, byLang: { en: 2, es: 1, zh: 0, ru: 0 }, bySource: { "/pay/": 2, "/es/pay/overtime/": 1 } });
  assert.equal(r.events.directoryViews, 2);
  assert.equal(r.events.providerTaps.web, 1);
  const md = toMarkdown(r);
  assert.match(md, /Pay guide views \(\/pay\/ pages, all languages\): 9/);
  assert.match(md, /Taps on the training link: 3 \(English 2, Spanish 1, Chinese 0, Russian 0\)/);
  assert.match(md, /By page: \/pay\/ 2, \/es\/pay\/overtime\/ 1/);
  assert.match(md, /not a path one person took/);
  const failed = buildReport({ ...week, eventRows: null, visitGroups: null });
  assert.equal(failed.events.payGuideViews, UNAVAILABLE);
  assert.equal(failed.events.trainingLinkTaps.byLang.ru, UNAVAILABLE);
  assert.equal(failed.events.trainingLinkTaps.bySource, UNAVAILABLE);
});

test("pay guide page match covers every language and nothing else", () => {
  for (const p of ["/pay/", "/pay", "/zh/pay/", "/ru/pay/24-hour-shifts/"]) assert.ok(PAY_GUIDE_PAGE.test(p), p);
  for (const p of ["/", "/cdpap/pay-rate/", "/payroll/", "/fr/pay/", "/es/cdpap/"]) assert.ok(!PAY_GUIDE_PAGE.test(p), p);
});

test("SQL returns the language and page of training-link taps", () => {
  const sql = eventsSql({ dataset: "carepayny_events", ...windowUtc(week) });
  assert.ok(sql.includes("if(blob1 = 'view' OR blob1 = 'train', blob3, '') AS page"));
  assert.ok(sql.includes("if(blob1 = 'train', blob2, '') AS lang"));
  assert.ok(sql.includes("GROUP BY e, page, kind, lang"));
});

// Real rows from the Dec 14, 2026 Phase 2 trace: four languages on a phone-size screen (test dataset).
test("Phase 2 trace: pay guide views, training-link taps by language, directory views and a website tap", () => {
  const fx = JSON.parse(readFileSync(new URL("./fixtures/phase2-trace.json", import.meta.url)));
  const r = buildReport({ from: "2026-12-14", to: "2026-12-14", dataset: "carepayny_events_preview", eventRows: fx.rows, visitGroups: null });
  const s = fx.sentFromBrowser;
  assert.equal(r.events.payGuideViews, s.payGuideViews);
  assert.deepEqual(r.events.trainingLinkTaps.byLang, s.train);
  assert.equal(r.events.trainingLinkTaps.total, 4);
  assert.deepEqual(Object.keys(r.events.trainingLinkTaps.bySource).sort(), ["/es/pay/overtime/", "/pay/", "/ru/pay/24-hour-shifts/", "/zh/pay/"]);
  assert.equal(r.events.directoryViews, s.directoryViews);
  assert.deepEqual(r.events.providerTaps, { tel: 0, map: 0, web: s.web, total: 1 });
});
