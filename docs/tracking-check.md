# Tracking check (Phase 1), December 14, 2026

Goal: make the counts trustworthy before changing the site. Test one of each event on a preview, follow it from the browser to the stored row to the weekly report, and fix only what fails.

## Result

The event pipeline works end to end. Production zeros for calculator results and provider taps mean **no events were recorded**. They do not show a tracking fault, and they do not prove that nobody used those features.

One layer was wrong: **visits**. Cloudflare Web Analytics also counts our test hosts (`*.pages.dev`). The new report counts carepayny.com only and lists the test-host visits it left out.

## How it was tested

- Preview: https://tracking-phase1-verify.carepayny.pages.dev (branch `tracking/phase1-verify`), phone-size screen (375 x 812).
- Preview deploys write to a separate dataset, `carepayny_events_preview`. Production writes to `carepayny_events`. This is set in the Cloudflare Pages project (Analytics Engine binding `EVENTS`, per environment). No code change was needed.
- Time: December 14, 2026, 15:49 to 15:51 UTC.

| Step | Browser sent | Endpoint stored (preview dataset) | Weekly report category |
| --- | --- | --- | --- |
| Open the home page, touch nothing for 8 seconds | 1 `view` (`/`), **no** `calc` | 1 `view` | Page views |
| Change the hourly rate (typed 19.37) | 1 `calc`: rules year 2026, hours band, status, gap bands, flag codes | 1 `calc`, no rate, no dates | Calculator results |
| Open `/training/programs/` | 1 `view` | 1 `view` | Training directory views |
| Tap a phone link | 1 `out`, kind `tel` | 1 row, `tel` | Provider taps: phone |
| Tap a map link | 1 `out`, kind `map` | 1 row, `map` | Provider taps: map |
| Tap a website link | 1 `out`, kind `web` | 1 row, `web` | Provider taps: website |

All 6 events reconciled. None reached the production dataset. Link navigation was blocked in the test tab so the tester stayed on the page; the page's own counter still ran.

The stored rows are kept in `tests/fixtures/phase1-trace.json`. `tests/report.test.js` checks that each one lands in the right report category.

## Privacy checks

- `tests/events.test.js` now sends every event type with a work-week date, a pay rate, a pay stub amount, hours, an email, a phone number, a name, an IP and several kinds of visitor ID. The endpoint stores none of them.
- In the live trace, the calculator event carried no typed number and no date (only the rules year).
- The page-view "visited before" marker is still a yes/no with no ID. (Phase 3 will look at what it measures.)

## Findings for the owner

1. **No program has a website link.** All 742 programs on the directory have a phone and a map link; none has a website link. Website taps will stay at 0 until Phase 2 adds verified links. The website path was tested with a temporary link added in the test tab only.
2. **The "one training-directory view" in the Nov 27 to Dec 13 export was not the directory.** It was `/zh/training/` (the training guide page). The directory, `/training/programs/`, had 0 recorded views in that window. Its last recorded views were Nov 16 and Nov 17 (1 each).
3. **Visits did not match the export.** For Nov 27 to Dec 13 (New York time), Web Analytics shows 130 visits: 110 on carepayny.com and 20 on test hosts. The export said 89. The source of 89 is unknown. The report now names its source and counts carepayny.com only.
4. **An unexplained burst on Nov 18.** 774 map taps were stored between 02:00 and 03:17 UTC, before the known scraper window (Nov 20 19:55 UTC to the PR #44 deploy: https://github.com/MAM1967/carepayny/pull/44). It is outside every report window so far. The owner can decide whether to add it to `OUT_EXCLUSIONS` in `src/lib/report.js`.
5. **The directory exists in all four languages** (`/training/programs/`, `/es/`, `/zh/` and `/ru/training/programs/`; correction from Robin's QA, Dec 14). Phase 2 links stay language-matched. The report counts a view of any of the four as a directory view.
6. **Training demand is still unmeasured.** The directory has had no recorded views since Nov 17, and every program tap so far was a scraper or a test. There is no baseline yet to judge whether pay readers want training.

## The weekly report

`scripts/weekly-report.mjs` (logic in `src/lib/report.js`). Read-only. Needs `CF_API_TOKEN` (Account Analytics: Read) and `CF_ACCOUNT_ID`.

- Visits come from Cloudflare Web Analytics, carepayny.com only. Everything else comes from our event counter, so directory views and taps share one source.
- Taps per 100 directory views shows the numerator and the denominator.
- A count is 0 only when its query worked. A failed query, Search Console and active Resend subscribers show "unavailable" unless the owner supplies the number (`--search-console-clicks`, `--search-console-impressions`, `--resend-active`).
- Bad input stops the script before it calls Cloudflare (exit code 2): a count that is blank, missing or not a whole number; only one of `--from` and `--to`; a date that is not a real YYYY-MM-DD date; `--from` after `--to`; unknown or repeated options. `0` stays 0. With no dates, the report covers the last full Monday-Sunday week in New York. `tests/report-cli.test.js` runs the script for each case.
- Known scraper rows are left out of tap totals.
- `--dataset carepayny_events_preview` reports on test traffic only.

Production, Dec 7 to 13, 2026: 70 visits (10 test-host visits left out); 85 page views; 0 calculator results, 0 directory views and 0 provider taps recorded; taps per 100 directory views n/a (0 / 0).
