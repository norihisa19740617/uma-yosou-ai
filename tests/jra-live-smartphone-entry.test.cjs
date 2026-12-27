const assert = require("node:assert/strict");

(async () => {
  const { parseJraRaceEntries } = await import("../cloudflare-worker/src/index.js");
  const cname = "sw01ddd0106202605081120261227/9A";
  const url = "https://app.jra.jp/JRADB/accessD.html?CNAME=" + encodeURIComponent(cname);
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      "Referer": "https://app.jra.jp/"
    },
    signal: AbortSignal.timeout(60000)
  });
  if (!response.ok) throw new Error("JRA smartphone entry page HTTP " + response.status);
  const html = new TextDecoder("shift_jis").decode(await response.arrayBuffer());
  if (!html.includes("有馬記念") || !html.includes("2026年12月27日")) {
    throw new Error("JRA smartphone page identity mismatch; title=" + html.slice(0, 500));
  }
  const parsed = parseJraRaceEntries(html, 16);
  if (!parsed.complete) {
    throw new Error("JRA smartphone parser did not resolve the full 16-horse field: " +
      JSON.stringify({
        expected: parsed.expectedCount,
        candidates: parsed.candidateRows,
        parsed: parsed.parsedCount,
        skipped: parsed.skipped,
        duplicates: parsed.duplicates,
        sample: parsed.entries.slice(0, 3)
      }));
  }
  assert.equal(new Set(parsed.entries.map(entry => entry.no)).size, 16);
  assert.ok(parsed.entries.every(entry => entry.name && entry.jockey));
  console.log("PASS live JRA smartphone detailed entry page: 2026-12-27 Nakayama 11R Arima Kinen; " +
    parsed.entries.length + "/16 horses, unique numbers, horse names and jockeys parsed.");
  console.log("JRA_SMARTPHONE_ENTRY_SOURCE " + JSON.stringify({
    host: new URL(response.url || url).hostname,
    cname,
    entries: parsed.entries.map(({no,name,jockey,frameNo,sexAge,weightCarried,rating}) =>
      ({no,name,jockey,frameNo,sexAge,weightCarried,rating}))
  }));
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
