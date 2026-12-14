// Worked examples for the pay calculator.
// Every rules change must keep these passing. When rates change, update the
// expected numbers here AND have the owner confirm them before merging.
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeWeek } from "../src/lib/calc.js";
import { RULES_BY_YEAR, rulesFor } from "../src/data/rules.js";

// Pin each example to its year so tests don't change meaning on January 1.
const R26 = RULES_BY_YEAR[2026];
const R27 = RULES_BY_YEAR[2027];

const r2 = (n) => Math.round(n * 100) / 100;

test("rules: wage parity totals equal base minimum plus benefit, every year", () => {
  for (const [year, R] of Object.entries(RULES_BY_YEAR)) {
    for (const [key, reg] of Object.entries(R.regions)) {
      if (reg.wpTotal == null) continue;
      assert.equal(r2(reg.hcaMin + reg.wpBenefit), reg.wpTotal, `${year} region ${key}`);
    }
  }
});

test("NYC agency, Medicaid, $20/hr, 40 hours: legal rate, owes wage parity benefits", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "yes", rate: 20, regularHours: 40 }, R26);
  assert.equal(r.minRate, 19.65);
  assert.equal(r.expectedGross, 800);
  assert.equal(r.wp.gapPerHour, 2.19);
  assert.equal(r.wp.gapWeek, 87.6);
  assert.equal(r.status, "check");
});

test("rate below the home care aide minimum is flagged", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "yes", rate: 18, regularHours: 30 }, R26);
  assert.equal(r.rateShort, 1.65);
  assert.equal(r.status, "bad");
  assert.equal(r.expectedGross, r.legalFloorGross);
});

test("overtime after 40 hours at 1.5x; rate above wage parity total is covered in cash", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "yes", rate: 23, regularHours: 50 }, R26);
  assert.equal(r.otHours, 10);
  assert.equal(r.expectedGross, 40 * 23 + 10 * 34.5);
  assert.ok(r.wp.coveredInCash);
  assert.equal(r.status, "ok");
});

test("three 24-hour shifts with all breaks count as 39 paid hours", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "yes", rate: 23, shifts24: 3 }, R26);
  assert.equal(r.liveInHours, 39);
  assert.equal(r.otHours, 0);
});

test("missed sleep on two of four 24-hour shifts adds 8 hours each", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "yes", rate: 23, shifts24: 4, sleepMissed: 2 }, R26);
  assert.equal(r.liveInHours, 68);
  assert.equal(r.otHours, 28);
  assert.equal(r.expectedGross, r2(40 * 23 + 28 * 34.5));
  assert.equal(r.status, "check");
});

test("missed meals add 3 hours per shift; missed counts are capped at the shift count", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "yes", rate: 23, shifts24: 1, mealsMissed: 5 }, R26);
  assert.equal(r.liveInHours, 16);
});

test("CDPAP on Long Island is Medicaid work with the $21.32 wage parity total", () => {
  const r = computeWeek({ region: "liw", employer: "cdpap", rate: 20, regularHours: 20 }, R26);
  assert.equal(r.minRate, 19.65);
  assert.equal(r.wp.applies, "yes");
  // Expected pay uses PPL's $20.05 base, so the wage parity gap is 21.32 - 20.05.
  assert.equal(r.wp.gapPerHour, 1.27);
});

test("CDPAP in NYC at the state minimum is legal but $1.00 under PPL's $20.65 base", () => {
  const r = computeWeek({ region: "nyc", employer: "cdpap", rate: 19.65, regularHours: 40 }, R26);
  assert.equal(r.rateShort, 0);
  assert.equal(r.pplRate, 20.65);
  assert.equal(r.pplShort, 1);
  assert.equal(r.expectedGross, 826);   // 40 x 20.65
  assert.equal(r.legalFloorGross, 786); // 40 x 19.65
  assert.equal(r.status, "check");
});

test("CDPAP in NYC paid PPL's base: no PPL flag; overtime at 1.5x of $20.65", () => {
  const r = computeWeek({ region: "nyc", employer: "cdpap", rate: 20.65, regularHours: 45 }, R26);
  assert.equal(r.pplShort, 0);
  assert.ok(!r.flags.some((f) => f.text.includes("PPL says")));
  assert.equal(r.expectedGross, r2(40 * 20.65 + 5 * 20.65 * 1.5));
});

test("CDPAP upstate: PPL base equals the $18.65 state minimum", () => {
  const r = computeWeek({ region: "rest", employer: "cdpap", rate: 18.65, regularHours: 30 }, R26);
  assert.equal(r.pplRate, 18.65);
  assert.equal(r.pplShort, 0);
  assert.equal(r.status, "ok");
});

test("agency work never uses the PPL rate", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "yes", rate: 19.65, regularHours: 10 }, R26);
  assert.equal(r.pplRate, null);
});

test("upstate agency work: $18.65 minimum and no wage parity", () => {
  const r = computeWeek({ region: "rest", employer: "agency", medicaid: "yes", rate: 19, regularHours: 40 }, R26);
  assert.equal(r.minRate, 18.65);
  assert.equal(r.wp, null);
  assert.equal(r.status, "ok");
});

test("direct hire who lives in: home care aide minimum and 44-hour overtime threshold", () => {
  // PHL § 3614-c(1)(d): the home care aide minimum covers direct (family) hires too.
  // 44 straight hours at $19.65 = $864.60; 6 overtime hours at $29.475 = $176.85.
  const r = computeWeek({ region: "nyc", employer: "private", livesIn: true, rate: 19.65, regularHours: 50 }, R26);
  assert.equal(r.minRate, 19.65);
  assert.equal(r.threshold, 44);
  assert.equal(r.otHours, 6);
  assert.equal(r.expectedGross, 1041.45);
  assert.equal(r.wp, null);
  assert.equal(r.status, "ok");
  assert.ok(r.flags.some((f) => f.code === "privateFloor"));
});

test("direct hire paid the general minimum ($17) is $2.65 an hour short in NYC", () => {
  const r = computeWeek({ region: "nyc", employer: "private", rate: 17, regularHours: 40 }, R26);
  assert.equal(r.minRate, 19.65);
  assert.equal(r.rateShort, 2.65);
  assert.equal(r.expectedGross, 786);
  assert.equal(r.status, "bad");
});

test("direct hire upstate: $18.65 home care aide minimum, 40 hours = $746", () => {
  const r = computeWeek({ region: "rest", employer: "private", rate: 18.65, regularHours: 40 }, R26);
  assert.equal(r.minRate, 18.65);
  assert.equal(r.expectedGross, 746);
  assert.equal(r.status, "ok");
});

test("direct hire in 2027: $20.00 home care aide minimum on Long Island", () => {
  const r = computeWeek({ region: "liw", employer: "private", rate: 19.65, regularHours: 30 }, R27);
  assert.equal(r.minRate, 20);
  assert.equal(r.rateShort, 0.35);
  assert.equal(r.expectedGross, 600);
});

test("agency live-in aide still gets overtime after 40 hours", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "yes", livesIn: true, rate: 23, regularHours: 44 }, R26);
  assert.equal(r.threshold, 40);
  assert.equal(r.otHours, 4);
});

test("pay stub more than $1 short is flagged", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "no", rate: 20, regularHours: 40, stubGross: 700 }, R26);
  assert.equal(r.stub.diff, 100);
  assert.equal(r.status, "bad");
  assert.equal(r.wp, null);
});

test("pay stub within $1 is not flagged", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "no", rate: 20, regularHours: 40, stubGross: 799.5 }, R26);
  assert.equal(r.status, "ok");
});

test("Medicaid unsure with a rate above the wage parity total is fine", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "unsure", rate: 25, regularHours: 40 }, R26);
  assert.equal(r.wp.applies, "maybe");
  assert.equal(r.status, "ok");
});

test("unknown region throws instead of guessing", () => {
  assert.throws(() => computeWeek({ region: "nj", employer: "agency", rate: 20 }, R26));
});

// ---- 2027 rules (in effect from January 1, 2027) ----

test("rulesFor switches from 2026 to 2027 on January 1 (local date)", () => {
  assert.equal(rulesFor(new Date(2026, 11, 31, 23, 59)).version, R26.version);
  assert.equal(rulesFor(new Date(2027, 0, 1, 0, 1)).version, R27.version);
});

test("2027: home care minimum $20.00 downstate, $19.00 upstate; general minimum unchanged", () => {
  assert.equal(R27.regions.nyc.hcaMin, 20);
  assert.equal(R27.regions.liw.hcaMin, 20);
  assert.equal(R27.regions.rest.hcaMin, 19);
  assert.equal(R27.regions.nyc.generalMin, 17);
  assert.equal(R27.regions.rest.generalMin, 16);
});

test("2027 NYC agency at $19.65 (last year's minimum) is now $0.35 short", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "yes", rate: 19.65, regularHours: 40 }, R27);
  assert.equal(r.rateShort, 0.35);
  assert.equal(r.status, "bad");
  assert.equal(r.legalFloorGross, 800); // 40 x 20.00
});

test("2027 NYC wage parity total is $22.54 (20.00 + 2.54)", () => {
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "yes", rate: 20, regularHours: 10 }, R27);
  assert.equal(r.wp.total, 22.54);
  assert.equal(r.wp.gapPerHour, 2.54);
});

test("2027 Long Island CDPAP: PPL's posted $20.05 still above the $20.00 minimum", () => {
  const r = computeWeek({ region: "liw", employer: "cdpap", rate: 20, regularHours: 20 }, R27);
  assert.equal(r.pplRate, 20.05);
  assert.equal(r.pplShort, 0.05);
  assert.equal(r.wp.total, 21.67);
});

test("2027 upstate CDPAP: no PPL rate shown (old $18.65 is below the $19.00 minimum)", () => {
  const r = computeWeek({ region: "rest", employer: "cdpap", rate: 18.65, regularHours: 30 }, R27);
  assert.equal(r.pplRate, null);
  assert.equal(r.minRate, 19);
  assert.equal(r.rateShort, 0.35);
  assert.equal(r.status, "bad");
});

// --- November 24, 2026 (rules 2027.3): "new rates start soon" note and the proposed March 1, 2027 rates ---
test("upcomingRules: the 2027 rules show as upcoming only in the month before January 1, 2027", async () => {
  const { upcomingRules } = await import("../src/data/rules.js");
  assert.equal(upcomingRules(new Date(2026, 10, 24)), null);                 // Nov 24: more than 31 days ahead
  assert.equal(upcomingRules(new Date(2026, 11, 1)).startsOn, "2027-01-01"); // Dec 1
  assert.equal(upcomingRules(new Date(2026, 11, 31)).startsOn, "2027-01-01"); // Dec 31
  assert.equal(upcomingRules(new Date(2027, 0, 1)), null);                   // in effect, not upcoming
});

test("proposed March 1, 2027 rates are listed but never used by the calculator", async () => {
  const { rulesFor, RULES_BY_YEAR } = await import("../src/data/rules.js");
  const p = RULES_BY_YEAR[2027].proposed;
  assert.equal(p.status, "proposed");
  assert.deepEqual(p.hcaMin, { nyc: 20.30, liw: 20.30, rest: 19.30 });
  assert.deepEqual(p.generalMin, { nyc: 17.60, liw: 17.60, rest: 16.55 });
  // On March 2, 2027 the calculator still uses the enacted January 1, 2027 minimums.
  const march = rulesFor(new Date(2027, 2, 2));
  assert.equal(march.regions.nyc.hcaMin, 20.00);
  assert.equal(march.regions.rest.hcaMin, 19.00);
});

test("2027 raise tokens: $0.35 an hour, $14.00 for a 40-hour week, in every region", async () => {
  const { TOKENS } = await import("../src/lib/tokens.js");
  for (const k of ["nyc", "liw", "rest"]) {
    assert.equal(TOKENS[`2027.raise.${k}`], "$0.35");
    assert.equal(TOKENS[`2027.raise.${k}.week40`], "$14.00");
  }
  assert.equal(TOKENS["2027.proposed.min.nyc"], "$20.30");
  assert.equal(TOKENS["2027.proposed.min.rest"], "$19.30");
  assert.equal(TOKENS["2027.wp.nyc.total"], "$22.54");
});

// --- December 14, 2026: the calculator uses the week worked, not the day it is opened ---
test("rulesForWeek: Dec 20-26, 2026 uses 2026 rules; NYC non-Medicaid, 40 hrs at $19.65 = $786 floor", async () => {
  const { rulesForWeek } = await import("../src/data/rules.js");
  const wk = rulesForWeek(new Date(2026, 11, 20));
  assert.equal(wk.split, false);
  assert.equal(wk.rules.version, R26.version);
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "no", rate: 19.65, regularHours: 40 }, wk.rules);
  assert.equal(r.legalFloorGross, 786);
  assert.equal(r.expectedGross, 786);
  assert.equal(r.status, "ok");
});

test("rulesForWeek: Jan 3-9, 2027 uses 2027 rules; same inputs = $800 floor, $0.35 short", async () => {
  const { rulesForWeek } = await import("../src/data/rules.js");
  const wk = rulesForWeek(new Date(2027, 0, 3));
  assert.equal(wk.split, false);
  assert.equal(wk.rules.version, R27.version);
  const r = computeWeek({ region: "nyc", employer: "agency", medicaid: "no", rate: 19.65, regularHours: 40 }, wk.rules);
  assert.equal(r.legalFloorGross, 800);
  assert.equal(r.rateShort, 0.35);
  assert.equal(r.status, "bad");
});

test("rulesForWeek: Dec 27, 2026 - Jan 2, 2027 crosses January 1 and has no single rule set", async () => {
  const { rulesForWeek } = await import("../src/data/rules.js");
  const wk = rulesForWeek(new Date(2026, 11, 27));
  assert.equal(wk.split, true);
  assert.equal(wk.rules, null);
  assert.equal(wk.before.version, R26.version);
  assert.equal(wk.after.version, R27.version);
  assert.equal(wk.end.getDate(), 2);
  // Any start day whose 7 days include Dec 31 and Jan 1 is split; Dec 25 (ends Dec 31) and Jan 1 are not.
  assert.equal(rulesForWeek(new Date(2026, 11, 26)).split, true);
  assert.equal(rulesForWeek(new Date(2026, 11, 25)).split, false);
  assert.equal(rulesForWeek(new Date(2027, 0, 1)).split, false);
});

// --- December 14, 2026: the week is checked before any pay is calculated ---
const nycNoMedicaid = { region: "nyc", employer: "agency", medicaid: "no", rate: 19.65, regularHours: 40 };

test("SUPPORTED_FROM comes from the earliest rule set (January 1, 2026)", async () => {
  const { SUPPORTED_FROM, RULESETS } = await import("../src/data/rules.js");
  assert.equal(SUPPORTED_FROM, RULESETS[0].startsOn);
  assert.equal(SUPPORTED_FROM, "2026-01-01");
});

test("cleared date after a valid result: no result, no default week", async () => {
  const { computeForWeek } = await import("../src/lib/calc.js");
  const ok = computeForWeek(new Date(2026, 11, 20), nycNoMedicaid);
  assert.equal(ok.result.expectedGross, 786);
  for (const cleared of [null, undefined, new Date("not a date")]) {
    const out = computeForWeek(cleared, nycNoMedicaid);
    assert.equal(out.error, "missingWeek");
    assert.equal(out.result, undefined);
    assert.equal(out.week, null);
  }
});

test("a week entirely in 2025 has no result", async () => {
  const { computeForWeek } = await import("../src/lib/calc.js");
  const out = computeForWeek(new Date(2025, 5, 1), nycNoMedicaid);
  assert.equal(out.error, "beforeSupported");
  assert.equal(out.result, undefined);
});

test("Dec 28, 2025 - Jan 3, 2026 has days before 2026: no result, not a 2026 result", async () => {
  const { computeForWeek } = await import("../src/lib/calc.js");
  const out = computeForWeek(new Date(2025, 11, 28), nycNoMedicaid);
  assert.equal(out.error, "beforeSupported");
  assert.equal(out.result, undefined);
  assert.equal(out.week.end.getFullYear(), 2026);
  // Dec 31, 2025 start is still too early; Jan 1, 2026 start is fine.
  assert.equal(computeForWeek(new Date(2025, 11, 31), nycNoMedicaid).error, "beforeSupported");
  assert.equal(computeForWeek(new Date(2026, 0, 1), nycNoMedicaid).result.minRate, 19.65);
});

test("after an invalid week, a valid week gives its result again; existing weeks unchanged", async () => {
  const { computeForWeek } = await import("../src/lib/calc.js");
  assert.equal(computeForWeek(null, nycNoMedicaid).error, "missingWeek");
  const dec = computeForWeek(new Date(2026, 11, 20), nycNoMedicaid);
  assert.equal(dec.split, false);
  assert.equal(dec.result.expectedGross, 786);
  const jan = computeForWeek(new Date(2027, 0, 3), nycNoMedicaid);
  assert.equal(jan.result.legalFloorGross, 800);
  assert.equal(jan.result.status, "bad");
  const cross = computeForWeek(new Date(2026, 11, 27), nycNoMedicaid);
  assert.equal(cross.split, true);
  assert.equal(cross.error, undefined);
});
