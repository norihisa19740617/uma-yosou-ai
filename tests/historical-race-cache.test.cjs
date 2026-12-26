const assert = require("node:assert/strict");

(async () => {
  const { HISTORICAL_RACE_CACHE } = await import("../cloudflare-worker/src/historical-race-cache.js");
  const workerModule = await import("../cloudflare-worker/src/index.js");
  const worker = workerModule.default;
  const cases = [
    { key:"2026-12-13|中山|11R", raceId:"202606050411", raceName:"カペラS", profileCount:0 },
    { key:"2026-12-06|中山|11R", raceId:"202606050211", raceName:"ラピスラズリ", profileCount:16 }
  ];
  for (const item of cases) {
    const cached = HISTORICAL_RACE_CACHE[item.key];
    assert.ok(cached, item.key + " cache missing");
    assert.equal(cached.race.raceId, item.raceId);
    assert.equal(cached.race.raceName, item.raceName);
    assert.equal(cached.entries.length, 16);
    assert.equal(new Set(cached.entries.map(entry => entry.no)).size, 16);
    assert.equal(cached.entries.filter(entry => /^pw01dud[0-9A-Za-z/]+$/.test(entry.profileCname || "")).length,item.profileCount);
    if(item.profileCount===16){
      assert.ok(cached.entries.every(entry=>entry.profileCnameSource==="JRA公式過去レース結果"),
        "cached profile IDs must retain their verified official-result provenance");
    }
  }

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("JRA historical page unavailable", { status:404 });
  try {
    const raceResponse = await worker.fetch(
      new Request("https://uma-preview.test/race?date=2026-12-13&venue=%E4%B8%AD%E5%B1%B1&no=11R"),
      {}
    );
    const racePayload = await raceResponse.json();
    assert.equal(raceResponse.status, 200);
    assert.equal(racePayload.ok, true);
    assert.equal(racePayload.data.raceId, "202606050411");
    assert.equal(racePayload.data.fieldSize, "16");
    assert.equal(racePayload.data.sourceName, "netkeiba保存データ");

    const entriesResponse = await worker.fetch(
      new Request("https://uma-preview.test/entries?date=2026-12-06&venue=%E4%B8%AD%E5%B1%B1&no=11R"),
      {}
    );
    const entriesPayload = await entriesResponse.json();
    assert.equal(entriesResponse.status, 200);
    assert.equal(entriesPayload.ok, true);
    assert.equal(entriesPayload.data.source, "netkeiba保存データ");
    assert.equal(entriesPayload.data.snapshot, true);
    assert.equal(entriesPayload.data.sourceFetchedAt, "2026-12-19T07:49:13.160Z");
    assert.equal(entriesPayload.data.entries.length, 16);
    assert.equal(entriesPayload.data.entries[0].name, "ロードフォアエース");
    assert.equal(entriesPayload.data.entries.filter(entry=>entry.profileCnameSource==="JRA公式過去レース結果").length,16,
      "all Dec 6 cached entries retain their verified official JRA profile links");
  } finally {
    globalThis.fetch = originalFetch;
  }
  console.log("Historical cache routes: 12/13 and 12/6 each return 16 unique runners after JRA lookup failure");
})().catch(error => { console.error(error); process.exitCode = 1; });
