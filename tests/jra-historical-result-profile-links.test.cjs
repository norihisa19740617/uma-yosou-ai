const assert = require("node:assert/strict");

(async () => {
  const { default: worker } = await import("../cloudflare-worker/src/index.js");
  const { HISTORICAL_RACE_CACHE } = await import("../cloudflare-worker/src/historical-race-cache.js");
  const originalFetch = globalThis.fetch;
  const NativeTextDecoder = globalThis.TextDecoder;
  const targets = [
    {key:"2026-12-13|中山|11R", desktopCname:"pw01sde0106202605041120261213/75", mobileCname:"sw01sde0106202605041120261213/02"},
    {key:"2026-12-06|中山|11R", desktopCname:"pw01sde1006202605021120261206/4B", mobileCname:"sw01sde1006202605021120261206/D8"}
  ];
  const fixtures = new Map();
  for (const target of targets) {
    const cached = HISTORICAL_RACE_CACHE[target.key];
    assert.equal(cached.race.resultCname,target.desktopCname);
    const rows = cached.entries.map((entry,index) =>
      '<tr><td><a href="/JRADB/accessU.html?CNAME=sj01ude102026100001/' +
      (index+16).toString(16).toUpperCase() + '">' + entry.name + '</a></td></tr>'
    ).join("");
    fixtures.set(target.mobileCname,
      '<html><body><table>' + rows + '</table></body></html>');
    cached.entries.forEach(entry=>{delete entry.profileCname;delete entry.profileCnameSource;});
  }

  const calls=[];
  globalThis.TextDecoder = class extends NativeTextDecoder {
    constructor(label, options) { super(label === "shift_jis" ? "utf-8" : label, options); }
  };
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    calls.push({host:url.hostname,cname:url.searchParams.get("CNAME")});
    if (url.hostname === "app.jra.jp" && url.pathname === "/JRADB/accessS.html") {
      const html = fixtures.get(url.searchParams.get("CNAME"));
      if (html) return new Response(new TextEncoder().encode(html), {status:200});
    }
    return new Response("blocked or not found",{status:403});
  };

  try {
    for (const target of targets) {
      const [date,venue,no] = target.key.split("|");
      const response = await worker.fetch(new Request(
        "https://uma-test.example/entries?date=" + date + "&venue=" +
        encodeURIComponent(venue) + "&no=" + no
      ),{});
      const payload = await response.json();
      assert.equal(response.status,200);
      assert.equal(payload.data.entries.length,16);
      assert.equal(payload.diagnostics.jraProfileLinkCount,16);
      assert.equal(payload.diagnostics.resultProfileDiagnostics.linkedCount,16);
      assert.equal(payload.diagnostics.resultProfileDiagnostics.sourceHost,"app.jra.jp");
      assert.equal(payload.diagnostics.resultProfileDiagnostics.resultCname,target.mobileCname);
      assert.ok(payload.data.entries.every(entry =>
        /^sj01ude[0-9A-Za-z/]+$/.test(entry.profileCname) &&
        entry.profileCnameSource === "JRA公式過去レース結果"
      ),"all 16 archived runners must map to official JRA smartphone profile CNAMEs by horse name");
    }
    assert.equal(calls.length,2,"the JRA smartphone app host should satisfy both lookups without PC fallback");
    assert.ok(calls.every((call,index)=>call.host==="app.jra.jp"&&call.cname===targets[index].mobileCname),
      "only independently verified smartphone CNAME aliases may be used before PC fallback");
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.TextDecoder = NativeTextDecoder;
  }
  console.log("PASS JRA smartphone historical result lookup: 12/6 and 12/13 each map all 16 cached runners to smartphone profiles");
})().catch(error=>{console.error(error);process.exitCode=1;});
