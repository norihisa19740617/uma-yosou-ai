const assert = require("node:assert/strict");

(async () => {
  const { default: worker } = await import("../cloudflare-worker/src/index.js");
  const { HISTORICAL_RACE_CACHE } = await import("../cloudflare-worker/src/historical-race-cache.js");
  const originalFetch = globalThis.fetch;
  const NativeTextDecoder = globalThis.TextDecoder;
  const targets = [
    {key:"2026-12-13|中山|11R", cname:"pw01sde0106202605041120261213/75"},
    {key:"2026-12-06|中山|11R", cname:"pw01sde1006202605021120261206/4B"}
  ];
  const fixtures = new Map();
  for (const target of targets) {
    const cached = HISTORICAL_RACE_CACHE[target.key];
    assert.equal(cached.race.resultCname,target.cname);
    const rows = cached.entries.map((entry,index) =>
      '<tr><td><a href="/JRADB/accessU.html?CNAME=pw01dud1020' +
      String(21000000 + index).slice(-8) + '/' + (index+16).toString(16).toUpperCase() +
      '">' + entry.name + '</a></td></tr>'
    ).join("");
    fixtures.set(target.cname, '<html><body><table>' + rows + '</table></body></html>');
  }

  // The fixture is UTF-8; preserve the production Shift_JIS decode call while decoding this test fixture as UTF-8.
  globalThis.TextDecoder = class extends NativeTextDecoder {
    constructor(label, options) { super(label === "shift_jis" ? "utf-8" : label, options); }
  };
  globalThis.fetch = async (input, options={}) => {
    const url = String(input);
    if (url.includes("/JRADB/accessS.html?CNAME=")) {
      assert.equal(new URL(url).hostname, "jra.jp", "historical result page must use verified JRA host");
      const cname = decodeURIComponent(url.split("CNAME=")[1] || "");
      const html = fixtures.get(cname);
      if (html) return new Response(new TextEncoder().encode(html), {status:200});
    }
    return new Response("not found",{status:404});
  };

  try {
    const desktopCname="pw01dud102026100001/01";
    const mobileCname="sj01ude102026100001/01";
    globalThis.fetch=async input=>{
      const url=new URL(String(input));
      if(url.hostname==="app.jra.jp"&&url.searchParams.get("CNAME")===mobileCname){
        const html="<html><h1>競走馬情報 テストホース</h1><table><tr><td>2026年1月1日 中山 テスト競走 芝1200m 良 16頭 1着馬</td><td>1着 1人気 1:10.0 500kg <a>テスト騎手</a> 56.0</td></tr></table></html>";
        return new Response(new TextEncoder().encode(html),{status:200});
      }
      if(url.hostname==="jra.jp"||url.hostname==="www.jra.go.jp")return new Response("blocked",{status:403});
      return new Response("not found",{status:404});
    };
    const profileResponse=await worker.fetch(new Request("https://uma-test.example/profiles?cname="+encodeURIComponent(desktopCname)),{});
    const profilePayload=await profileResponse.json();
    assert.equal(profileResponse.status,200);
    assert.equal(profilePayload.data.profiles[0].ok,true);
    assert.equal(profilePayload.data.profiles[0].resolvedProfileCname,mobileCname,
      "a desktop JRA profile HTTP 403 must automatically fall back to the equivalent official mobile CNAME");
    assert.equal(profilePayload.data.profiles[0].runs.length,1);

    globalThis.fetch = async (input, options={}) => {
      const [date,venue,no] = target.key.split("|");
      const response = await worker.fetch(new Request(
        "https://uma-test.example/entries?date=" + date + "&venue=" + encodeURIComponent(venue) + "&no=" + no
      ), {});
      const payload = await response.json();
      assert.equal(response.status,200);
      assert.equal(payload.data.entries.length,16);
      assert.equal(payload.diagnostics.jraProfileLinkCount,16);
      assert.equal(payload.diagnostics.resultProfileDiagnostics.linkedCount,16);
      assert.ok(payload.data.entries.every(entry =>
        /^pw01dud[0-9A-Za-z/]+$/.test(entry.profileCname) &&
        entry.profileCnameSource === "JRA公式過去レース結果"
      ), "both archived race fields must resolve all profile CNAMEs from their official result rows");
    }
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.TextDecoder = NativeTextDecoder;
  }
  console.log("JRA historical result profile links: 12/6 and 12/13 both map all 16 cached runners by horse name");
})().catch(error=>{console.error(error);process.exitCode=1;});
