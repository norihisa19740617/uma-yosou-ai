const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("cloudflare-worker/src/index.js", "utf8");
const start = source.indexOf("function parseJraCornerPositionsForHorse(");
const end = source.indexOf("\nfunction parseJraRaceMargins(", start);
assert.ok(start >= 0 && end > start, "JRA corner-position parser must exist before the result-page parser");
const functionSource = source.slice(start, end).trim();
const parseJraCornerPositionsForHorse = vm.runInNewContext("(" + functionSource + ")");

const officialAsoCornerOrder = [
  "1コーナー 6,7,1,9(4,10)5,2,3(11,8)",
  "2コーナー 6,7(1,9)(4,10)5-2,3(11,8)",
  "3コーナー 6,7,9(1,4,5,10,8)(2,3)11",
  "4コーナー 6(7,9)(5,10,8)(1,3,11)(2,4)"
].join(" ");

assert.deepEqual(JSON.parse(JSON.stringify(parseJraCornerPositionsForHorse(officialAsoCornerOrder, 8))),
  { cornerNumbers: [1, 2, 3, 4], cornerPositions: [11, 11, 8, 6] },
  "メイショウズイウン（馬番8）のJRA公式通過順位は10-10-4-4");
assert.deepEqual(JSON.parse(JSON.stringify(parseJraCornerPositionsForHorse(officialAsoCornerOrder, 7))),
  { cornerNumbers: [1, 2, 3, 4], cornerPositions: [2, 2, 2, 2] },
  "モンブランミノル（馬番7）のJRA公式通過順位は2-2-2-2");
assert.deepEqual(JSON.parse(JSON.stringify(parseJraCornerPositionsForHorse(officialAsoCornerOrder, 11))),
  { cornerNumbers: [1, 2, 3, 4], cornerPositions: [10, 10, 11, 9] },
  "モックモック（馬番11）のJRA公式通過順位は10-10-11-7");

console.log("PASS JRA mobile corner parser: Aso Stakes official horse positions 8, 7, 11");


// Regression: a non-numeric/unrecognized margin must not discard independently
// available official corner positions from the same JRA mobile result row.
const jockeyParserStart = source.indexOf("function extractJraJockeyCname(");
const jockeyParserEnd = source.indexOf("\nfunction parseJraRaceEntries(", jockeyParserStart);
assert.ok(jockeyParserStart >= 0 && jockeyParserEnd > jockeyParserStart,
  "official JRA jockey CNAME extractor must exist");
const jockeySource = source.slice(jockeyParserStart,jockeyParserEnd).trim();
const marginParserStart = source.indexOf("function parseJraRaceMargins(");
const marginParserEnd = source.indexOf("\nasync function fetchJraRaceMargins(", marginParserStart);
assert.ok(marginParserStart >= 0 && marginParserEnd > marginParserStart,
  "JRA result-page parser must exist");
const parserContext = {
  jraCellText: value => String(value || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim(),
  jraMarginLengths: () => null,
  normalizeJraHorseName: value => String(value || "").replace(/[\s　]+/g, "")
};
vm.createContext(parserContext);
vm.runInContext(jockeySource + "\n" + functionSource + "\n" + source.slice(marginParserStart, marginParserEnd) +
  "\nthis.parseJraRaceMargins = parseJraRaceMargins;", parserContext);
const mobileResultFixture = `
<table>
<tr><td>1</td><td>7</td><td>7</td><td>モンブランミノル 1番人気 1:50.0 / 不明 / 35.5 510kg</td></tr>
<tr><td>2</td><td>8</td><td>8</td><td><a href="/JRADB/accessU.html?CNAME=sj01ude102022106394%2FBB">メイショウズイウン</a> <a href="/JRADB/accessK.html?CNAME=sw04kmk010666%2F20">騎手A</a> 2番人気 1:50.1 / 不明 / 35.6 500kg</td></tr>
<tr><td>除外</td><td>-</td><td>13</td><td>モンドプリューム 除外</td></tr>
</table>
<div>コーナー通過順位
1コーナー 7,8
2コーナー 7,8
3コーナー 7,8
4コーナー 7,8
払戻金</div>`;
const parsedMobile = parserContext.parseJraRaceMargins(mobileResultFixture);
const preservedHorse8 = parsedMobile.get("メイショウズイウン");
const preservedHorse7 = parsedMobile.get("モンブランミノル");
assert.deepEqual(JSON.parse(JSON.stringify(preservedHorse8.cornerPositions)), [2,2,2,2]);
assert.deepEqual(JSON.parse(JSON.stringify(preservedHorse7.cornerPositions)), [1,1,1,1]);
assert.equal(preservedHorse8.marginFetched, false);
assert.equal(preservedHorse8.paceFetched, true);
assert.equal(preservedHorse7.paceFetched, true);
assert.equal(preservedHorse8.fieldSize,2,"field size must count only actual starters from the official result table");
assert.equal(preservedHorse8.jockeyCname,"sw04kmk010666/20",
  "official result row must preserve the jockey's exact JRA CNAME rather than matching display names");
assert.equal(preservedHorse7.fieldSize,2);
const excludedHorse=parsedMobile.get("モンドプリューム");
assert.equal(excludedHorse.status,"除外");
assert.equal(excludedHorse.marginFetched,false);
assert.equal(excludedHorse.marginNotApplicable,true,
  "JRA official exclusion must be classified as non-applicable, not an unmatched/missing margin");
assert.equal(excludedHorse.fieldSize,2,"excluded runners must not inflate the official starter field size");

console.log("PASS JRA mobile result parser: pace positions survive unparseable margins and exclusions are classified separately");

// Full-field regression: 2026-11-08 みやこステークス official corner order.
// Expected positions are transcribed from the official result data.
const miyakoOfficialCornerOrder = [
  "1コーナー 8,10(2,3,11)15(1,6)13(5,12)16,4,14-7-9",
  "2コーナー (*8,10)(2,11)(3,15)(1,6)-13(5,12)-16,4,14-7-9",
  "3コーナー (*8,10)(3,11,15)6,1,13(2,5,12)16,4-(14,7)-9",
  "4コーナー (*8,10)(3,11)15(1,6)5,4(13,12)16,7,14-2,9"
].join(" ");
const miyakoExpectedPositions = {
  1:[7,7,7,6], 2:[3,3,9,15], 3:[4,5,3,3], 4:[13,13,13,9],
  5:[10,10,10,8], 6:[8,8,6,7], 7:[15,15,15,13], 8:[1,1,1,1],
  9:[16,16,16,16], 10:[2,2,2,2], 11:[5,4,4,4], 12:[11,11,11,11],
  13:[9,9,8,10], 14:[14,14,14,14], 15:[6,6,5,5], 16:[12,12,12,12]
};
for (const [horseNo, expected] of Object.entries(miyakoExpectedPositions)) {
  const parsed = parseJraCornerPositionsForHorse(miyakoOfficialCornerOrder, Number(horseNo));
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.cornerNumbers)), [1,2,3,4],
    "みやこステークス 馬番"+horseNo+"のコーナー番号");
  assert.deepEqual(JSON.parse(JSON.stringify(parsed.cornerPositions)), expected,
    "みやこステークス 馬番"+horseNo+"の公式通過順位");
};
console.log("PASS JRA corner parser: 2026-11-08 Miyako Stakes all 16 official horse positions");

// JRA's real mobile HTML inserts whitespace around nested inline elements.
// The parser must keep the parenthesized group intact, including the * marker.
const miyakoMobileWhitespace = [
  "1コーナー 8,10(2,3, 11 )15(1,6)13(5,12)16,4,14-7-9",
  "2コーナー (*8,10)(2, 11 )(3,15)(1,6)-13(5,12)-16,4,14-7-9",
  "3コーナー (*8,10)(3, 11 ,15)6,1,13(2,5,12)16,4-(14,7)-9",
  "4コーナー (*8,10)(3, 11 )15(1,6)5,4(13,12)16,7,14-2,9"
].join(" ");
assert.deepEqual(
  JSON.parse(JSON.stringify(parseJraCornerPositionsForHorse(miyakoMobileWhitespace, 3).cornerPositions)),
  [4,5,3,3],
  "JRA mobile inline whitespace must preserve horse 3 as 4-5-3-3"
);
console.log("PASS JRA corner parser: real mobile whitespace and * marker regression");



// Regression: the two-cell JRA mobile horse-profile layout must preserve
// official non-starter labels instead of silently converting them to null finish.
{
  const profileStart=source.indexOf("function parseJraHorseProfile(");
  const profileEnd=source.indexOf("\nfunction jraMarginLengths(",profileStart);
  assert.ok(profileStart>=0&&profileEnd>profileStart,"JRA horse-profile parser must exist");
  const identityHelperStart=source.indexOf("function extractJraJockeyCname(");
  const identityHelperEnd=source.indexOf("\nfunction parseJraRaceEntries(",identityHelperStart);
  assert.ok(identityHelperStart>=0&&identityHelperEnd>identityHelperStart,
    "JRA jockey identity helper must exist before the entry parser");
  const profileContext={
    jraCellText:value=>String(value||"").replace(/<[^>]*>/g," ").replace(/&nbsp;/g," ").replace(/\s+/g," ").trim(),
    classElementBlock:()=> ""
  };
  vm.createContext(profileContext);
  vm.runInContext(source.slice(identityHelperStart,identityHelperEnd)+"\n"+
    source.slice(profileStart,profileEnd)+"\nthis.parseJraHorseProfile=parseJraHorseProfile;",profileContext);
  const profileHtml='<h2>競走馬情報モンドプリューム</h2><table><tr>'+
    '<td>2026年9月12日 中山 ラジオ日本賞 <a href="/JRADB/accessS.html?CNAME=sw01sde1006202604031120260912/C5">レース</a> ダ 1200m 良 15頭</td>'+
    '<td>除外 57.0 武藤雅</td></tr></table>';
  const profile=profileContext.parseJraHorseProfile(profileHtml);
  assert.equal(profile.name,"モンドプリューム");
  assert.equal(profile.runs.length,1);
  assert.equal(profile.runs[0].finish,null);
  assert.equal(profile.runs[0].finishText,"除外");
  assert.equal(profile.runs[0].nonStarter,true);
  console.log("PASS JRA mobile horse-profile parser: exclusion status retained separately from numeric finish");
}

// Equipment icon alt text must not be included in the matched horse name.
{
  const equipmentFixture = '<table><tr><td>1</td><td>1</td><td>1</td><td><img src="blink.gif" alt="ブリンカー"> <a href="/JRADB/accessU.html?CNAME=pw01dud102020100061/91">オオタニズスマイル</a> 10番人気 1:54.2 (１ 1/4) / 38.1 466kg(-2)</td></tr></table><div>コーナー通過順位 1コーナー 12(10,11,13)5,3(4,7,9)(2,6,8)-1 2コーナー 12(10,11)13(3,5)(4,9)7(2,6)-8,1 3コーナー 6,7,9(1,4,5,10,8)(2,3)11 4コーナー 6(7,9)(5,10,8)(1,3,11)(2,4) 払戻金</div>';
  const equipmentParsed = parserContext.parseJraRaceMargins(equipmentFixture);
  assert.ok(equipmentParsed.has("オオタニズスマイル"), "official horse-profile anchor text must be used as the horse name");
  assert.equal(equipmentParsed.has("ブリンカー オオタニズスマイル"), false, "equipment image alt text must not contaminate the horse name");
  assert.equal(equipmentParsed.get("オオタニズスマイル").last3F, 38.1);
  assert.equal(equipmentParsed.get("オオタニズスマイル").horseNo, 1);
  console.log("PASS JRA mobile result parser: equipment image alt text excluded from horse-name matching");
}
/* Regression: JRA result rows show a dead-heat margin as "(同着)".
   The parentheses are part of the official display and must not make the
   margin parser return null. */
{
  const marginStart=source.indexOf("function jraMarginLengths(");
  const marginEnd=source.indexOf("\nfunction jraCellText(",marginStart);
  assert.ok(marginStart>=0&&marginEnd>marginStart,"JRA margin-length parser must exist");
  const jraMarginLengths=vm.runInNewContext("("+source.slice(marginStart,marginEnd).trim()+")");
  assert.equal(jraMarginLengths("(同着)"),0);
  assert.equal(jraMarginLengths("同着"),0);
  assert.equal(jraMarginLengths("(アタマ)"),0.2);
  assert.equal(jraMarginLengths("1/2"),0.5);
  console.log("PASS JRA margin parser: parenthesized dead-heat and standard margins");
}
