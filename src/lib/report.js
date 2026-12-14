// Weekly aggregate report: the pure parts (no network), so tests can check them.
// scripts/weekly-report.mjs fetches the rows and calls buildReport() and toMarkdown().
//
// Two sources, never mixed:
// - Visits: Cloudflare Web Analytics (cookieless beacon), public hosts only.
// - Everything else: our own event counter (/api/e -> Analytics Engine), so directory
//   views and provider taps come from the same source and can be divided.
// A count is a number only when its query worked. If it failed, or the figure must be
// supplied by hand (Search Console, Resend), it is "unavailable", never 0.

export const UNAVAILABLE = "unavailable";

// Web Analytics also counts preview and *.pages.dev test hosts. Only these are real visitors.
export const PUBLIC_HOSTS = ["carepayny.com", "www.carepayny.com"];

// The training directory in any language. /training/ (the guide page) is NOT the directory.
export const DIRECTORY_PAGE = /^\/(?:(?:es|zh|ru)\/)?training\/programs\/?$/;

// The home care pay guide (/pay/ and its pages) in any language: the pages that carry the
// training link (Phase 2).
export const PAY_GUIDE_PAGE = /^\/(?:(?:es|zh|ru)\/)?pay(?:\/[a-z0-9\-/]*)?$/;

export const LANGS = ["en", "es", "zh", "ru"];

// Known bad rows left out of provider-tap totals (owner decision, Nov 21, 2026):
// a scraper followed /go/ links until the browser-side counting in PR #44 went live.
// https://github.com/MAM1967/carepayny/pull/44 merged 2026-11-21 11:19 UTC.
export const OUT_EXCLUSIONS = [
  { from: "2026-11-20 19:55:00", to: "2026-11-21 11:30:00", why: "scraper on /go/ links before PR #44" }
];

const TZ = "America/New_York";

/** UTC "YYYY-MM-DD HH:MM:SS" for midnight New York time on a YYYY-MM-DD date. */
export function nyMidnightUtc(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  // Guess with UTC midnight, then correct by New York's offset on that day.
  const guess = Date.UTC(y, m - 1, d);
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
  }).formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
  const asNy = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  const utc = new Date(guess + (guess - asNy));
  return utc.toISOString().slice(0, 19).replace("T", " ");
}

const addDays = (ymd, n) => {
  const t = new Date(ymd + "T12:00:00Z");
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

/** The last full Monday-Sunday week in New York before `now`. Returns { from, to } (both inclusive dates). */
export function lastFullWeek(now = new Date()) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now); // YYYY-MM-DD
  const dow = new Date(today + "T12:00:00Z").getUTCDay(); // 0 = Sunday
  const thisMonday = addDays(today, -((dow + 6) % 7));
  return { from: addDays(thisMonday, -7), to: addDays(thisMonday, -1) };
}

/** True for a real calendar date written YYYY-MM-DD (no Feb 30). */
export function isDate(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + "T12:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

const COUNT_FLAGS = { "search-console-clicks": "searchConsoleClicks", "search-console-impressions": "searchConsoleImpressions", "resend-active": "resendActive" };
const VALUE_FLAGS = ["from", "to", "dataset", ...Object.keys(COUNT_FLAGS)];
const SWITCHES = ["json"];

/**
 * Read the command line. Throws an Error with a plain message on any bad input, so a
 * mistake never turns into a wrong number in the report:
 * - a count flag needs a whole number 0 or more ("0" stays 0); blank, missing or other values are errors;
 *   a count flag left out entirely is reported "unavailable";
 * - give both --from and --to, or neither (then: last full Monday-Sunday week); dates must be
 *   real YYYY-MM-DD dates and --from must not be after --to;
 * - unknown flags and repeated flags are errors.
 */
export function parseCli(argv, now = new Date()) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) throw new Error(`Unexpected argument: ${a}`);
    const k = a.slice(2);
    if (k in o) throw new Error(`--${k} was given twice`);
    if (SWITCHES.includes(k)) { o[k] = true; continue; }
    if (!VALUE_FLAGS.includes(k)) throw new Error(`Unknown option: --${k}`);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) throw new Error(`--${k} needs a value`);
    o[k] = v; i++;
  }
  const manual = {};
  for (const [flag, key] of Object.entries(COUNT_FLAGS)) {
    if (!(flag in o)) continue;
    if (!/^\d+$/.test(o[flag])) throw new Error(`--${flag} must be a whole number 0 or more, not "${o[flag]}"`);
    manual[key] = Number(o[flag]);
  }
  if (("from" in o) !== ("to" in o)) throw new Error("Give both --from and --to, or neither");
  let week;
  if ("from" in o) {
    for (const k of ["from", "to"]) if (!isDate(o[k])) throw new Error(`--${k} must be a real date written YYYY-MM-DD, not "${o[k]}"`);
    if (o.from > o.to) throw new Error(`--from (${o.from}) is after --to (${o.to})`);
    week = { from: o.from, to: o.to };
  } else week = lastFullWeek(now);
  if ("dataset" in o && !/^carepayny_events(_preview)?$/.test(o.dataset)) throw new Error(`--dataset must be carepayny_events or carepayny_events_preview`);
  return { week, dataset: o.dataset || "carepayny_events", manual, json: !!o.json };
}

/** Window in UTC for the API calls: [start, end). `to` is inclusive in New York time. */
export function windowUtc({ from, to }) {
  return { start: nyMidnightUtc(from), end: nyMidnightUtc(addDays(to, 1)) };
}

const safe = (s) => {
  if (!/^[\w.\-: ]+$/.test(s)) throw new Error(`unsafe SQL value: ${s}`);
  return s;
};

/**
 * Analytics Engine SQL: one row per event type and its report columns.
 * page = the viewed page (view) or the pay guide page the training link was tapped on (train);
 * kind = phone, map or website (out); lang = page language (train).
 */
export function eventsSql({ dataset, start, end }) {
  const skip = OUT_EXCLUSIONS.map((x) =>
    ` AND NOT (blob1 = 'out' AND timestamp >= toDateTime('${safe(x.from)}') AND timestamp < toDateTime('${safe(x.to)}'))`).join("");
  return `SELECT blob1 AS e, if(blob1 = 'view' OR blob1 = 'train', blob3, '') AS page, if(blob1 = 'out', blob4, '') AS kind,` +
    ` if(blob1 = 'train', blob2, '') AS lang, SUM(_sample_interval) AS n` +
    ` FROM ${safe(dataset)}` +
    ` WHERE timestamp >= toDateTime('${safe(start)}') AND timestamp < toDateTime('${safe(end)}')${skip}` +
    ` GROUP BY e, page, kind, lang FORMAT JSON`;
}

/** Web Analytics GraphQL query (visits by host). Times are ISO UTC. */
export const VISITS_QUERY = `query($a:String!,$s:String!,$f:Time!,$t:Time!){viewer{accounts(filter:{accountTag:$a}){
  rumPageloadEventsAdaptiveGroups(limit:1000,filter:{siteTag:$s,datetime_geq:$f,datetime_lt:$t}){sum{visits} dimensions{requestHost}}}}}`;

/** Sum visits on public hosts only. Returns { visits, testHostVisits }. */
export function sumVisits(groups) {
  let visits = 0, testHostVisits = 0;
  for (const g of groups || []) {
    const n = Number(g.sum?.visits) || 0;
    if (PUBLIC_HOSTS.includes(g.dimensions?.requestHost)) visits += n; else testHostVisits += n;
  }
  return { visits, testHostVisits };
}

/**
 * Build the report object.
 * eventRows: rows from eventsSql(), or null if that query failed.
 * visitGroups: Web Analytics groups, or null if that query failed.
 * manual: { searchConsoleClicks, searchConsoleImpressions, resendActive } — numbers the owner
 *   supplies; anything missing is unavailable.
 */
export function buildReport({ from, to, dataset, eventRows, visitGroups, manual = {} }) {
  const known = Array.isArray(eventRows);
  const count = (pred) => {
    if (!known) return UNAVAILABLE;
    return eventRows.filter(pred).reduce((s, r) => s + (Number(r.n) || 0), 0);
  };
  const taps = {
    tel: count((r) => r.e === "out" && r.kind === "tel"),
    map: count((r) => r.e === "out" && r.kind === "map"),
    web: count((r) => r.e === "out" && r.kind === "web")
  };
  taps.total = count((r) => r.e === "out" && ["tel", "map", "web"].includes(r.kind));
  const directoryViews = count((r) => r.e === "view" && DIRECTORY_PAGE.test(r.page));
  const payGuideViews = count((r) => r.e === "view" && PAY_GUIDE_PAGE.test(r.page));
  const byLang = Object.fromEntries(LANGS.map((l) => [l, count((r) => r.e === "train" && r.lang === l)]));
  let bySource = UNAVAILABLE;
  if (known) {
    bySource = {};
    for (const r of eventRows) if (r.e === "train") bySource[r.page] = (bySource[r.page] || 0) + (Number(r.n) || 0);
  }
  const trainingLinkTaps = { total: count((r) => r.e === "train"), byLang, bySource };
  let per100;
  if (!known) per100 = { numerator: UNAVAILABLE, denominator: UNAVAILABLE, value: UNAVAILABLE };
  else per100 = {
    numerator: taps.total,
    denominator: directoryViews,
    value: directoryViews > 0 ? Math.round((taps.total / directoryViews) * 1000) / 10 : "n/a (no directory views)"
  };
  const v = Array.isArray(visitGroups) ? sumVisits(visitGroups) : null;
  const num = (x) => (Number.isInteger(x) && x >= 0 ? x : UNAVAILABLE);
  return {
    week: { from, to, timeZone: TZ },
    dataset,
    visits: v ? v.visits : UNAVAILABLE,
    testHostVisitsLeftOut: v ? v.testHostVisits : UNAVAILABLE,
    events: {
      pageViews: count((r) => r.e === "view"),
      calculatorResults: count((r) => r.e === "calc"),
      payGuideViews,
      trainingLinkTaps,
      copyResult: count((r) => r.e === "copy"),
      guideLinks: count((r) => r.e === "guide"),
      directoryViews,
      providerTaps: taps,
      tapsPer100DirectoryViews: per100,
      confirmedSignups: count((r) => r.e === "signup")
    },
    searchConsole: { clicks: num(manual.searchConsoleClicks), impressions: num(manual.searchConsoleImpressions) },
    resendActiveSubscribers: num(manual.resendActive)
  };
}

/** Plain-English Markdown for the weekly review. */
export function toMarkdown(r) {
  const e = r.events, t = e.providerTaps, p = e.tapsPer100DirectoryViews, tl = e.trainingLinkTaps;
  const zeroNote = (x) => (x === 0 ? " (no events recorded)" : "");
  return [
    `# CarePayNY weekly report: ${r.week.from} to ${r.week.to} (New York time)`,
    "",
    "## Visits (Cloudflare Web Analytics)",
    `- Visits on carepayny.com: ${r.visits}`,
    `- Test-host visits left out (*.pages.dev): ${r.testHostVisitsLeftOut}`,
    "",
    `## Events (our counter, dataset \`${r.dataset}\`)`,
    "These are counts of events, not people.",
    `- Page views: ${e.pageViews}${zeroNote(e.pageViews)}`,
    `- Calculator results (after a person changed an answer): ${e.calculatorResults}${zeroNote(e.calculatorResults)}`,
    `- Copied results: ${e.copyResult}`,
    `- Guide links from a result: ${e.guideLinks}`,
    `- Confirmed email sign-ups: ${e.confirmedSignups}`,
    "",
    "### Pay guide to training (counts of events, not a path one person took)",
    `- Pay guide views (/pay/ pages, all languages): ${e.payGuideViews}${zeroNote(e.payGuideViews)}`,
    `- Taps on the training link: ${tl.total}${zeroNote(tl.total)} (English ${tl.byLang.en}, Spanish ${tl.byLang.es}, Chinese ${tl.byLang.zh}, Russian ${tl.byLang.ru})`,
    ...(tl.bySource !== UNAVAILABLE && Object.keys(tl.bySource).length
      ? ["  - By page: " + Object.entries(tl.bySource).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([p, n]) => `${p} ${n}`).join(", ")]
      : []),
    `- Training directory views (/training/programs/, all languages): ${e.directoryViews}${zeroNote(e.directoryViews)}`,
    `- Provider taps: ${t.total}${zeroNote(t.total)} (phone ${t.tel}, map ${t.map}, website ${t.web})`,
    `- Taps per 100 directory views: ${p.value} (${p.numerator} taps / ${p.denominator} views)`,
    "",
    "A phone tap is not a finished call. A map or website tap is not an enrollment.",
    "",
    "## Supplied by hand",
    `- Search Console clicks: ${r.searchConsole.clicks}; impressions: ${r.searchConsole.impressions}`,
    `- Active Resend subscribers: ${r.resendActiveSubscribers}`,
    ""
  ].join("\n");
}
