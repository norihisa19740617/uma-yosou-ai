const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const worker = fs.readFileSync("cloudflare-worker/src/index.js", "utf8");
const app = fs.readFileSync("app.js", "utf8");

function sliceBetween(source, startText, endText) {
  const start = source.indexOf(startText);
  const end = source.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, "source block exists: " + startText);
  return source.slice(start, end).trim();
}

const workerContext = vm.createContext({ TextDecoder, URL, console });
const workerFunctions = [
  sliceBetween(worker, "function classElementBlock(", "\nfunction parseJraRaceEntries("),
  sliceBetween(worker, "function jraMarginLengths(", "\nfunction jraCellText("),
  sliceBetween(worker, "function jraCellText(", "\nfunction parseJraRaceProfileCnames("),
  sliceBetween(worker, "function parseJraHorseProfile(", "\nfunction jraMarginLengths("),
  sliceBetween(worker, "function parseJraCornerPositionsForHorse(", "\nfunction parseJraRaceMargins("),
  sliceBetween(worker, "function parseJraRaceMargins(", "\nasync function fetchJraRaceMargins("),
  sliceBetween(worker, "function normalizeJraHorseName(", "\nasync function enrichJraHorseMargins(")
].join("\n\n");
vm.runInContext(workerFunctions, workerContext);

const horses = [
  ["11","ロードクロンヌ","sj01ude102021100169/42"],
  ["8","テスティモーネ","sj01ude102022103686/57"],
  ["3","パシアンジャン","sj01ude102021104503/B0"],
  ["5","ヴァルツァーシャル","sj01ude102019102437/92"],
  ["10","ムルソー","sj01ude102021103020/93"],
  ["4","ビービークローサー","sj01ude102023100547/18"],
  ["1","トリポリタニア","sj01ude102022104928/5F"],
  ["15","ショウナンバンライ","sj01ude102023107036/29"],
  ["12","サイモンザナドゥ","sj01ude102020104497/4F"],
  ["7","マイノワール","sj01ude102021104411/A9"],
  ["14","ルシュヴァルドール","sj01ude102021105630/A7"],
  ["9","ラムジェット","sj01ude102021106640/A6"],
  ["6","シゲルショウグン","sj01ude102020101694/8B"],
  ["13","レヴォントゥレット","sj01ude102021103717/FF"],
  ["16","シリウスコルト","sj01ude102021104094/BE"],
  ["2","バスタードサフラン","sj01ude102021106610/76"]
];

const expectedMiyako = {
  1:[7,7,7,6], 2:[3,3,9,15], 3:[4,5,3,3], 4:[13,13,13,9],
  5:[10,10,10,8], 6:[8,8,6,7], 7:[15,15,15,13], 8:[1,1,1,1],
  9:[16,16,16,16], 10:[2,2,2,2], 11:[5,4,4,4], 12:[11,11,11,11],
  13:[9,9,8,10], 14:[14,14,14,14], 15:[6,6,5,5], 16:[12,12,12,12]
};
const targetResultCname = "sw01sde1008202605021120261108/6B";
const headers = {
  "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
  "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language":"ja,en-US;q=0.9,en;q=0.8"
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function fetchJraPage(cname, profile) {
  const base = cname.startsWith("sj01ude") || cname.startsWith("sw01sde")
    ? "https://sp.jra.jp" : "https://www.jra.go.jp";
  const path = profile ? "/JRADB/accessU.html?CNAME=" : "/JRADB/accessS.html?CNAME=";
  let last = "";
  for (let attempt=0; attempt<4; attempt++) {
    try {
      if (attempt) await wait(1000 * attempt);
      const response = await fetch(base + path + encodeURIComponent(cname), {
        headers, redirect:"follow"
      });
      if (!response.ok) { last = "HTTP " + response.status; continue; }
      const html = new TextDecoder("shift_jis").decode(await response.arrayBuffer());
      if (html.length < 1000) { last = "short HTML " + html.length; continue; }
      return html;
    } catch (error) { last = String(error.message || error); }
  }
  throw new Error(cname + ": " + last);
}

(async () => {
  // First verify the parser against the real JRA official Miyako result page.
  const targetHtml = await fetchJraPage(targetResultCname, false);
  const targetRows = workerContext.parseJraRaceMargins(targetHtml);
  const byHorseNo = new Map();
  for (const value of new Set(targetRows.values())) {
    if (value.horseNo) byHorseNo.set(Number(value.horseNo), value);
  }
  assert.equal(byHorseNo.size, 16, "official Miyako result must parse all 16 runners");
  for (const [no, expected] of Object.entries(expectedMiyako)) {
    const row = byHorseNo.get(Number(no));
    assert.ok(row, "official result row exists for horse " + no);
    if (Number(no) === 3) console.log("DEBUG HORSE 3 " + JSON.stringify({horseNo:row.horseNo,cornerNumbers:row.cornerNumbers,cornerPositions:row.cornerPositions,cornerOrderText:row.cornerOrderText}));
    assert.deepEqual(Array.from(row.cornerPositions || []), expected,
      "official corner positions for Miyako horse " + no);
    assert.equal(row.paceFetched, true, "pace data flag for horse " + no);
  }
  console.log("PASS real JRA official Miyako result HTML: 16/16 horses and all four corners");

  // Load each runner's official JRA profile, excluding the target race itself to
  // prevent look-ahead leakage. Use only prior races dated before 2026-11-08.
  const profiles = [];
  for (let i=0; i<horses.length; i+=4) {
    const batch = horses.slice(i,i+4);
    const fetched = await Promise.all(batch.map(async horse => {
      const html = await fetchJraPage(horse[2], true);
      const parsed = workerContext.parseJraHorseProfile(html);
      assert.equal(workerContext.normalizeJraHorseName(parsed.name), workerContext.normalizeJraHorseName(horse[1]),
        "profile identity matches horse " + horse[0]);
      const priorRuns = parsed.runs.filter(run => {
        const m = String(run.date || "").match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
        if (!m) return false;
        const key = Number(m[1])*10000 + Number(m[2])*100 + Number(m[3]);
        return key < 20261108 && /^((pw|sw)01sde)[0-9A-Za-z/]+$/.test(run.raceCname || "");
      }).slice(0,5);
      return { no:horse[0], name:horse[1], runs:priorRuns };
    }));
    profiles.push(...fetched);
    await wait(800);
  }
  const raceCnames = [...new Set(profiles.flatMap(profile => profile.runs.map(run => run.raceCname)))];
  assert.ok(raceCnames.length > 0, "prior race result links must be extracted from official profiles");
  console.log("Official JRA profiles: " + profiles.length + "/16; unique prior result pages: " + raceCnames.length);

  const resultPages = new Map();
  const failures = [];
  for (let i=0; i<raceCnames.length; i++) {
    const cname = raceCnames[i];
    try {
      const html = await fetchJraPage(cname, false);
      const rows = workerContext.parseJraRaceMargins(html);
      if (!rows.size) throw new Error("result table parser returned no rows");
      resultPages.set(cname, rows);
    } catch (error) {
      failures.push({cname, error:String(error.message || error)});
    }
    if (i+1<raceCnames.length) await wait(900);
  }

  const appContext = vm.createContext({
    horses:[],
    Math, Number, Object, Array,
    rawAbility:() => 10,
    effectiveHistoryField:() => 0,
    classAdjustment:() => 0,
    effectiveDraw:() => 5,
    ratingPoints:() => null
  });
  const appFunctions = [
    sliceBetween(app, "function firstRecordedCornerRate(", "\nfunction styleFromPositionRate("),
    sliceBetween(app, "function styleFromPositionRate(", "\nfunction historicalStyleProfile("),
    sliceBetween(app, "function historicalStyleProfile(", "\nfunction inferredRunningStyle("),
    sliceBetween(app, "function paceImpact(", "\nfunction impactText("),
    sliceBetween(app, "function paceCoverage(", "\nfunction expectedStyleCounts("),
    sliceBetween(app, "function expectedStyleCounts(", "\nfunction currentScenario("),
    sliceBetween(app, "function currentScenario(", "\nfunction paceAdjustment("),
    sliceBetween(app, "function paceAdjustment(", "\nfunction effectivePace("),
    sliceBetween(app, "function effectivePace(", "\nfunction currentTrackData("),
    sliceBetween(app, "function rawScore(", "\nfunction ratingPoints("),
    sliceBetween(app, "function score(", "\nfunction styleLabel(")
  ].join("\n\n");
  vm.runInContext(appFunctions, appContext);

  const horseObjects = profiles.map(profile => {
    const enriched = profile.runs.map(run => {
      const rows = resultPages.get(run.raceCname);
      if (!rows) return run;
      const key = workerContext.normalizeJraHorseName(profile.name);
      let result = rows.get(key);
      if (!result) {
        for (const [name, value] of rows.entries()) {
          if (workerContext.normalizeJraHorseName(name) === key) { result = value; break; }
        }
      }
      return result ? {...run, ...result} : run;
    });
    return {no:profile.no, name:profile.name, pace:5, jraPastRuns:enriched};
  });
  appContext.horses = horseObjects;
  const coverage = appContext.paceCoverage();
  const scenario = appContext.currentScenario();
  let scoreChecks = 0;
  let styleCount = 0;
  const summary = [];
  for (const horse of horseObjects) {
    const style = appContext.historicalStyleProfile(horse);
    if (style && style.source === "JRA過去走") styleCount++;
    const adjustment = appContext.paceAdjustment(horse);
    const score = appContext.score(horse);
    const expected = 15 + 5 + adjustment;
    assert.ok(Math.abs(score - expected) < 1e-9,
      "final score includes pace adjustment for horse " + horse.no);
    scoreChecks++;
    summary.push({
      no:horse.no, name:horse.name,
      paceRuns:horse.jraPastRuns.filter(run=>run.paceFetched===true).length,
      styleRuns:style?.count || 0,
      style:style ? Object.entries(style.rates).filter(([,v])=>v>0).map(([k,v])=>k+":"+Math.round(v*100)+"%").join(",") : "unconfirmed",
      paceAdjustment:Number(adjustment.toFixed(3))
    });
  }
  console.log("Prior result pages parsed: " + resultPages.size + "/" + raceCnames.length +
    "; failures: " + failures.length);
  console.log("Historical JRA style profiles: " + styleCount + "/16; pace coverage: " +
    coverage.known + "/" + coverage.total + " (" + Math.round(coverage.ratio*100) + "%)");
  console.log("Scenario: " + scenario + "; final score pipeline checks: " + scoreChecks + "/16");
  console.log(JSON.stringify(summary));
  if (failures.length) console.log("FETCH_FAILURES " + JSON.stringify(failures.slice(0,8)));
  if (coverage.ratio < 0.5 || styleCount < 8) {
    throw new Error("Not enough official prior-run corner data to activate pace scoring for the 16-horse field.");
  }
  assert.equal(scoreChecks,16);

  // Exercise the app's actual localStorage read/write helpers with the 16 enriched
  // runners, then create a fresh app context to simulate reload/rehydration.
  const storage = {};
  const localStorage = {
    getItem(key) { return Object.prototype.hasOwnProperty.call(storage,key) ? storage[key] : null; },
    setItem(key,value) { storage[key] = String(value); }
  };
  const storageSource = [
    sliceBetween(app, "function readStoredJson(", "\nfunction readTrackStore("),
    "let horses=(()=>{const value=readStoredJson('uma_horses',[]);return Array.isArray(value)?value:[];})();",
    sliceBetween(app, "function persist()", "\nfunction esc(")
  ].join("\n\n");
  const saveContext = vm.createContext({localStorage, render(){}, __testHorses:horseObjects});
  vm.runInContext(storageSource, saveContext);
  vm.runInContext("horses = __testHorses; persist()", saveContext);
  assert.ok(storage.uma_horses, "app persist writes uma_horses");
  const reloadContext = vm.createContext({localStorage});
  vm.runInContext(storageSource, reloadContext);
  const restored = JSON.parse(vm.runInContext("JSON.stringify(horses)", reloadContext));
  assert.equal(restored.length,16,"reload restores all 16 horses");
  for (const original of horseObjects) {
    const after = restored.find(h=>h.no===original.no);
    assert.ok(after,"horse restored: "+original.no);
    assert.equal(JSON.stringify(after.jraPastRuns.map(run=>run.cornerPositions)),
      JSON.stringify(original.jraPastRuns.map(run=>run.cornerPositions)),
      "corner history survives reload for horse "+original.no);
    assert.equal(after.jraPastRuns.filter(run=>run.paceFetched===true).length,
      original.jraPastRuns.filter(run=>run.paceFetched===true).length,
      "paceFetched flags survive reload for horse "+original.no);
  }
  const fetchFunction = sliceBetween(app, "async function fetchJraHorseProfiles()", "\n$('fetchJraProfiles')");
  assert.ok(fetchFunction.includes("persist();"), "profile-fetch flow calls app persist after enrichment");
  assert.ok(fetchFunction.includes("localStorage.setItem(raceCacheKey"), "profile-fetch flow saves official race-result cache");
  assert.ok(fetchFunction.includes("saveMarginArchive([...archiveMap.values()])"), "profile-fetch flow saves enriched history archive");
  console.log("PASS app localStorage round-trip: 16/16 horses retain JRA corner history and paceFetched after reload");
  console.log("PASS app fetch flow calls persist and saves official result cache/history archive");
  console.log("PASS Miyako 16-horse official prior-run -> style profile -> pace scenario -> final score integration");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
