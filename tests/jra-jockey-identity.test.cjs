const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

(async () => {
  const { parseJraRaceEntries, parseJraHorseProfile } =
    await import("../cloudflare-worker/src/index.js");

  const entryHtml = "<table><tr>" +
    "<td class=\"num\">1</td>" +
    "<td class=\"horse\"><div class=\"name\"><a href=\"/JRADB/accessU.html?CNAME=sj01ude002022105102/0D\">テストホース</a></div></td>" +
    "<td class=\"jockey\">牡4 56.0 kg <a href=\"#\" onclick=\"return doAction('/JRADB/accessK.html', 'sw04kmk015473/20');\">原</a></td>" +
    "<td class=\"waku\">1</td></tr></table>";
  const entry = parseJraRaceEntries(entryHtml, 1);
  assert.equal(entry.complete, true);
  assert.equal(entry.entries[0].jockey, "原");
  assert.equal(entry.entries[0].jockeyCname, "sw04kmk015473/20");

  const mobileProfileHtml = "<h2>競走馬情報テストホース</h2><h2>プロフィール</h2><table><tr>" +
    "<td>2026年12月06日 中山 11R テストレース 芝 1600m 良 16頭</td>" +
    "<td>2着 3人気 1:34.5 56.0 <a href=\"#\" onclick=\"return doAction('/JRADB/accessK.html', 'sw04kmk015473/20');\">原</a></td>" +
    "</tr></table>";
  const mobileProfile = parseJraHorseProfile(mobileProfileHtml);
  assert.equal(mobileProfile.runs.length, 1);
  assert.equal(mobileProfile.runs[0].jockey, "原");
  assert.equal(mobileProfile.runs[0].jockeyCname, "sw04kmk015473/20");

  const desktopProfileHtml = "<table><tr>" +
    "<td>2026年12月06日</td><td>中山</td><td>テストレース</td><td>芝1600m</td>" +
    "<td>良</td><td>16</td><td>3</td><td>2</td>" +
    "<td><a href=\"/JRADB/accessK.html?CNAME=sw04kmk015473/20\">原</a></td>" +
    "<td>56.0</td><td>500(+2)</td><td>1:34.5</td><td>34.5</td><td>勝馬</td>" +
    "</tr></table>";
  const desktopProfile = parseJraHorseProfile(desktopProfileHtml);
  assert.equal(desktopProfile.runs.length, 1);
  assert.equal(desktopProfile.runs[0].jockeyCname, "sw04kmk015473/20");

  const app = fs.readFileSync("app.js", "utf8");
  // Verify the official current-entry identity survives the real registration path,
  // and the official historical identity survives profile assignment to the horse.
  assert.ok(app.includes("jockeyCname:sameSourceJockey?row.jockeyCname:''"),
    "the current jockey CNAME must be retained only while the visible jockey value still matches the official source row");
  assert.ok(app.includes("if (sourceLabel === 'JRA公式') old.jockeyCname = entry.jockeyCname || ''"),
    "updating an existing horse from JRA must refresh the exact official jockey CNAME");
  assert.ok(app.includes("jockeyCname:sourceLabel==='JRA公式'?entry.jockeyCname:''"),
    "new JRA-imported horses must retain the exact official jockey CNAME; other sources must not invent it");
  assert.ok(app.includes("horse.jraPastRuns=profile.runs;"),
    "the historical JRA profile runs, including their jockey CNAMEs, must be assigned to the active horse");
  assert.ok(app.includes("const jockeyIdentityHorses=horses.filter(h=>String(h.jockeyCname||'').trim()).length"),
    "the UI identity coverage must count only stored official current jockey IDs");
  const rawScoreStart=app.indexOf("function rawScore(h){");
  const rawScoreEnd=app.indexOf("\\nfunction ",rawScoreStart+1);
  assert.ok(rawScoreStart>=0&&rawScoreEnd>rawScoreStart,"raw score function exists");
  assert.ok(!app.slice(rawScoreStart,rawScoreEnd).includes("jraJockeyCompatibility"),
    "jockey compatibility must remain reference-only and must not enter the UMA score");
  const start = app.indexOf("function jraJockeyCompatibility(h){");
  const end = app.indexOf("\nfunction jraBodyWeightHistory", start);
  assert.ok(start >= 0 && end > start, "jockey compatibility function exists");
  const context = {
    jraRunPerformance: () => 1,
    weightedRunAverage: runs => runs.length
  };
  vm.runInNewContext(app.slice(start, end), context);
  const history = [
    { jockey: "原", jockeyCname: "sw04kmk015473/20" },
    { jockey: "原", jockeyCname: "sw04kmk015473/20" },
    { jockey: "別騎手", jockeyCname: "sw04kmk000001/01" },
    { jockey: "別騎手", jockeyCname: "sw04kmk000001/01" }
  ];
  const exact = context.jraJockeyCompatibility({
    jockey: "原", jockeyCname: "sw04kmk015473/20", jraPastRuns: history
  });
  assert.equal(exact.matchedCount, 2);
  assert.equal(exact.comparisonCount, 2);
  assert.equal(exact.delta, 0);
  assert.equal(exact.identityVerified, true);

  const sameNameDifferentIdentity = context.jraJockeyCompatibility({
    jockey: "原", jockeyCname: "sw04kmk999999/99", jraPastRuns: history
  });
  assert.equal(sameNameDifferentIdentity.matchedCount, 0);
  assert.equal(sameNameDifferentIdentity.comparisonCount, 4);

  const noIdentity = context.jraJockeyCompatibility({
    jockey: "原", jraPastRuns: history
  });
  assert.equal(noIdentity.matchedCount, 0);
  assert.equal(noIdentity.comparisonCount, 0);
  assert.equal(noIdentity.identityVerified, false);

  console.log("PASS JRA jockey identity: current entries, mobile/desktop past runs, exact-ID comparison, no name guessing");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
