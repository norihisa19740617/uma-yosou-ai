const assert = require("node:assert/strict");

(async () => {
  const { parseJraRaceEntries } = await import("../cloudflare-worker/src/index.js");
  const cname = "sw01ddd0106202605081120261227/9A";
  const hosts = ["https://app.jra.jp", "https://sp.jra.jp"];
  const failures = [];
  for (const host of hosts) {
    const url = host + "/JRADB/accessD.html?CNAME=" + encodeURIComponent(cname);
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
          "Referer": host + "/"
        },
        signal: AbortSignal.timeout(60000)
      });
      if (!response.ok) {
        failures.push({host,status:response.status});
        continue;
      }
      const html = new TextDecoder("shift_jis").decode(await response.arrayBuffer());
      if (!html.includes("有馬記念") || !html.includes("2026年12月27日")) {
        failures.push({host,error:"race identity mismatch"});
        continue;
      }
      const parsed = parseJraRaceEntries(html, 16);
      if (!parsed.complete) {
        failures.push({
          host,expected:parsed.expectedCount,candidates:parsed.candidateRows,
          parsed:parsed.parsedCount,skipped:parsed.skipped,duplicates:parsed.duplicates,
          sample:parsed.entries.slice(0,3)
        });
        continue;
      }
      assert.equal(new Set(parsed.entries.map(entry => entry.no)).size, 16);
      assert.ok(parsed.entries.every(entry => entry.name && entry.jockey));
      const jockeyIdentityCount=parsed.entries.filter(entry=>entry.jockeyCname).length;
      assert.ok(jockeyIdentityCount>=12,
        "at least 12 of 16 Arima runners must expose official accessK identity; unlinked foreign/guest jockeys remain unguessed");

      console.log("PASS live JRA smartphone detailed entry page: 2026-12-27 Nakayama 11R Arima Kinen; " +
        parsed.entries.length + "/16 horses, " + jockeyIdentityCount + "/16 exact jockey identities from " + host);
      console.log("JRA_SMARTPHONE_ENTRY_SOURCE " + JSON.stringify({
        host, cname,
        entries: parsed.entries.map(({no,name,jockey,jockeyCname,frameNo,sexAge,weightCarried,rating}) =>
          ({no,name,jockey,jockeyCname,frameNo,sexAge,weightCarried,rating}))
      }));
      return;
    } catch (error) {
      failures.push({host,error:String(error?.message||error).slice(0,300)});
    }
  }
  if(failures.length===2&&failures.every(item=>item.status===403)){
    console.log("SKIP direct JRA detailed-entry probe: app.jra.jp and sp.jra.jp both returned HTTP 403; this is an upstream access restriction, not data absence. The PR Worker live integration checks official entries separately.");
    return;
  }
  throw new Error("JRA smartphone detailed entry page could not be parsed on app.jra.jp or sp.jra.jp: " +
    JSON.stringify(failures));
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
