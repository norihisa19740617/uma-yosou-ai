const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("cloudflare-worker/src/index.js", "utf8");

// Legacy JRA pages used ddd; the live selector now also returns drl event-selection CNAMEs.
const eventSelectionCname = "sw01ddd1006202605041120261213/5F";
const legacyEventSelectionCname = "pw01ddd1006202605041120261213/5F";
const currentDrlEventCname = "pw01drl00062026050720261226/2C";
const currentDrlHanshinCname = "sw01drl00092026050720261226/0A";
const drlEventPattern = /^(?:sw|pw)01drl(\d{4})\d{8}(\d{8})\//;
const eventPattern = /^(?:sw|pw)01ddd\d{2}(\d{2})\d{4}\d{2}\d{2}\d{2}(\d{8})\//;
const currentRaceCname = "sw01dde0106202605041120261213/46";
const legacyRaceCname = "pw01dde0106202605041120261213/46";
const racePattern = /^(?:sw|pw)01dde\d{2}\d{2}\d{4}\d{2}\d{2}(\d{2})\d{8}\//;

for (const cname of [eventSelectionCname, legacyEventSelectionCname]) {
  const match = cname.match(eventPattern);
  assert.equal(match?.[1], "06");
  assert.equal(match?.[2], "20261213");
}
assert.equal(currentRaceCname.match(racePattern)?.[1], "11");
assert.equal(legacyRaceCname.match(racePattern)?.[1], "11");
for (const [cname, venue, date] of [
  [currentDrlEventCname, "06", "20261226"],
  [currentDrlHanshinCname, "09", "20261226"]
]) {
  const match = cname.match(drlEventPattern);
  assert.equal(match?.[1].slice(-2), venue);
  assert.equal(match?.[2], date);
}
assert.ok(source.includes('postJraDb("sw01dli00/F3")') && source.includes("sw01dli00\\/80"),
  "official mobile menu must follow the discovered sw01dli00/80 CNAME after the first selector POST");
const implementationPatternSource = source.match(/cname\.match\((\/\^.*?01ddd.*?\/)\)/)?.[1];
assert.ok(implementationPatternSource, "JRA detailed-runner CNAME pattern must exist in the implementation");
const implementationPattern = new RegExp(implementationPatternSource.slice(1, -1));
for (const cname of [eventSelectionCname, legacyEventSelectionCname]) {
  const implementationMatch = cname.match(implementationPattern);
  assert.equal(implementationMatch?.[1], "06");
  assert.equal(implementationMatch?.[2], "11");
  assert.equal(implementationMatch?.[3], "20261213");
}
const currentMobileCardCname = "sw01dde0106202605081120261227/60";
const mobileCardPattern = /^(?:sw|pw)01dde\d{2}(\d{2})\d{4}\d{2}\d{2}(\d{2})(\d{8})\//;
const mobileCardMatch = currentMobileCardCname.match(mobileCardPattern);
assert.equal(mobileCardMatch?.[1], "06");
assert.equal(mobileCardMatch?.[2], "11");
assert.equal(mobileCardMatch?.[3], "20261227");
assert.ok(source.includes('postJraDb("sw01dli00/F3")') && source.includes("sw01dli00\\/80"),
  "official mobile menu must follow the discovered sw01dli00/80 CNAME after the first selector POST");
assert.ok(source.includes("01dde") && source.includes("01ddd"),
  "race-card and detailed-runner CNAMEs must both be parsed");
assert.match(source, /CNAME=\(\?:sw\|pw\)01dde/i);
assert.ok(source.includes(String.raw`01d(?:dd|rl)`),
  "JRA selector CNAME extraction must accept both ddd and drl");
assert.ok(source.includes(String.raw`01drl(\d{4})\d{8}(\d{8})`),
  "live JRA drl meeting CNAME date and venue pattern must be implemented");
assert.ok(source.includes('cname.includes("01drl")') && source.includes("eventMatch[1].slice(-2)"),
  "drl four-digit venue key must be normalized to the two-digit JRA venue code");

console.log("JRA event-selection and race-card CNAME formats: OK");


// JRA detailed race cards can link either desktop pw01dud or mobile sj01ude
// horse-profile CNAMEs. Both must survive race-entry parsing for profile import.
const entryParserStart = source.indexOf("function parseJraRaceEntries(");
const entryParserEnd = source.indexOf("\nfunction netkeibaClassText(", entryParserStart);
assert.ok(entryParserStart >= 0 && entryParserEnd > entryParserStart,
  "JRA race-entry parser must exist");
const entryContext = {
  htmlText: value => String(value || "").replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim(),
  classElementBlock: (block, tag, className) => {
    const pattern = new RegExp("<" + tag + "\\b([^>]*)>([\\s\\S]*?)<\\/" + tag + ">", "gi");
    const classPattern = new RegExp("\\bclass=[\\\"'][^\\\"']*\\b" + className + "\\b[^\\\"']*[\\\"']", "i");
    for (const match of String(block || "").matchAll(pattern)) {
      if (classPattern.test(match[1])) return match[0];
    }
    return "";
  }
};
entryContext.classCellText = (row, className) => {
  const block = entryContext.classElementBlock(row, "td", className);
  return entryContext.htmlText(block);
};
const identityHelperStart=source.indexOf("function extractJraJockeyCname(");
const identityHelperEnd=source.indexOf("\nfunction parseJraRaceEntries(",identityHelperStart);
assert.ok(identityHelperStart>=0&&identityHelperEnd>identityHelperStart,
  "JRA jockey identity helper must exist before the entry parser");
vm.createContext(entryContext);
vm.runInContext(source.slice(identityHelperStart,identityHelperEnd)+"\n"+
  source.slice(entryParserStart, entryParserEnd) +
  "\nthis.parseJraRaceEntries = parseJraRaceEntries;", entryContext);
const profileEntryFixture =
  '<table>' +
  '<tr><td class="num">1</td><td class="waku"><img alt="3"></td><td class="horse"><div class="name"><a href="/JRADB/accessU.html?CNAME=sj01ude102021103717/FF">モバイル形式馬</a></div></td><td class="jockey">牡 5 57.0 川田将雅</td></tr>' +
  '<tr><td class="num">2</td><td class="waku"><img alt="4"></td><td class="horse"><div class="name"><a href="/JRADB/accessU.html?CNAME=pw01dud102020100061/78">デスクトップ形式馬</a></div></td><td class="jockey">牡 4 56.0 坂井瑠星</td></tr>' +
  '</table>';
const parsedProfileEntries = entryContext.parseJraRaceEntries(profileEntryFixture, 2);
assert.equal(parsedProfileEntries.complete, true);
assert.equal(parsedProfileEntries.entries[0].profileCname, "sj01ude102021103717/FF",
  "mobile JRA profile CNAME must be retained");
assert.equal(parsedProfileEntries.entries[1].profileCname, "pw01dud102020100061/78",
  "desktop JRA profile CNAME must remain supported");
console.log("PASS JRA race-entry parser: desktop and mobile horse profile CNAMEs are retained");

// When historical entries fall back to netkeiba, attach JRA profile links
// only when both horse number and normalized horse name agree.
const mergeStart = source.indexOf("function attachJraProfileCnames(");
const mergeEnd = source.indexOf("\nasync function getRaceEntries(", mergeStart);
assert.ok(mergeStart >= 0 && mergeEnd > mergeStart,
  "historical JRA profile-link merge helper must exist");
const mergeContext = {
  normalizeJraHorseName: value => String(value || "").normalize("NFKC").replace(/\s/g, "")
};
vm.createContext(mergeContext);
vm.runInContext(source.slice(mergeStart, mergeEnd) +
  "\nthis.attachJraProfileCnames = attachJraProfileCnames;", mergeContext);
const mergedHistoricalEntries = mergeContext.attachJraProfileCnames([
  { no:"1", name:"照合成功馬", profileCname:"" },
  { no:"2", name:"別の馬名", profileCname:"" },
  { no:"3", name:"全角　スペース馬", profileCname:"" }
], [
  { no:"1", name:"照合成功馬", profileCname:"sj01ude102021103717/FF" },
  { no:"2", name:"一致しない馬", profileCname:"pw01dud102020100061/78" },
  { no:"3", name:"全角 スペース馬", profileCname:"pw01dud102020100061/79" }
]);
assert.equal(mergedHistoricalEntries[0].profileCname, "sj01ude102021103717/FF");
assert.equal(mergedHistoricalEntries[0].profileCnameSource, "JRA公式詳細出馬表");
assert.equal(mergedHistoricalEntries[1].profileCname, "",
  "mismatched horse names must never receive another horse's profile link");
assert.equal(mergedHistoricalEntries[2].profileCname, "pw01dud102020100061/79",
  "normalized full-width spaces may be matched safely");
console.log("PASS historical netkeiba entries: JRA profile links attach only on horse-number and name match");


// Historical dates are routed using Japan local date, not the current JRA meeting selector.
{
  const helperStart=source.indexOf("function jstDateKey(");
  const helperEnd=source.indexOf("\nasync function getRaceInfo(",helperStart);
  assert.ok(helperStart>=0&&helperEnd>helperStart,"JST historical-date helpers must exist");
  const context={};
  vm.createContext(context);
  vm.runInContext(source.slice(helperStart,helperEnd)+"\nthis.jstDateKey=jstDateKey;this.isPastRaceDate=isPastRaceDate;",context);
  assert.equal(context.jstDateKey(new Date("2026-12-23T15:30:00.000Z")),"2026-12-24");
  assert.equal(context.isPastRaceDate("2026-12-13",new Date("2026-12-24T03:00:00.000Z")),true);
  assert.equal(context.isPastRaceDate("2026-12-24",new Date("2026-12-24T03:00:00.000Z")),false);
  assert.equal(context.isPastRaceDate("2026-12-26",new Date("2026-12-24T03:00:00.000Z")),false);
  assert.equal(context.isPastRaceDate("invalid",new Date("2026-12-24T03:00:00.000Z")),false);
  const entriesStart=source.indexOf("async function getRaceEntries(");
  const entriesEnd=source.indexOf("\nfunction ",entriesStart);
  const entriesBlock=source.slice(entriesStart,entriesEnd);
  assert.ok(entriesBlock.indexOf("if (isPastRaceDate(date))")<entriesBlock.indexOf("const race = await getRaceInfo(date, venue, raceNo)"));
  const raceRoute=source.slice(source.indexOf('if (url.pathname === "/race")'));
  assert.ok(raceRoute.indexOf("if (isPastRaceDate(date))")<raceRoute.indexOf("data = await getRaceInfo(date, venue, raceNo)"));
}
console.log("PASS historical race routing: JST past dates bypass the current JRA selector.");


// JRA race-result CNAMEs use the results domain, not the meeting-selector host.
{
  const helperStart=source.indexOf("function jraRaceResultBases(");
  const helperEnd=source.indexOf("\n}",helperStart)+2;
  assert.ok(helperStart>=0&&helperEnd>helperStart,"JRA race-result host resolver must exist");
  const context={JRA_RESULT_BASE:"https://jra.jp",JRA_BASE:"https://www.jra.go.jp"};
  vm.createContext(context);
  vm.runInContext(source.slice(helperStart,source.indexOf("\nconst VENUES",helperStart))+"\nthis.jraRaceResultBase=jraRaceResultBase;this.jraRaceResultBases=jraRaceResultBases;this.jraRaceResultTargets=jraRaceResultTargets;",context);
  assert.equal(context.jraRaceResultBase("pw01sde1009202601071120260314/E7"),"https://jra.jp");
  assert.equal(context.jraRaceResultBase("sw01sde1006202603081020260419/E2"),"https://app.jra.jp");
  assert.deepEqual(Array.from(context.jraRaceResultBases("sw01sde1006202603081020260419/E2")),["https://app.jra.jp","https://sp.jra.jp","https://jra.jp","https://www.jra.go.jp"]);
  assert.deepEqual(Array.from(context.jraRaceResultBases("pw01sde1009202601071120260314/E7")),["https://jra.jp","https://www.jra.go.jp"]);
  assert.equal(context.jraRaceResultBase(""),"https://jra.jp");
  const mobileCname="sw01sde0106202605041120261213/02";
  const mobileTargets=Array.from(context.jraRaceResultTargets(mobileCname));
  assert.deepEqual(mobileTargets.map(item=>item.cname),[mobileCname,mobileCname,mobileCname,mobileCname,"pw01sde0106202605041120261213/75","pw01sde0106202605041120261213/75"]);
  assert.equal(mobileTargets[0].base,"https://app.jra.jp");
  const desktopCname="pw01sde0106202605041120261213/75";
  const desktopTargets=Array.from(context.jraRaceResultTargets(desktopCname));
  assert.deepEqual(desktopTargets.map(item=>item.cname),[mobileCname,mobileCname,mobileCname,mobileCname,desktopCname,desktopCname]);
  assert.equal(desktopTargets[0].base,"https://app.jra.jp");
  const unknownDesktop="pw01sde0106202605041020261213/C0";
  const unknownTargets=Array.from(context.jraRaceResultTargets(unknownDesktop));
  assert.deepEqual(unknownTargets.map(item=>item.cname),[unknownDesktop,unknownDesktop],
    "unverified PC CNAMEs must never be converted by prefix substitution");
  assert.equal(unknownTargets[0].base,"https://jra.jp");
  assert.ok(source.includes("JRA_RESULT_CNAME_ALTERNATES"),"only independently verified result CNAME aliases may be mapped");
  assert.ok(source.includes("for(const target of jraRaceResultTargets(cname))"),"margin fetch must use the verified exact result CNAME and host order");
  assert.ok(source.includes("for(const target of jraRaceResultTargets(raceCname))"),"race-field fetch must use the verified exact result CNAME and host order");
  assert.ok(source.includes("const profileBases=jraProfileBases(candidate);"),"JRA profile retrieval must use the tested source-priority resolver");
  assert.ok(source.includes('["https://app.jra.jp","https://sp.jra.jp",JRA_RESULT_BASE,JRA_BASE]'),"official smartphone app host must precede smartphone and PC fallbacks");
  assert.ok(source.includes("sw/pw CNAMEs have different check digits"),"PC-to-smartphone CNAME prefix substitution must remain prohibited");
  assert.ok(source.includes("for(const raceBase of jraRaceResultBases(raceCname))"),"payout fetch must use the result host resolver");
  const oddsStart=source.indexOf("async function postJraOdds(cname)");
  const oddsEnd=source.indexOf("\nfunction parseJraTrifectaOdds",oddsStart);
  const oddsBlock=source.slice(oddsStart,oddsEnd);
  assert.ok(oddsBlock.includes('"Referer":JRA_BASE+"/"'),"odds POST must retain its own odds host referer");
  const payoutStart=source.indexOf("async function getJraTrifectaResult(raceCname)");
  const payoutEnd=source.indexOf("\nasync function getJraTrifectaOdds",payoutStart);
  const payoutBlock=source.slice(payoutStart,payoutEnd);
  assert.ok(payoutBlock.includes('"Referer":raceBase+"/"'),"payout result must use the result host referer");
}
console.log("PASS JRA result host routing: app.jra.jp for sw, jra.jp for pw, exact CNAME preserved");
