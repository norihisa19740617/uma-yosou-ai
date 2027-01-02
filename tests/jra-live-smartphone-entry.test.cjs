const assert = require("node:assert/strict");

(async () => {
  const { getRaceInfo, parseJraRaceEntries } = await import("../cloudflare-worker/src/index.js");

  // Resolve the official smartphone selector dynamically, exactly as the Worker does.
  // A hard-coded detail CNAME can become stale when JRA changes its page routing.
  const race = await getRaceInfo("2027-01-04", "中山", "11R");
  assert.equal(race.date, "2027-01-04");
  assert.equal(race.venue, "中山");
  assert.equal(race.raceNo, "11R");
  assert.ok(race.raceName, "official race name must be present");
  const expectedCount = Number(race.fieldSize);
  assert.ok(Number.isInteger(expectedCount) && expectedCount >= 1 && expectedCount <= 18,
    "official race-card field size must be a valid runner count");
  assert.ok(race.source, "official detailed-entry URL must be resolved from the race card");

  const response = await fetch(race.source, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
      "Referer": new URL(race.source).origin + "/"
    },
    signal: AbortSignal.timeout(60000)
  });
  assert.ok(response.ok, "official detailed-entry page returned HTTP " + response.status);
  const html = new TextDecoder("shift_jis").decode(await response.arrayBuffer());
  const parsed = parseJraRaceEntries(html, expectedCount);
  // Before final draw numbers are assigned, JRA exposes horse/jockey rows but
  // the official number cell is empty. Verify that state without inventing numbers.
  assert.equal(parsed.candidateRows, expectedCount,
    "official detailed-entry page must expose all " + expectedCount + " runner rows");
  assert.equal(parsed.entries.length, 0,
    "unnumbered preliminary entries must not be emitted as numbered runners");
  assert.equal(parsed.skipped.length, expectedCount);
  assert.ok(parsed.skipped.every(entry => !entry.no && entry.name && entry.jockey),
    "all preliminary rows must retain exact horse and jockey names while horse numbers remain unconfirmed");

  console.log("PASS live JRA preliminary smartphone entries: 2027-01-04 Nakayama 11R; " +
    parsed.candidateRows + "/" + expectedCount + " horse/jockey rows; horse numbers correctly left unconfirmed");
  console.log("JRA_SMARTPHONE_ENTRY_SOURCE " + JSON.stringify({
    host: new URL(race.source).origin,
    raceCardCname: race.raceCardCname,
    detailCname: race.cardCname,
    entries: parsed.entries.map(({no,name,jockey,jockeyCname,frameNo,sexAge,weightCarried,rating}) =>
      ({no,name,jockey,jockeyCname,frameNo,sexAge,weightCarried,rating}))
  }));
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
