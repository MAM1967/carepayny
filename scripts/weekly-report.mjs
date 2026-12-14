#!/usr/bin/env node
// Weekly aggregate report for CarePayNY. Read-only: it only queries Cloudflare.
//
//   CF_API_TOKEN=... CF_ACCOUNT_ID=... node scripts/weekly-report.mjs [options]
//
// Options:
//   --from YYYY-MM-DD --to YYYY-MM-DD   New York dates, both inclusive. Give both or neither
//                                       (neither: the last full Monday-Sunday week).
//   --dataset NAME                      carepayny_events (default) or carepayny_events_preview for tests
//   --search-console-clicks N --search-console-impressions N --resend-active N
//                                       whole numbers the owner supplies; left out = "unavailable"
//   --json                              print JSON instead of Markdown
//
// Bad options stop the script with exit code 2 before any network call.
// The token needs Account Analytics: Read. Logic lives in src/lib/report.js.
import { buildReport, toMarkdown, eventsSql, windowUtc, parseCli, VISITS_QUERY } from "../src/lib/report.js";

const SITE_TAG = "9a547300e2024b4a96489a155716f67f"; // Web Analytics site for carepayny.com
const API = "https://api.cloudflare.com/client/v4";

async function main() {
  let opts;
  try { opts = parseCli(process.argv.slice(2)); }
  catch (e) { console.error(`Error: ${e.message}`); process.exit(2); }
  const { week, dataset, manual } = opts;

  const token = process.env.CF_API_TOKEN, account = process.env.CF_ACCOUNT_ID;
  if (!token || !account) { console.error("Error: set CF_API_TOKEN and CF_ACCOUNT_ID."); process.exit(2); }
  const { start, end } = windowUtc(week);
  const headers = { Authorization: `Bearer ${token}` };

  let eventRows = null;
  try {
    const res = await fetch(`${API}/accounts/${account}/analytics_engine/sql`, {
      method: "POST", headers: { ...headers, "Content-Type": "text/plain" }, body: eventsSql({ dataset, start, end })
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    eventRows = (await res.json()).data;
  } catch (e) { console.error("Event counts unavailable:", e.message); }

  let visitGroups = null;
  try {
    const res = await fetch(`${API}/graphql`, {
      method: "POST", headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ query: VISITS_QUERY, variables: {
        a: account, s: SITE_TAG, f: start.replace(" ", "T") + "Z", t: end.replace(" ", "T") + "Z"
      } })
    });
    const body = await res.json();
    if (!res.ok || body.errors) throw new Error(JSON.stringify(body.errors || res.status));
    visitGroups = body.data.viewer.accounts[0].rumPageloadEventsAdaptiveGroups;
  } catch (e) { console.error("Visits unavailable:", e.message); }

  const report = buildReport({ ...week, dataset, eventRows, visitGroups, manual });
  console.log(opts.json ? JSON.stringify(report, null, 2) : toMarkdown(report));
}

main();
