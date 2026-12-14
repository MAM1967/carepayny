// Preloaded by tests/report-cli.test.js (node --import): answers the report's two Cloudflare
// calls with fixed data, so the CLI runs end to end with no network. Records each request.
globalThis.__calls = [];
globalThis.fetch = async (url, init = {}) => {
  globalThis.__calls.push({ url: String(url), body: init.body });
  if (process.env.MOCK_LOG) process.stderr.write(`MOCK ${String(url)} ${init.body}\n`);
  const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { "Content-Type": "application/json" } });
  if (String(url).endsWith("/analytics_engine/sql")) {
    return json({ data: [
      { e: "view", page: "/training/programs/", kind: "", n: "4" },
      { e: "calc", page: "", kind: "", n: "2" },
      { e: "out", page: "", kind: "tel", n: "1" }
    ] });
  }
  return json({ data: { viewer: { accounts: [{ rumPageloadEventsAdaptiveGroups: [
    { sum: { visits: 9 }, dimensions: { requestHost: "carepayny.com" } }
  ] }] } } });
};
