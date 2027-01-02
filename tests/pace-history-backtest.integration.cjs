(async () => {
const assert = require("node:assert/strict");

const worker = "https://uma-baba-api.norihisa-19740617.workers.dev";

// Retry only transient gateway/rate-limit responses from the data Worker.
// Persistent failures remain hard failures; missing race data is never inferred.
const fetchTransientRetry = async (url, options = {}, label = "Worker request") => {
  const delays = [0, 10000, 30000, 60000];
  let lastResponse = null;
  let lastError = null;
  for (let attempt = 0; attempt < delays.length; attempt++) {
    if (delays[attempt]) await new Promise(resolve => setTimeout(resolve, delays[attempt]));
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(90000) });
      if (![429, 502, 503, 504].includes(response.status)) return response;
      lastResponse = response;
      lastError = null;
    } catch (error) {
      lastError = error;
      lastResponse = null;
    }
  }
  if (lastResponse) return lastResponse;
  throw new Error(label + " failed after transient retries: " + String(lastError));
};
const profileCnames = [
  "pw01dud002019102437/36",
  "pw01dud002022106942/4F",
  "pw01dud002021102729/AA",
  "pw01dud002023101134/7E",
  "pw01dud002023107043/84",
  "pw01dud002021101259/F6",
  "pw01dud002021106640/4A",
  "pw01dud002020101874/71",
  "pw01dud002019103879/0F",
  "pw01dud002021100169/E6",
  "pw01dud002021105615/6A",
  "pw01dud002019102383/89",
  "pw01dud002021105700/4C",
  "pw01dud002019100630/95",
  "pw01dud002022100994/EB",
  "pw01dud002021103020/37"
];

// Add all 16 runners from the 2026-11-08 Miyako Stakes as an independent full-field cohort.
// These profile links were individually resolved from official JRA horse pages.
const additionalProfileCnames = [
  "pw01dud102021100169/CD",
  "pw01dud102022103686/E2",
  "pw01dud102021104503/3B",
  "pw01dud102019102437/1D",
  "pw01dud102021103020/1E",
  "pw01dud102023100547/A3",
  "pw01dud102022104928/EA",
  "pw01dud102023107036/B4",
  "pw01dud102020104497/DA",
  "pw01dud102021104411/34",
  "pw01dud102021105630/32",
  "pw01dud102021106640/31",
  "sj01ude102021106640/A6", // ラムジェット: official JRA mobile profile alias (app.jra.jp)
  "sj01ude002021106640/BF", // ラムジェット: official JRA mobile profile alias (sp.jra.jp)
  "pw01dud102020101694/16",
  "pw01dud102021103717/8A",
  "pw01dud102021104094/49",
  "pw01dud102021106610/01",
  "pw01dud002021106610/1A", // バスタードサフラン: verified JRA profile CNAME
  "pw01dud002023107036/CD", // ショウナンバンライ: alternate official JRA profile CNAME
  "pw01dud002022103686/FB", // テスティモーネ: alternate desktop JRA profile CNAME
  "sj01ude002022103686/70" // テスティモーネ: alternate mobile JRA profile CNAME
];
const miyakoRaceCname = "pw01sde1008202605021120261108/DE";
// Resolve all 16 Miyako runners from the official JRA result-page horse links.
// Do not rely on the manually maintained profile-CNAME list: profile aliases can change.
const miyakoFieldResponse = await fetchTransientRetry(worker + "/race-field-profiles?" +
  new URLSearchParams({cname:miyakoRaceCname}), {}, "JRA Miyako field-profile lookup");
if (!miyakoFieldResponse.ok) throw new Error("JRA Miyako field-profile lookup HTTP " + miyakoFieldResponse.status);
const miyakoFieldPayload = await miyakoFieldResponse.json();
if (!miyakoFieldPayload.ok || miyakoFieldPayload.data?.entrantCount !== 16 ||
    miyakoFieldPayload.data?.profileCnames?.length !== 16) {
  throw new Error("JRA Miyako official result page did not resolve all 16 profile links: " +
    JSON.stringify(miyakoFieldPayload));
}
const heianRaceCnames = [
  "pw01sde1008202603091120260523/78",
  "sw01sde0108202603091120260523/26" // JRA公式スマホ結果ページで確認した同一レースの別CNAME
];
// Resolve the 2026 Heian Stakes' complete field directly from official JRA
// result-page horse links. [RUN_PACE_BACKTEST] Try the official smartphone result page if the PC
// result-page route is unavailable; accept only a verified 16-runner field.
let heianFieldPayload = null;
let heianRaceCname = null;
const heianFieldFailures = [];
for (const cname of heianRaceCnames) {
  const response = await fetchTransientRetry(worker + "/race-field-profiles?" +
    new URLSearchParams({cname}), {}, "JRA Heian field-profile lookup " + cname);
  if (!response.ok) {
    heianFieldFailures.push({cname, httpStatus:response.status});
    continue;
  }
  const payload = await response.json();
  if (payload.ok && payload.data?.entrantCount === 16 &&
      payload.data?.profileCnames?.length === 16) {
    heianFieldPayload = payload;
    heianRaceCname = cname;
    console.log("PASS: Heian official field links resolved from " + cname +
      " via " + payload.data.sourceHost);
    break;
  }
  heianFieldFailures.push({cname, error:payload.error || "field count mismatch",
    entrantCount:payload.data?.entrantCount,
    profileCount:payload.data?.profileCnames?.length});
}
if (!heianFieldPayload) {
  throw new Error("JRA Heian official result pages did not resolve all 16 profile links: " +
    JSON.stringify(heianFieldFailures));
}
// タイトニット has multiple official JRA desktop/mobile profile links.
// Keep independently verified alternatives because the result-page link can resolve to a profile
// variant that is intermittently unavailable; the horse is deduplicated by normalized name below.
const heianProfileCnames = [...new Set([
  ...heianFieldPayload.data.profileCnames,
  "pw01dud102022105702/A5", // リアライズカミオン: confirmed official JRA profile CNAME (own.jra.jp)
  "pw01dud102020102750/2A",
  "pw01dud002020102750/43",
  "sj01ude002020102750/B8",
  "sj01ude102021104873/B3" // ポッドロゴ: verified official mobile profile alias
])];
const asoProfileCnames = [
  "pw01dud102022104628/57",
  "pw01dud102021103987/5C",
  "pw01dud102022102117/01",
  "pw01dud102021104646/05",
  "pw01dud102020106063/F8",
  "pw01dud102022100154/0A",
  "sj01ude102022100154/7F", // メイショウズイウン: independently verified mobile JRA profile alias
  "pw01dud102020102045/02",
  "pw01dud102020100061/78",
  "pw01dud102021100838/81",
  "sj01ude102021100838/F6", // モンブランミノル: independently verified official JRA mobile profile alias
  "pw01dud102019103419/D2",
  "pw01dud102022104796/12"
];
// Resolve Aso's complete field before the bulk profile fetch so every official
// result-page profile link is included in the request cohort, not merely discovered later.
const asoOfficialFieldCname = "pw01sde0110202602061120260712/C7";
const asoFieldResponse = await fetchTransientRetry(worker + "/race-field-profiles?" +
  new URLSearchParams({cname:asoOfficialFieldCname}), {}, "JRA Aso field-profile lookup");
if (!asoFieldResponse.ok) throw new Error("JRA Aso field-profile lookup HTTP " + asoFieldResponse.status);
const asoFieldPayload = await asoFieldResponse.json();
if (!asoFieldPayload.ok || asoFieldPayload.data?.entrantCount !== 11 ||
    asoFieldPayload.data?.profileCnames?.length !== 11) {
  throw new Error("JRA Aso official result page did not resolve all 11 profile links: " +
    JSON.stringify(asoFieldPayload));
}
asoProfileCnames.push(...asoFieldPayload.data.profileCnames);
const kokura7ProfileCnames = [
  "pw01dud102023103919/EA",
  "pw01dud102023110043/B0",
  "pw01dud102023104411/4C",
  "pw01dud102019104261/17",
  "pw01dud102023103884/EA",
  "pw01dud102023102469/56",
  "pw01dud102022100725/73",
  "pw01dud102023107059/2D",
  "pw01dud102023103677/D1",
  "sj01ude102023103677/46", // ヴィエントデコラ: verified official JRA smartphone profile alias
  "pw01dud102019103506/9A",
  "pw01dud102021103316/53",
  "pw01dud102022104403/96",
  "pw01dud102023103092/8C",
  "pw01dud102022110141/6F",
  "pw01dud102022106585/0B"
];
// Turf specialists and recent major-race runners. Every CNAME and expected
// Japanese horse name is cross-checked against the JRA official result-page profile link.
const turfProfileEntries = [
  ["pw01dud102022105102/7F", "クロワデュノール"],
  ["pw01dud102022105519/78", "マスカレードボール"],
  ["pw01dud102021105143/A6", "ダノンデサイル"],
  ["pw01dud102021103272/B6", "メイショウタバル"],
  ["pw01dud102020103101/16", "シェイクユアハート"],
  ["pw01dud102021105521/64", "ヘデントール"],
  ["pw01dud102022105140/D9", "ネブラディスク"],
  ["pw01dud102021105898/8C", "レガレイラ"],
  ["pw01dud102021106548/98", "タガノデュード"],
  ["pw01dud102019105118/AA", "ジュンブロッサム"],
  ["pw01dud102022104094/D5", "サクラファレル"],
  ["pw01dud102019102632/40", "セイウンハーデス"],
  ["pw01dud102022103995/12", "ジョバンニ"],
  ["pw01dud102020103075/21", "シャンパンカラー"],
  ["pw01dud102020103941/DE", "ホウオウビスケッツ"],
  ["pw01dud102023103604/08", "リアライズシリウス"],
  ["pw01dud102020100680/4B", "エルトンバローズ"],
  ["pw01dud102022104416/FF", "レディネス"]
];
const turfProfileCnames = turfProfileEntries.map(([cname]) => cname);
const expectedTurfProfileNames = new Map(turfProfileEntries);
// Add a recent, independent 16-runner dirt G1 field (2026 Champions Cup).
// The complete runner list is resolved from the official JRA result page, not manually inferred.
// [RUN_PACE_BACKTEST] Exact CNAMEs independently checked against JRA official PC and smartphone
// result pages. Their check digits differ; never derive one by prefix substitution.
const championsCupRaceCnames = [
  "pw01sde0107202604021120261206/85",
  "sw01sde1007202604021120261206/F1"
];
let championsCupFieldPayload = null;
const championsCupFieldFailures = [];
for (const cname of championsCupRaceCnames) {
  const response = await fetchTransientRetry(worker + "/race-field-profiles?" +
    new URLSearchParams({cname}), {}, "JRA Champions Cup field-profile lookup " + cname);
  if (!response.ok) {
    championsCupFieldFailures.push({cname,httpStatus:response.status});
    continue;
  }
  const payload = await response.json();
  if (payload.ok && payload.data?.entrantCount === 16 &&
      payload.data?.profileCnames?.length === 16) {
    championsCupFieldPayload = payload;
    console.log("PASS: Champions Cup official field links resolved from " + cname);
    break;
  }
  championsCupFieldFailures.push({cname,error:payload.error || "field count mismatch"});
}
if (!championsCupFieldPayload) {
  throw new Error("JRA Champions Cup official result pages did not resolve all 16 profile links: " +
    JSON.stringify(championsCupFieldFailures));
}
const championsCupProfileCnames = [...new Set(championsCupFieldPayload.data.profileCnames)];
const allProfileCnames = [...new Set([...profileCnames, ...additionalProfileCnames, ...miyakoFieldPayload.data.profileCnames, ...heianProfileCnames, ...asoProfileCnames, ...kokura7ProfileCnames, ...turfProfileCnames, ...championsCupProfileCnames])];

const dateKey = value => {
  const match = String(value || "").match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
  return match ? Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]) : 0;
};
const validPositionRun = run => {
  const field = Number(run?.fieldSize);
  const corners = run?.cornerPositions;
  const cornerNumbers = run?.cornerNumbers;
  return run?.paceFetched === true &&
    Array.isArray(corners) && corners.length >= 2 &&
    Array.isArray(cornerNumbers) && cornerNumbers.length === corners.length &&
    cornerNumbers.every(number => Number.isInteger(Number(number)) && Number(number) >= 1 && Number(number) <= 4) &&
    Number.isFinite(field) && field > 1 &&
    corners.every(position => Number(position) > 0 && Number(position) <= field);
};
const firstRecordedPosition = run => {
  const numbers=run?.cornerNumbers,positions=run?.cornerPositions;
  if(!Array.isArray(numbers)||!Array.isArray(positions)||numbers.length!==positions.length||!numbers.length)return null;
  const entries=numbers.map((number,index)=>({number:Number(number),position:Number(positions[index])}))
    .filter(entry=>Number.isInteger(entry.number)&&entry.number>=1&&entry.number<=4&&Number.isFinite(entry.position)&&entry.position>0)
    .sort((a,b)=>a.number-b.number);
  return entries[0]?.position??null;
};
const styleFromRate = rate => rate <= 0.15 ? "escape" :
  rate <= 0.35 ? "front" : rate <= 0.65 ? "stalker" : "closer";
const positionRate = (run, mode) => {
  const field = Number(run.fieldSize);
  const positions = (run.cornerPositions || []).map(Number);
  const cornerNumbers = (run.cornerNumbers || []).map(Number);
  if (!positions.length || positions.some(value => !Number.isFinite(value) || value<1 || value>field) ||
      cornerNumbers.length !== positions.length) return null;
  const ordered=cornerNumbers.map((number,index)=>({number:Number(number),position:positions[index]}))
    .filter(entry=>Number.isInteger(entry.number)&&entry.number>=1&&entry.number<=4&&Number.isFinite(entry.position))
    .sort((a,b)=>a.number-b.number);
  if(!ordered.length)return null;
  if (mode==="first") return ordered[0].position/field; // lowest-numbered corner actually recorded by JRA
  if (mode==="last") return ordered.at(-1).position/field;
  return positions.reduce((sum,value)=>sum+value,0)/positions.length/field;
};
const median = values => {
  const sorted = [...values].sort((a,b) => a-b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle-1] + sorted[middle]) / 2;
};

// Probability distribution across position-taking styles. This models first-corner
// position and does not claim a horse has one fixed running style.
const styleProbabilitiesFromRates = rates => {
  const counts=Object.fromEntries(["escape","front","stalker","closer"].map(style=>[style,0]));
  for(const rate of rates) counts[styleFromRate(rate)]++;
  const smoothing=0.5,denominator=rates.length+smoothing*4;
  return Object.fromEntries(Object.entries(counts).map(([style,count])=>[style,(count+smoothing)/denominator]));
};
const expectedStyleCounts = predictions => Object.fromEntries(
  ["escape","front","stalker","closer"].map(style=>[
    style,predictions.reduce((sum,row)=>sum+(row.styleProbabilities?.[style]||0),0)
  ])
);
const scenarioForExpectedCounts = counts => {
  const escapes=counts.escape||0,fronts=counts.front||0;
  if(escapes>=3||(escapes>=2&&escapes+fronts>=5))return "high";
  if(escapes<0.5&&escapes+fronts<=2)return "slow";
  return "average";
};

const profileMap = new Map();
for (let offset=0; offset<allProfileCnames.length; offset+=18) {
  const batch = allProfileCnames.slice(offset, offset+18);
  const query = new URLSearchParams({ cname: batch.join(",") });
  const response = await fetch(worker + "/profiles?" + query, { signal: AbortSignal.timeout(180000) });
  if (!response.ok) throw new Error("Worker profile request HTTP " + response.status);
  const payload = await response.json();
  if (!payload.ok) throw new Error("Worker profile request failed: " + JSON.stringify(payload));
  for (const profile of payload.data?.profiles || []) profileMap.set(profile.profileCname, profile);
}
// Retry only transient non-403 profile errors. A 403 is not hammered repeatedly;
// verified official aliases are handled by the Worker, otherwise the run remains unconfirmed.
for (let attempt=0; attempt<5; attempt++) {
  const failed = [...profileMap.values()].filter(profile => !profile.ok);
  if (!failed.length) break;
  for (const profile of failed) {
    if (/HTTP 403/.test(String(profile.error || ""))) continue;
    await new Promise(resolve => setTimeout(resolve, 2500 * (attempt + 1)));
    const retryQuery = new URLSearchParams({ cname: profile.profileCname });
    const retryResponse = await fetch(worker + "/profiles?" + retryQuery, { signal: AbortSignal.timeout(90000) });
    if (!retryResponse.ok) continue;
    const retryPayload = await retryResponse.json();
    const retried = retryPayload.data?.profiles?.[0];
    if (retried) profileMap.set(profile.profileCname, retried);
  }
}
console.log("JRA profile cohort: "+profileMap.size+" profile links checked");
const podLogoProfile=profileMap.get("pw01dud102021104873/3E");
if(!podLogoProfile?.ok||podLogoProfile.name!=="ポッドロゴ"||
   !["pw01dud102021104873/3E","sj01ude102021104873/B3"].includes(podLogoProfile.resolvedProfileCname)||
   !(podLogoProfile.count>=20)){
  throw new Error("Pod Logo official profile (desktop or verified mobile fallback) was not resolved: "+JSON.stringify(podLogoProfile));
}
console.log("PASS: ポッドロゴ profile resolved through official CNAME "+podLogoProfile.resolvedProfileCname+" with "+podLogoProfile.count+" past runs.");
const fetchedProfiles = [...profileMap.values()];
const failedProfiles = fetchedProfiles.filter(profile => !profile.ok);
const successfulProfiles = fetchedProfiles.filter(profile => profile.ok);
// Three mobile CNAME variants are known alternates for horses whose desktop JRA
// profiles succeeded. Treat these as alias failures, not missing horse coverage.
const verifiedProfileAliasFallbacks = [
  {failed:"sj01ude002022103686/70", primaryCandidates:["pw01dud102022103686/E2"], horse:"テスティモーネ"},
  // JRA labels this horse "マルチタイトニット" on its official profile; the result
  // page/mobile alias uses "タイトニット". Both official desktop CNAME variants are accepted.
  {failed:"sj01ude002020102750/B8", primaryCandidates:["pw01dud102020102750/2A","pw01dud002020102750/43"], horse:"タイトニット"},
  {failed:"sj01ude102022100154/7F", primaryCandidates:["pw01dud102022100154/0A"], horse:"メイショウズイウン"},
  {failed:"pw01dud102021104873/3E", primaryCandidates:["sj01ude102021104873/B3"], horse:"ポッドロゴ"}
];
const normalizeAliasHorse = value => String(value||"").normalize("NFKC")
  .replace(/^(?:マルチ|マルガイ)/,"").replace(/[\\s　]+/g,"").replace(/[・･]/g,"");
const failedProfileAliases = verifiedProfileAliasFallbacks.flatMap(alias => {
  if(!failedProfiles.some(profile=>profile.profileCname===alias.failed))return [];
  const verifiedPrimary=alias.primaryCandidates.find(cname=>{
    const profile=profileMap.get(cname);
    return profile?.ok && normalizeAliasHorse(profile.name)===normalizeAliasHorse(alias.horse);
  }) || successfulProfiles.find(profile=>
    normalizeAliasHorse(profile.name)===normalizeAliasHorse(alias.horse)
  )?.profileCname;
  return verifiedPrimary?[{...alias,verifiedPrimary}]:[];
});
const unresolvedFailedProfiles = failedProfiles.filter(profile =>
  !failedProfileAliases.some(alias=>alias.failed===profile.profileCname)
);
// JRA may temporarily return HTTP 403 to a subset of automated requests. Keep those
// profiles explicitly excluded and report coverage; never label a partial cohort complete.
if (successfulProfiles.length < 60) {
  throw new Error("Insufficient successful JRA profiles for a meaningful backtest: " +
    successfulProfiles.length + "/" + allProfileCnames.length + " " + JSON.stringify(failedProfiles));
}
const unverifiedTurfProfiles = [...expectedTurfProfileNames.keys()].filter(cname => !profileMap.get(cname)?.ok);
const mismatchedTurfProfiles = [...expectedTurfProfileNames.entries()].map(([cname, expected]) => ({
  cname, expected, actual: profileMap.get(cname)?.name || ""
})).filter(item => item.actual && item.actual !== item.expected);
if (mismatchedTurfProfiles.length) {
  throw new Error("JRA turf profile CNAME/name mismatch: " + JSON.stringify(mismatchedTurfProfiles));
}
// Different JRA result/profile link variants can identify the same horse. Count each successful horse once.
const profilesByHorse = new Map();
for (const profile of successfulProfiles) {
  const horseKey = String(profile.name || "").normalize("NFKC").replace(/[\\s　]+/g, "").replace(/[・･]/g, "");
  if (!horseKey) throw new Error("JRA profile name missing for " + profile.profileCname);
  if (!profilesByHorse.has(horseKey)) profilesByHorse.set(horseKey, profile);
}
const successful = [...profilesByHorse.values()];

// Expand the out-of-sample horse-level cohort across all independently resolved JRA profiles.
// Keep the most recent twelve starts per horse to expand the out-of-sample history,
// especially turf observations, while keeping result-page requests bounded.
const genericProfiles = successful;
if(genericProfiles.length < 60) {
  throw new Error("Expanded pace cohort incomplete: " + genericProfiles.length + "/" + allProfileCnames.length);
}
const recentRunsByProfile = genericProfiles.map(profile => ({
  ...profile,
  runs: [...(profile.runs || [])].sort((a,b) => dateKey(b.date)-dateKey(a.date)).slice(0,12)
}));
const allRaceCnames = [...new Set(recentRunsByProfile.flatMap(profile =>
  profile.runs.map(run => run.raceCname).filter(Boolean)
))];
const resultByRace = new Map();
const marginFailures = [];
const blockedRacePages = new Set();
const fetchRacePages=async cnames=>{
  const unique=[...new Set(cnames)];
  // The deployed Worker contract accepts exactly one race CNAME per /margins
  // request. Keep requests sequential and paced; never send multi-race batches.
  for(let index=0;index<unique.length;index+=1){
    const batch=unique.slice(index,index+1);
    if(index>0)await new Promise(resolve=>setTimeout(resolve,1500));
    console.log("JRA result pages: "+Math.min(index+batch.length,unique.length)+"/"+unique.length+" requested");
    const query=new URLSearchParams({cname:batch.join(",")});
    let payload=null,lastError="";
    for(let attempt=0;attempt<2;attempt++){
      try{
        if(attempt)await new Promise(resolve=>setTimeout(resolve,10000*attempt));
        const response=await fetch(worker+"/margins?"+query,{signal:AbortSignal.timeout(180000)});
        if(!response.ok){lastError="Worker margins HTTP "+response.status;continue;}
        const parsed=await response.json();
        if(!parsed.ok){lastError="Worker margins failed: "+JSON.stringify(parsed);continue;}
        payload=parsed;
        break;
      }catch(error){lastError=String(error?.message||error).slice(0,200);}
    }
    if(!payload)throw new Error("Worker margins request failed after retries for "+batch.join(",")+": "+lastError);
    for(const [raceCname,rows] of Object.entries(payload.data?.results||{}))resultByRace.set(raceCname,rows);
    console.log("JRA result pages received: "+resultByRace.size+"/"+unique.length+" in current history batch");
    for(const [failedCname,reason] of Object.entries(payload.data?.failures||{})){
      marginFailures.push([failedCname,reason]);
      if(/HTTP 403/.test(String(reason)))blockedRacePages.add(failedCname);
    }
  }
};
// Fetch the independent Kokura target result before the larger history batch to avoid JRA throttling.
await fetchRacePages(["pw01sde0110202602060720260712/B3"]);
await fetchRacePages(allRaceCnames);
// HTTP 403 pages are explicitly excluded from recovery; only other transient failures
// receive one delayed retry, so blocked official URLs are not repeatedly requested.
if(blockedRacePages.size)console.warn("JRA result pages returning HTTP 403 were excluded without retry: "+JSON.stringify([...blockedRacePages]));
let unresolvedRacePages=allRaceCnames.filter(cname=>!resultByRace.has(cname)&&!blockedRacePages.has(cname));
if(unresolvedRacePages.length){
  console.warn("JRA result pages still unavailable after paced first pass: "+unresolvedRacePages.length);
  await new Promise(resolve=>setTimeout(resolve,30000));
  await fetchRacePages(unresolvedRacePages);
  unresolvedRacePages=allRaceCnames.filter(cname=>!resultByRace.has(cname)&&!blockedRacePages.has(cname));
}
if(unresolvedRacePages.length){
  console.warn("WARN: Some JRA result pages remained unavailable after paced retries; missing runs are excluded, not inferred: "+
    (allRaceCnames.length-unresolvedRacePages.length)+"/"+allRaceCnames.length+" fetched; unresolved="+JSON.stringify(unresolvedRacePages)+
    " failures="+JSON.stringify(marginFailures.filter(([cname])=>unresolvedRacePages.includes(cname))));
}

const expandedRaceCnames=allRaceCnames;
const expandedProfiles=recentRunsByProfile;
const normalizeName = value => String(value || "").normalize("NFKC")
  .replace(/^(?:マルチ|マルガイ)/, "")
  .replace(/[（(【\[].*?[）)】\]]/g, "")
  .replace(/(ブリンカー着用|チークピーシズ着用|シャドーロール着用|ホライゾネット着用|メンコ着用|リングハミ着用|クロス鼻革着用|舌を括る|舌括り着用)/g, "")
  .replace(/[\s　]+/g, "").replace(/[・･]/g, "").trim();
let profileRunCount = 0;
let paceRunCount = 0;
let matchedPaceRuns = 0;
let raceLinks = 0;
for (const profile of expandedProfiles) {
  profileRunCount += profile.runs.length;
  raceLinks += profile.runs.filter(run => Boolean(run.raceCname)).length;
  for (const run of profile.runs) {
    if (!run.raceCname) continue;
    const rows = resultByRace.get(run.raceCname);
    if (!rows) continue;
    const match = Object.entries(rows).find(([name]) =>
      normalizeName(name) === normalizeName(profile.name));
    if (match) {
      Object.assign(run, match[1]);
      if (validPositionRun(run)) matchedPaceRuns++;
    }
  }
  paceRunCount += profile.runs.filter(validPositionRun).length;
}
const observations = [];
const fallbackObservations = [];
for (const profile of expandedProfiles) {
  const runs = profile.runs;
  for (let index=0; index<runs.length; index++) {
    const target = runs[index];
    if (!validPositionRun(target) || !Number.isFinite(Number(target.finish)) || !target.raceCname) continue;
    const targetDate = dateKey(target.date);
    if (!targetDate) continue;
    const priorRuns = runs.slice(index+1)
      .filter(run => dateKey(run.date) > 0 && dateKey(run.date) < targetDate && validPositionRun(run));
    const prior = priorRuns.slice(0,5);
    const priorFirstCornerRuns=priorRuns
      .filter(run=>positionRate(run,"first")!==null).slice(0,5);
    if(priorFirstCornerRuns.length<3)continue;
    const sameSurfaceRuns = target.surface
      ? priorRuns.filter(run=>run.surface===target.surface) : [];
    const sameSurfaceFirstCornerRuns=sameSurfaceRuns
      .filter(run=>positionRate(run,"first")!==null).slice(0,5);
    const distanceTolerance = Math.max(200,Number(target.distance||0)*0.15);
    const sameSurfaceDistanceRuns = Number(target.distance)>0
      ? sameSurfaceRuns.filter(run=>Number(run.distance)>0&&Math.abs(Number(run.distance)-Number(target.distance))<=distanceTolerance)
      : [];
    const sameSurfaceDistanceFirstCornerRuns=sameSurfaceDistanceRuns
      .filter(run=>positionRate(run,"first")!==null).slice(0,5);
    const selectedSameSurface = sameSurfaceFirstCornerRuns.length>=3
      ? sameSurfaceFirstCornerRuns : priorFirstCornerRuns;
    const selectedSameSurfaceDistance = sameSurfaceDistanceFirstCornerRuns.length>=3
      ? sameSurfaceDistanceFirstCornerRuns
      : sameSurfaceFirstCornerRuns.length>=3 ? sameSurfaceFirstCornerRuns : priorFirstCornerRuns;
    const scopePredictions = {};
    for(const [scope,selected] of [
      ["all",priorFirstCornerRuns],
      ["sameSurface",selectedSameSurface],
      ["sameSurfaceDistance",selectedSameSurfaceDistance]
    ]){
      const rates=selected.map(run=>positionRate(run,"first")).filter(value=>value!==null);
      if(rates.length<3)continue;
      const predictedRate=median(rates);
      scopePredictions[scope]={
        predicted:styleFromRate(predictedRate),
        predictedRate,
        runCount:rates.length,
        actualScope:scope==="sameSurface"?(sameSurfaceFirstCornerRuns.length>=3?"sameSurface":"all"):
          scope==="sameSurfaceDistance"?(sameSurfaceDistanceFirstCornerRuns.length>=3?"sameSurfaceDistance":sameSurfaceFirstCornerRuns.length>=3?"sameSurface":"all"):"all"
      };
    }
    const signals = {};
    for (const mode of ["first","last","mean"]) {
      const sourceRuns=mode==="first"?priorFirstCornerRuns:prior;
      const priorRates = sourceRuns.map(run=>positionRate(run,mode)).filter(value=>value!==null);
      const actualRate = positionRate(target,mode);
      if (priorRates.length<3 || actualRate===null) continue;
      const predictedRate=median(priorRates);
      signals[mode]={
        predicted:styleFromRate(predictedRate),
        persistence:styleFromRate(priorRates[0]),
        actual:styleFromRate(actualRate),
        predictedRate,
        persistenceRate:priorRates[0],
        actualRate
      };
    }
    const first=signals.first;
    // For races without a recorded 1C, evaluate the same earliest-recorded-corner
    // signal used by the app (3C for 1200m, 2C for 1600m, etc.), not the mean of all corners.
    if(first){
      fallbackObservations.push({
        horse:profile.name,
        raceCname:target.raceCname,
        targetHasFirstCorner:(target.cornerNumbers||[]).includes(1),
        predicted:first.predicted,
        persistence:first.persistence,
        actual:first.actual,
        predictedRate:first.predictedRate,
        persistenceRate:first.persistenceRate,
        actualRate:first.actualRate
      });
    }
    if(!first)continue;
    const priorFirstCornerRates=priorFirstCornerRuns.map(run=>positionRate(run,"first")).filter(rate=>rate!==null);
    const priorEscapeCount=priorFirstCornerRates.filter(rate=>rate<=0.15).length;
    const priorMinRate=priorFirstCornerRates.length?Math.min(...priorFirstCornerRates):null;
    const potentialEscapeStyle=priorMinRate!==null&&priorMinRate<=0.15?"escape":first.predicted;
    const repeatEscapeStyle=priorEscapeCount>=2?"escape":first.predicted;
    observations.push({
      horse: profile.name,
      raceCname: target.raceCname,
      date: target.date,
      surface: target.surface || null,
      distance: Number(target.distance) || null,
      fieldSize: Number(target.fieldSize),
      predicted:first.predicted,
      persistence:first.persistence,
      actual:first.actual,
      predictedRate:first.predictedRate,
      persistenceRate:first.persistenceRate,
      actualRate:first.actualRate,
      priorMinRate,
      priorEscapeCount,
      potentialEscapeStyle,
      repeatEscapeStyle,
      scopePredictions,
      signals,
      priorStyleRates: priorFirstCornerRates,
      priorCount: priorFirstCornerRuns.length
    });
  }
}

const accuracy = key => observations.filter(row => row[key] === row.actual).length;
const modelCorrect = accuracy("predicted");
const persistenceCorrect = accuracy("persistence");
const potentialEscapeCorrect=observations.filter(row=>row.potentialEscapeStyle===row.actual).length;
const repeatEscapeCorrect=observations.filter(row=>row.repeatEscapeStyle===row.actual).length;
const count = observations.length;
const modelRate = count ? modelCorrect / count * 100 : 0;
const persistenceAccuracyRate = count ? persistenceCorrect / count * 100 : 0;
const mae = key => count ? observations.reduce((sum,row) => sum + Math.abs(row[key]-row.actualRate),0) / count : 0;
const modelPositionMae = mae("predictedRate");
const persistencePositionMae = mae("persistenceRate");
const styles = ["escape","front","stalker","closer"];
// Exploratory flexible-style model: retain a probability distribution across styles
// from prior starts instead of forcing each horse into one permanent class.
// Only earlier starts are included; newer runs receive higher weight when decay < 1.
const flexibleStyleMetrics = [1,0.8,0.6].map(decay=>{
  const scored=observations.map(row=>{
    const weights=Object.fromEntries(styles.map(style=>[style,0]));
    row.priorStyleRates.forEach((rate,index)=>{
      weights[styleFromRate(rate)]+=Math.pow(decay,index);
    });
    const alpha=0.5;
    const denominator=styles.reduce((sum,style)=>sum+weights[style]+alpha,0);
    const probabilities=Object.fromEntries(styles.map(style=>[
      style,(weights[style]+alpha)/denominator
    ]));
    const predicted=styles.reduce((best,style)=>
      probabilities[style]>probabilities[best]?style:best,styles[0]);
    const actualProbability=Math.max(1e-9,probabilities[row.actual]);
    const brier=styles.reduce((sum,style)=>
      sum+Math.pow(probabilities[style]-(style===row.actual?1:0),2),0);
    return {row,probabilities,predicted,logLoss:-Math.log(actualProbability),brier};
  });
  const total=scored.length;
  return {
    recencyDecay:decay,
    observations:total,
    topStyleCorrect:scored.filter(item=>item.predicted===item.row.actual).length,
    topStyleAccuracyPercent:total?Number((scored.filter(item=>item.predicted===item.row.actual).length/total*100).toFixed(1)):0,
    meanLogLoss:total?Number((scored.reduce((sum,item)=>sum+item.logLoss,0)/total).toFixed(4)):null,
    meanMulticlassBrier:total?Number((scored.reduce((sum,item)=>sum+item.brier,0)/total).toFixed(4)):null,
    averageStyleProbabilities:Object.fromEntries(styles.map(style=>[
      style, total?Number((scored.reduce((sum,item)=>sum+item.probabilities[style],0)/total).toFixed(3)):0
    ])),
    examples:scored.slice(0,5).map(item=>({
      horse:item.row.horse,
      actual:item.row.actual,
      probabilities:Object.fromEntries(styles.map(style=>[style,Number(item.probabilities[style].toFixed(2))]))
    }))
  };
});
// Stability diagnostics: describe historical tendencies without assigning a permanent style.
// Prior rates are chronological newest-first and contain only starts before the target race.
const stabilityDiagnostics = (() => {
  const rows = observations.map(row => {
    const weights = Object.fromEntries(styles.map(style => [style, 0]));
    row.priorStyleRates.forEach(rate => { weights[styleFromRate(rate)] += 1; });
    const total = row.priorStyleRates.length;
    const ranked = styles.map(style => ({ style, share: total ? weights[style] / total : 0 }))
      .sort((a,b) => b.share-a.share);
    const dominant = ranked[0];
    const entropy = total ? -styles.reduce((sum,style) => {
      const p = weights[style] / total;
      return sum + (p > 0 ? p * Math.log(p) : 0);
    },0) / Math.log(4) : null;
    const recent = row.priorStyleRates.slice(0,2).map(styleFromRate);
    const older = row.priorStyleRates.slice(2).map(styleFromRate);
    const recentChanged = recent.length >= 1 && older.length >= 1 &&
      recent[0] !== older[0];
    const stability = dominant.share >= 0.6 ? "stable" :
      dominant.share >= 0.4 ? "mixed" : "variable";
    return {
      ...row,
      dominantStyle: dominant.style,
      dominantShare: dominant.share,
      entropy,
      stability,
      recentChanged
    };
  });
  const summarize = subset => ({
    observations: subset.length,
    topTendencyAccuracyPercent: subset.length
      ? Number((subset.filter(row => row.dominantStyle === row.actual).length / subset.length * 100).toFixed(1))
      : null,
    meanDominantShare: subset.length
      ? Number((subset.reduce((sum,row)=>sum+row.dominantShare,0) / subset.length).toFixed(3))
      : null,
    meanNormalizedEntropy: subset.length
      ? Number((subset.reduce((sum,row)=>sum+row.entropy,0) / subset.length).toFixed(3))
      : null
  });
  const byStability = Object.fromEntries(["stable","mixed","variable"].map(key =>
    [key, summarize(rows.filter(row => row.stability === key))]
  ));
  const changeGroups = Object.fromEntries(["changed","unchanged"].map(key => {
    const subset = rows.filter(row => row.recentChanged === (key === "changed"));
    return [key, summarize(subset)];
  }));
  return {
    observations: rows.length,
    definition: "stable: dominant historical style >=60%; mixed: 40-<60%; variable: <40%; newest two starts compared with older starts",
    byStability,
    recentPositionStyleChange: changeGroups,
    caution: "descriptive tendency only; actual race position also depends on pace, draw, jockey and field"
  };
})();
const byClass = {};
const confusion = {};
for (const style of styles) {
  const subset = observations.filter(row => row.actual === style);
  byClass[style] = {
    actual: subset.length,
    predictedCorrect: subset.filter(row => row.predicted === style).length,
    persistenceCorrect: subset.filter(row => row.persistence === style).length
  };
  confusion[style] = Object.fromEntries(styles.map(predicted => [
    predicted, subset.filter(row => row.predicted === predicted).length
  ]));
}
const raceCounts = new Map();
for (const row of observations) raceCounts.set(row.raceCname, (raceCounts.get(row.raceCname)||0)+1);
const multiHorseRaces = [...raceCounts.values()].filter(value => value >= 3).length;
const raceCoverageMap = new Map();
for (const row of observations) {
  if (!raceCoverageMap.has(row.raceCname)) raceCoverageMap.set(row.raceCname,{testedRunners:0,fieldSize:row.fieldSize,predictedStyles:[],potentialEscapeStyles:[],repeatEscapeStyles:[],sameSurfaceStyles:[],sameSurfaceDistanceStyles:[]});
  const item=raceCoverageMap.get(row.raceCname);
  item.testedRunners++;
  item.predictedStyles.push(row.predicted);
  item.potentialEscapeStyles.push(row.potentialEscapeStyle);
  item.repeatEscapeStyles.push(row.repeatEscapeStyle);
  item.sameSurfaceStyles.push(row.scopePredictions.sameSurface?.predicted||row.predicted);
  item.sameSurfaceDistanceStyles.push(row.scopePredictions.sameSurfaceDistance?.predicted||row.predicted);
}
const scenarioFor = stylesInRace => {
  const escapes=stylesInRace.filter(style=>style==="escape").length;
  const fronts=stylesInRace.filter(style=>style==="front").length;
  if(escapes>=3||(escapes>=2&&escapes+fronts>=5))return "high";
  if(escapes===0&&escapes+fronts<=2)return "slow";
  return "average";
};

// Independently validate a complete historical field. Use only each runner's starts before
// the target date; the target race itself is used solely for the actual earliest-recorded-corner outcome.
const miyakoTargetDate = 20261108;
const miyakoHorseNames = [
  "ロードクロンヌ","テスティモーネ","パシアンジャン","ヴァルツァーシャル",
  "ムルソー","ビービークローサー","トリポリタニア","ショウナンバンライ",
  "サイモンザナドゥ","マイノワール","ルシュヴァルドール","ラムジェット",
  "シゲルショウグン","レヴォントゥレット","シリウスコルト","バスタードサフラン"
];
const miyakoNameSet = new Set(miyakoHorseNames.map(normalizeName));
const miyakoProfiles = successful.filter(profile=>miyakoNameSet.has(normalizeName(profile.name)));
const miyakoPriorRuns = miyakoProfiles.flatMap(profile=>
  (profile.runs||[])
    .filter(run=>dateKey(run.date)<miyakoTargetDate&&run.raceCname)
    .sort((a,b)=>dateKey(b.date)-dateKey(a.date))
    .slice(0,5)
    .map(run=>({...run,profileName:profile.name}))
);
const miyakoNeededRaceCnames = [...new Set([
  miyakoRaceCname,
  ...miyakoPriorRuns.map(run=>run.raceCname)
])];
await fetchRacePages(miyakoNeededRaceCnames.filter(cname=>!resultByRace.has(cname)));

const miyakoPredictions = [];
for(const profile of miyakoProfiles){
  const priorRuns = miyakoPriorRuns.filter(run=>normalizeName(run.profileName)===normalizeName(profile.name));
  const validPrior = priorRuns.map(run=>{
    const rows=resultByRace.get(run.raceCname)||{};
    const match=Object.entries(rows).find(([name])=>normalizeName(name)===normalizeName(profile.name));
    return match?{...run,...match[1]}:run;
  }).filter(run=>validPositionRun(run)&&positionRate(run,"first")!==null).slice(0,5);
  if(validPrior.length>=3){
    const predictedRate=median(validPrior.map(run=>positionRate(run,"first")));
    miyakoPredictions.push({horse:profile.name,predictedStyle:styleFromRate(predictedRate),styleProbabilities:styleProbabilitiesFromRates(validPrior.map(run=>positionRate(run,"first"))),validPriorRuns:validPrior.length});
  }
}
const miyakoActualRows=resultByRace.get(miyakoRaceCname)||{};
const miyakoActualByHorseNo=new Map();
for(const [horseName,value] of Object.entries(miyakoActualRows)){
  const horseNo=Number(value.horseNo);
  const firstCornerPosition=firstRecordedPosition(value)??NaN;
  if(horseNo>0&&horseNo<=16&&firstCornerPosition>0&&firstCornerPosition<=16){
    miyakoActualByHorseNo.set(horseNo,{horseNo,horse:horseName,actualStyle:styleFromRate(firstCornerPosition/16)});
  }
}
const miyakoActualStyles=[...miyakoActualByHorseNo.values()];
const miyakoFullFieldBacktest={
  raceCname:miyakoRaceCname,
  expectedRunners:16,
  profilesFound:miyakoProfiles.length,
  predictedRunners:miyakoPredictions.length,
  actualFirstCornerRunners:miyakoActualStyles.length,
  predictedScenario:scenarioFor(miyakoPredictions.map(row=>row.predictedStyle)),
flexibleExpectedStyleCounts:Object.fromEntries(Object.entries(expectedStyleCounts(miyakoPredictions)).map(([style,value])=>[style,Number(value.toFixed(2))])),
flexibleExpectedScenario:scenarioForExpectedCounts(expectedStyleCounts(miyakoPredictions)),
flexibleScenarioCorrect:miyakoPredictions.length>=8&&miyakoActualStyles.length>=12?scenarioForExpectedCounts(expectedStyleCounts(miyakoPredictions))===scenarioFor(miyakoActualStyles.map(row=>row.actualStyle)):null,
  actualScenario:scenarioFor(miyakoActualStyles.map(row=>row.actualStyle)),
  scenarioCorrect:miyakoPredictions.length>=8&&miyakoActualStyles.length>=12
    ?scenarioFor(miyakoPredictions.map(row=>row.predictedStyle))===scenarioFor(miyakoActualStyles.map(row=>row.actualStyle))
    :null,
  predictedStyleCounts:Object.fromEntries(["escape","front","stalker","closer"].map(style=>[
    style,miyakoPredictions.filter(row=>row.predictedStyle===style).length
  ])),
  actualStyleCounts:Object.fromEntries(["escape","front","stalker","closer"].map(style=>[
    style,miyakoActualStyles.filter(row=>row.actualStyle===style).length
  ])),
  predictionDetails:miyakoPredictions
};
if(miyakoProfiles.length!==16||miyakoPredictions.length<8||miyakoActualStyles.length<12){
  const missingHorseNames=miyakoHorseNames.filter(name=>!miyakoProfiles.some(profile=>normalizeName(profile.name)===normalizeName(name)));
  const profileFetchFailures=failedProfiles.map(profile=>({profileCname:profile.profileCname,error:profile.error||profile.message||"profile fetch failed"}));
  throw new Error("Miyako full-field backtest has insufficient verified coverage: "+JSON.stringify({backtest:miyakoFullFieldBacktest,missingHorseNames,profileFetchFailures}));
}
// Independent full-field verification: 2026-05-23 Heian Stakes (Kyoto, dirt 1900m).
// All 16 JRA profile CNAMEs were individually resolved from official JRA horse pages.
// Only starts before 2026-05-23 are eligible prediction inputs.
const heianTargetDate = 20260523;
const heianHorseNames = [
  "ロードクロンヌ","ヴァルツァーシャル","タイトニット","メリークリスマス",
  "ヴァンヤール","サイモンザナドゥ","ポッドロゴ","ナルカミ",
  "ゼットリアン","シュラザック","ジューンアヲニヨシ","リアライズカミオン",
  "チュウワクリスエス","アクションプラン","キョウキランブ","ハグ"
];
const heianNameSet=new Set(heianHorseNames.map(normalizeName));
const heianProfiles=[...new Map(fetchedProfiles
  .filter(profile=>heianProfileCnames.includes(profile.profileCname)&&heianNameSet.has(normalizeName(profile.name)))
  .map(profile=>[normalizeName(profile.name),profile])).values()];
const heianPriorRuns=heianProfiles.flatMap(profile=>
  (profile.runs||[])
    .filter(run=>dateKey(run.date)<heianTargetDate&&run.raceCname)
    .sort((a,b)=>dateKey(b.date)-dateKey(a.date))
    .slice(0,5)
    .map(run=>({...run,profileName:profile.name}))
);
const heianNeededRaceCnames=[...new Set([heianRaceCname,...heianPriorRuns.map(run=>run.raceCname)])];
await fetchRacePages(heianNeededRaceCnames.filter(cname=>!resultByRace.has(cname)));

const heianPredictions=[];
const heianHistoryDiagnostics=[];
for(const profile of heianProfiles){
  const priorRuns=heianPriorRuns.filter(run=>normalizeName(run.profileName)===normalizeName(profile.name));
  const validPrior=priorRuns.map(run=>{
    const rows=resultByRace.get(run.raceCname)||{};
    const match=Object.entries(rows).find(([name])=>normalizeName(name)===normalizeName(profile.name));
    return match?{...run,...match[1]}:run;
  }).filter(run=>validPositionRun(run)&&positionRate(run,"first")!==null).slice(0,5);
  heianHistoryDiagnostics.push({horse:profile.name,priorStarts:priorRuns.length,validFirstCornerRuns:validPrior.length});
  if(validPrior.length>=3){
    const predictedRate=median(validPrior.map(run=>positionRate(run,"first")));
    heianPredictions.push({horse:profile.name,predictedStyle:styleFromRate(predictedRate),styleProbabilities:styleProbabilitiesFromRates(validPrior.map(run=>positionRate(run,"first"))),validPriorRuns:validPrior.length});
  }
}
const heianActualRows=resultByRace.get(heianRaceCname)||{};
const heianActualByHorseNo=new Map();
for(const [horseName,value] of Object.entries(heianActualRows)){
  const horseNo=Number(value.horseNo);
  const firstCornerPosition=firstRecordedPosition(value)??NaN;
  if(horseNo>0&&horseNo<=16&&firstCornerPosition>0&&firstCornerPosition<=16){
    heianActualByHorseNo.set(horseNo,{horseNo,horse:horseName,actualStyle:styleFromRate(firstCornerPosition/16)});
  }
}
const heianActualStyles=[...heianActualByHorseNo.values()];
const heianActualByName=new Map(heianActualStyles.map(row=>[normalizeName(row.horse),row.actualStyle]));
const heianStyleComparisons=heianPredictions.map(row=>{
  const actualStyle=heianActualByName.get(normalizeName(row.horse))||null;
  return {horse:row.horse,predictedStyle:row.predictedStyle,actualStyle,correct:actualStyle===null?null:row.predictedStyle===actualStyle};
});
const heianStyleCorrect=heianStyleComparisons.filter(row=>row.correct===true).length;

const heianFullFieldBacktest={
  raceCname:heianRaceCname,
  expectedRunners:16,
  profilesFound:heianProfiles.length,
  predictedRunners:heianPredictions.length,
  actualFirstCornerRunners:heianActualStyles.length,
  predictedScenario:scenarioFor(heianPredictions.map(row=>row.predictedStyle)),
flexibleExpectedStyleCounts:Object.fromEntries(Object.entries(expectedStyleCounts(heianPredictions)).map(([style,value])=>[style,Number(value.toFixed(2))])),
flexibleExpectedScenario:scenarioForExpectedCounts(expectedStyleCounts(heianPredictions)),
flexibleScenarioCorrect:heianPredictions.length>=8&&heianActualStyles.length>=12?scenarioForExpectedCounts(expectedStyleCounts(heianPredictions))===scenarioFor(heianActualStyles.map(row=>row.actualStyle)):null,
  actualScenario:scenarioFor(heianActualStyles.map(row=>row.actualStyle)),
  scenarioCorrect:heianPredictions.length>=8&&heianActualStyles.length>=12
    ?scenarioFor(heianPredictions.map(row=>row.predictedStyle))===scenarioFor(heianActualStyles.map(row=>row.actualStyle))
    :null,
  predictedStyleCounts:Object.fromEntries(["escape","front","stalker","closer"].map(style=>[
    style,heianPredictions.filter(row=>row.predictedStyle===style).length
  ])),
  actualStyleCounts:Object.fromEntries(["escape","front","stalker","closer"].map(style=>[
    style,heianActualStyles.filter(row=>row.actualStyle===style).length
  ])),
  individualStyleComparison:{matched:heianStyleComparisons.filter(row=>row.correct!==null).length,correct:heianStyleCorrect,accuracyPercent:heianStyleComparisons.some(row=>row.correct!==null)?Number((heianStyleCorrect/heianStyleComparisons.filter(row=>row.correct!==null).length*100).toFixed(1)):null},
  styleComparisons:heianStyleComparisons,
  predictionDetails:heianPredictions,
  historyDiagnostics:heianHistoryDiagnostics
};
if(heianProfiles.length!==16||heianPredictions.length<8||heianActualStyles.length<12){
  const missingHorseNames=heianHorseNames.filter(name=>!heianProfiles.some(profile=>normalizeName(profile.name)===normalizeName(name)));
  const heianProfileAttempts=fetchedProfiles
    .filter(profile=>heianProfileCnames.includes(profile.profileCname))
    .map(profile=>({cname:profile.profileCname,name:profile.name||"",ok:Boolean(profile.ok),error:profile.error||profile.message||""}));
  throw new Error("Heian Stakes full-field backtest has insufficient verified coverage: "+
    JSON.stringify({backtest:heianFullFieldBacktest,missingHorseNames,heianProfileAttempts}));
}

// Independent full-field verification: 2026-07-12 Aso Stakes (Kokura, dirt 1700m).
// The 11 starters' profile CNAMEs were individually resolved from official JRA horse pages.
// Only starts before 2026-07-12 are used for predictions.
const asoRaceCname = "pw01sde1010202602061120260712/A6";
const asoTargetDate = 20260712;
const asoHorseNames = [
  "レイナデアルシーラ","スナークラファエロ","シュラザック","ジンセイ",
  "ゴッドブルービー","メイショウズイウン","フェルヴェンテ","モックモック",
  "モンブランミノル","サンライズアリオン","メルキオル"
];
const asoNameSet = new Set(asoHorseNames.map(normalizeName));
// Use the official JRA result-page links resolved before the bulk profile fetch.
// Match the independently verified official JRA profile cohort by normalized horse name.
 // A horse can have multiple desktop/mobile CNAME aliases; restricting this field
 // to the exact result-page alias can drop a valid, already-fetched official profile.
 const asoProfiles = [...new Map(successfulProfiles
   .filter(profile => asoNameSet.has(normalizeName(profile.name)))
   .map(profile => [normalizeName(profile.name), profile])
 ).values()];
const asoPriorRuns = asoProfiles.flatMap(profile =>
  (profile.runs || [])
    .filter(run => dateKey(run.date) < asoTargetDate && run.raceCname)
    .sort((a,b) => dateKey(b.date)-dateKey(a.date))
    .slice(0,5)
    .map(run => ({...run,profileName:profile.name}))
);
const asoNeededRaceCnames = [...new Set([asoRaceCname,...asoPriorRuns.map(run=>run.raceCname)])];
await fetchRacePages(asoNeededRaceCnames.filter(cname=>!resultByRace.has(cname)));

const asoPredictions = [];
const asoHistoryDiagnostics = [];
for (const profile of asoProfiles) {
  const priorRuns = asoPriorRuns.filter(run=>normalizeName(run.profileName)===normalizeName(profile.name));
  const validPrior = priorRuns.map(run => {
    const rows = resultByRace.get(run.raceCname) || {};
    const match = Object.entries(rows).find(([name])=>normalizeName(name)===normalizeName(profile.name));
    return match ? {...run,...match[1]} : run;
  }).filter(run=>validPositionRun(run)&&positionRate(run,"first")!==null).slice(0,5);
  asoHistoryDiagnostics.push({horse:profile.name,priorStarts:priorRuns.length,validFirstCornerRuns:validPrior.length});
  if (validPrior.length>=3) {
    const predictedRate = median(validPrior.map(run=>positionRate(run,"first")));
    asoPredictions.push({horse:profile.name,predictedStyle:styleFromRate(predictedRate),styleProbabilities:styleProbabilitiesFromRates(validPrior.map(run=>positionRate(run,"first"))),validPriorRuns:validPrior.length});
  }
}
const asoActualRows = resultByRace.get(asoRaceCname) || {};
const asoActualByHorseNo = new Map();
for (const [horseName,value] of Object.entries(asoActualRows)) {
  const horseNo = Number(value.horseNo);
  const firstCornerPosition = firstRecordedPosition(value)??NaN;
  if (horseNo>0 && horseNo<=11 && firstCornerPosition>0 && firstCornerPosition<=11) {
    asoActualByHorseNo.set(horseNo,{horseNo,horse:horseName,actualStyle:styleFromRate(firstCornerPosition/11)});
  }
}
const asoActualStyles = [...asoActualByHorseNo.values()];
const asoActualByName = new Map(asoActualStyles.map(row=>[normalizeName(row.horse),row.actualStyle]));
const asoStyleComparisons = asoPredictions.map(row=>{
  const actualStyle = asoActualByName.get(normalizeName(row.horse)) || null;
  return {horse:row.horse,predictedStyle:row.predictedStyle,actualStyle,correct:actualStyle===null?null:row.predictedStyle===actualStyle};
});
const asoStyleMatched = asoStyleComparisons.filter(row=>row.correct!==null);
const asoFullFieldBacktest = {
  raceCname:asoRaceCname,
  expectedRunners:11,
  profilesFound:asoProfiles.length,
  predictedRunners:asoPredictions.length,
  actualFirstCornerRunners:asoActualStyles.length,
  predictedScenario:scenarioFor(asoPredictions.map(row=>row.predictedStyle)),
flexibleExpectedStyleCounts:Object.fromEntries(Object.entries(expectedStyleCounts(asoPredictions)).map(([style,value])=>[style,Number(value.toFixed(2))])),
flexibleExpectedScenario:scenarioForExpectedCounts(expectedStyleCounts(asoPredictions)),
flexibleScenarioCorrect:asoPredictions.length>=8&&asoActualStyles.length>=9?scenarioForExpectedCounts(expectedStyleCounts(asoPredictions))===scenarioFor(asoActualStyles.map(row=>row.actualStyle)):null,
  actualScenario:scenarioFor(asoActualStyles.map(row=>row.actualStyle)),
  scenarioCorrect:asoPredictions.length>=8 && asoActualStyles.length>=9
    ? scenarioFor(asoPredictions.map(row=>row.predictedStyle))===scenarioFor(asoActualStyles.map(row=>row.actualStyle))
    : null,
  predictedStyleCounts:Object.fromEntries(["escape","front","stalker","closer"].map(style=>[
    style,asoPredictions.filter(row=>row.predictedStyle===style).length
  ])),
  actualStyleCounts:Object.fromEntries(["escape","front","stalker","closer"].map(style=>[
    style,asoActualStyles.filter(row=>row.actualStyle===style).length
  ])),
  individualStyleComparison:{
    matched:asoStyleMatched.length,
    correct:asoStyleMatched.filter(row=>row.correct).length,
    accuracyPercent:asoStyleMatched.length?Number((asoStyleMatched.filter(row=>row.correct).length/asoStyleMatched.length*100).toFixed(1)):null
  },
  styleComparisons:asoStyleComparisons,
  predictionDetails:asoPredictions,
  historyDiagnostics:asoHistoryDiagnostics
};
if (asoProfiles.length!==11 || asoPredictions.length<8 || asoActualStyles.length!==11) {
  const missingHorseNames=asoHorseNames.filter(name=>!asoProfiles.some(profile=>normalizeName(profile.name)===normalizeName(name)));
  const profileAttempts=fetchedProfiles
    .filter(profile=>asoProfileCnames.includes(profile.profileCname))
    .map(profile=>({cname:profile.profileCname,name:profile.name||"",ok:Boolean(profile.ok),error:profile.error||profile.message||""}));
  throw new Error("Aso Stakes full-field backtest has insufficient verified coverage: "+
    JSON.stringify({...asoFullFieldBacktest,missingHorseNames,profileAttempts}));
}


 // Independent full-field verification: 2026-07-12 Kokura 7R (dirt 1700m).
 // Horse 9 later stopped, but its official first-corner position is recorded and remains part of first-corner coverage.
 const kokura7RaceCname="pw01sde0110202602060720260712/B3",kokura7TargetDate=20260712;
 const kokura7HorseNames=["オオツカ","ラブインアクション","コルヴァス","メイショウオグマ","キリオス","タマモスカイ","テーオーノーベル","ジュンプリメーロ","ヴィエントデコラ","エアフォースワン","リアルペガサス","ニシノミチアキ","セルジュバローズ","ジェバーダ","キアヌ"];
 const kokura7NameSet=new Set(kokura7HorseNames.map(normalizeName));
 const kokura7Profiles=fetchedProfiles.filter(p=>kokura7ProfileCnames.includes(p.profileCname)&&kokura7NameSet.has(normalizeName(p.name)));
 const kokura7PriorRuns=kokura7Profiles.flatMap(p=>(p.runs||[]).filter(run=>dateKey(run.date)<kokura7TargetDate&&run.raceCname).sort((a,b)=>dateKey(b.date)-dateKey(a.date)).slice(0,5).map(run=>({...run,profileName:p.name})));
 const kokura7Needed=[...new Set([kokura7RaceCname,...kokura7PriorRuns.map(run=>run.raceCname)])];
 await fetchRacePages(kokura7Needed.filter(c=>!resultByRace.has(c))); 
 const kokura7Predictions=[],kokura7HistoryDiagnostics=[];
 for(const p of kokura7Profiles){
   const prior=kokura7PriorRuns.filter(run=>normalizeName(run.profileName)===normalizeName(p.name));
   const valid=prior.map(run=>{const rows=resultByRace.get(run.raceCname)||{};const match=Object.entries(rows).find(([name])=>normalizeName(name)===normalizeName(p.name));return match?{...run,...match[1]}:run;}).filter(run=>validPositionRun(run)&&positionRate(run,"first")!==null).slice(0,5);
   kokura7HistoryDiagnostics.push({horse:p.name,priorStarts:prior.length,validFirstCornerRuns:valid.length});
   if(valid.length>=3)kokura7Predictions.push({horse:p.name,predictedStyle:styleFromRate(median(valid.map(run=>positionRate(run,"first")))),styleProbabilities:styleProbabilitiesFromRates(valid.map(run=>positionRate(run,"first"))),validPriorRuns:valid.length});
 }
 const kokura7ActualRows=resultByRace.get(kokura7RaceCname)||{},kokura7ActualByHorseNo=new Map();
 for(const [name,v] of Object.entries(kokura7ActualRows)){const n=Number(v.horseNo),pos=firstRecordedPosition(v)??NaN;if(n>0&&n<=15&&pos>0&&pos<=15)kokura7ActualByHorseNo.set(n,{horseNo:n,horse:name,actualStyle:styleFromRate(pos/15)});}
 const kokura7ActualStyles=[...kokura7ActualByHorseNo.values()];
 const kokura7ActualByName=new Map(kokura7ActualStyles.map(x=>[normalizeName(x.horse),x.actualStyle]));
 const kokura7Comparisons=kokura7Predictions.map(x=>{const a=kokura7ActualByName.get(normalizeName(x.horse))||null;return {horse:x.horse,predictedStyle:x.predictedStyle,actualStyle:a,correct:a===null?null:x.predictedStyle===a};});
 const kokura7Matched=kokura7Comparisons.filter(x=>x.correct!==null);
 const kokura7FullFieldBacktest={raceCname:kokura7RaceCname,expectedRunners:15,profilesFound:kokura7Profiles.length,predictedRunners:kokura7Predictions.length,predictionCoveragePercent:Number((kokura7Predictions.length/15*100).toFixed(1)),insufficientHistoryRunners:kokura7HistoryDiagnostics.filter(row=>row.validFirstCornerRuns<3).map(row=>({horse:row.horse,validFirstCornerRuns:row.validFirstCornerRuns,required:3})),actualFirstCornerRunners:kokura7ActualStyles.length,predictedScenario:scenarioFor(kokura7Predictions.map(x=>x.predictedStyle)),
flexibleExpectedStyleCounts:Object.fromEntries(Object.entries(expectedStyleCounts(kokura7Predictions)).map(([style,value])=>[style,Number(value.toFixed(2))])),
flexibleExpectedScenario:scenarioForExpectedCounts(expectedStyleCounts(kokura7Predictions)),
flexibleScenarioCorrect:kokura7Predictions.length>=8&&kokura7ActualStyles.length>=11?scenarioForExpectedCounts(expectedStyleCounts(kokura7Predictions))===scenarioFor(kokura7ActualStyles.map(x=>x.actualStyle)):null,actualScenario:scenarioFor(kokura7ActualStyles.map(x=>x.actualStyle)),scenarioCorrect:kokura7Predictions.length>=8&&kokura7ActualStyles.length>=11?scenarioFor(kokura7Predictions.map(x=>x.predictedStyle))===scenarioFor(kokura7ActualStyles.map(x=>x.actualStyle)):null,predictedStyleCounts:Object.fromEntries(["escape","front","stalker","closer"].map(k=>[k,kokura7Predictions.filter(x=>x.predictedStyle===k).length])),actualStyleCounts:Object.fromEntries(["escape","front","stalker","closer"].map(k=>[k,kokura7ActualStyles.filter(x=>x.actualStyle===k).length])),individualStyleComparison:{matched:kokura7Matched.length,correct:kokura7Matched.filter(x=>x.correct).length,accuracyPercent:kokura7Matched.length?Number((kokura7Matched.filter(x=>x.correct).length/kokura7Matched.length*100).toFixed(1)):null},styleComparisons:kokura7Comparisons,predictionDetails:kokura7Predictions,historyDiagnostics:kokura7HistoryDiagnostics};
 if(kokura7Profiles.length!==15||kokura7Predictions.length<8)throw new Error("Kokura 7R full-field backtest has insufficient profile/prediction coverage: "+JSON.stringify(kokura7FullFieldBacktest));
 // All 15 official first-corner positions are available. A horse with fewer than three
 // verified prior runs remains unclassified rather than receiving a guessed style.

// Independent full-field verification: 2026-12-06 Champions Cup (dirt 1800m, G1).
// Only each runner's JRA results before the target date are used for style prediction.
const championsCupTargetDate = 20261206;
const championsCupHorseNames = [
  "ミッキーファイト","ウィルソンテソーロ","パイロマンサー","ラムジェット",
  "ロードクロンヌ","シルバーレシオ","ドンインザムード","テンカジョウ",
  "ペリエール","ムルソー","カズタンジャー","ヴァルツァーシャル",
  "ダブルハートボンド","ハピ","バトルクライ","ルヴァレドクール"
];
const championsCupNameSet = new Set(championsCupHorseNames.map(normalizeName));
const championsCupProfiles = [...new Map(fetchedProfiles
  .filter(profile=>championsCupProfileCnames.includes(profile.profileCname) &&
    championsCupNameSet.has(normalizeName(profile.name)))
  .map(profile=>[normalizeName(profile.name),profile])).values()];
if (championsCupProfiles.length !== 16) {
  throw new Error("Champions Cup JRA profile coverage incomplete: " +
    championsCupProfiles.length + "/16; found=" +
    JSON.stringify(championsCupProfiles.map(profile=>profile.name)));
}
const championsCupPriorRuns = championsCupProfiles.flatMap(profile =>
  (profile.runs||[])
    .filter(run=>dateKey(run.date)<championsCupTargetDate && run.raceCname)
    .sort((a,b)=>dateKey(b.date)-dateKey(a.date))
    .slice(0,5)
    .map(run=>({...run,profileName:profile.name}))
);
const championsCupNeededRaceCnames = [...new Set([
  championsCupRaceCname,...championsCupPriorRuns.map(run=>run.raceCname)
])];
await fetchRacePages(championsCupNeededRaceCnames.filter(cname=>!resultByRace.has(cname)));
const championsCupPredictions = [];
const championsCupHistoryDiagnostics = [];
for (const profile of championsCupProfiles) {
  const priorRuns = championsCupPriorRuns.filter(run=>
    normalizeName(run.profileName)===normalizeName(profile.name));
  const validPrior = priorRuns.map(run=>{
    const rows=resultByRace.get(run.raceCname)||{};
    const match=Object.entries(rows).find(([name])=>
      normalizeName(name)===normalizeName(profile.name));
    return match?{...run,...match[1]}:run;
  }).filter(run=>validPositionRun(run)&&positionRate(run,"first")!==null).slice(0,5);
  championsCupHistoryDiagnostics.push({
    horse:profile.name,priorStarts:priorRuns.length,validFirstCornerRuns:validPrior.length
  });
  if(validPrior.length>=3) {
    championsCupPredictions.push({
      horse:profile.name,
      predictedStyle:styleFromRate(median(validPrior.map(run=>positionRate(run,"first")))),
      styleProbabilities:styleProbabilitiesFromRates(validPrior.map(run=>positionRate(run,"first"))),
      validPriorRuns:validPrior.length
    });
  }
}
const championsCupActualRows=resultByRace.get(championsCupRaceCname)||{};
const championsCupActualByHorseNo=new Map();
for(const [name,value] of Object.entries(championsCupActualRows)) {
  const horseNo=Number(value.horseNo);
  const firstCornerPosition=firstRecordedPosition(value)??NaN;
  if(horseNo>0&&horseNo<=16&&firstCornerPosition>0&&firstCornerPosition<=16) {
    championsCupActualByHorseNo.set(horseNo,{
      horseNo,horse:name,actualStyle:styleFromRate(firstCornerPosition/16)
    });
  }
}
const championsCupActualStyles=[...championsCupActualByHorseNo.values()];
const championsCupActualByName=new Map(championsCupActualStyles.map(row=>
  [normalizeName(row.horse),row.actualStyle]));
const championsCupComparisons=championsCupPredictions.map(row=>{
  const actualStyle=championsCupActualByName.get(normalizeName(row.horse))||null;
  return {horse:row.horse,predictedStyle:row.predictedStyle,actualStyle,
    correct:actualStyle===null?null:row.predictedStyle===actualStyle};
});
const championsCupMatched=championsCupComparisons.filter(row=>row.correct!==null);
const championsCupFullFieldBacktest={
  raceCname:championsCupRaceCname,
  expectedRunners:16,
  profilesFound:championsCupProfiles.length,
  predictedRunners:championsCupPredictions.length,
  predictionCoveragePercent:Number((championsCupPredictions.length/16*100).toFixed(1)),
  insufficientHistoryRunners:championsCupHistoryDiagnostics
    .filter(row=>row.validFirstCornerRuns<3)
    .map(row=>({horse:row.horse,validFirstCornerRuns:row.validFirstCornerRuns,required:3})),
  actualFirstCornerRunners:championsCupActualStyles.length,
  predictedScenario:scenarioFor(championsCupPredictions.map(row=>row.predictedStyle)),
  flexibleExpectedStyleCounts:Object.fromEntries(Object.entries(expectedStyleCounts(championsCupPredictions))
    .map(([style,value])=>[style,Number(value.toFixed(2))])),
  flexibleExpectedScenario:scenarioForExpectedCounts(expectedStyleCounts(championsCupPredictions)),
  flexibleScenarioCorrect:championsCupPredictions.length>=8&&championsCupActualStyles.length>=12
    ?scenarioForExpectedCounts(expectedStyleCounts(championsCupPredictions))===
      scenarioFor(championsCupActualStyles.map(row=>row.actualStyle)):null,
  actualScenario:scenarioFor(championsCupActualStyles.map(row=>row.actualStyle)),
  scenarioCorrect:championsCupPredictions.length>=8&&championsCupActualStyles.length>=12
    ?scenarioFor(championsCupPredictions.map(row=>row.predictedStyle))===
      scenarioFor(championsCupActualStyles.map(row=>row.actualStyle)):null,
  individualStyleComparison:{
    matched:championsCupMatched.length,
    correct:championsCupMatched.filter(row=>row.correct).length,
    accuracyPercent:championsCupMatched.length
      ?Number((championsCupMatched.filter(row=>row.correct).length/championsCupMatched.length*100).toFixed(1)):null
  },
  styleComparisons:championsCupComparisons,
  predictionDetails:championsCupPredictions,
  historyDiagnostics:championsCupHistoryDiagnostics
};
if(championsCupProfiles.length!==16||championsCupPredictions.length<8) {
  throw new Error("Champions Cup prediction/profile coverage is insufficient: "+
    JSON.stringify(championsCupFullFieldBacktest));
}
// A prediction cohort can be complete while JRA blocks the target result page (HTTP 403).
// Keep that race explicitly unevaluated; never infer actual positions or count it as a pass.
if(championsCupActualStyles.length!==16) {
  console.warn("Champions Cup outcome comparison excluded: verified target result coverage "+
    championsCupActualStyles.length+"/16; prediction coverage remains "+
    championsCupPredictions.length+"/16. Missing official outcomes are not inferred.");
}

// Sensitivity check: confirm full-field scenario outcomes do not depend on one smoothing constant.
const fullFieldScenarioCases = [
  miyakoFullFieldBacktest,
  heianFullFieldBacktest,
  asoFullFieldBacktest,
  kokura7FullFieldBacktest,
  championsCupFullFieldBacktest
];
const fullFieldScenarioSensitivity = [0,0.25,0.5,1,2].map(alpha=>{
  const eligible=fullFieldScenarioCases.filter(item=>item.flexibleScenarioCorrect!==null);
  const outcomes=eligible.map(item=>{
    const counts=Object.fromEntries(["escape","front","stalker","closer"].map(style=>[style,0]));
    for(const row of item.predictionDetails||[]){
      const n=Number(row.validPriorRuns)||0;
      const probabilities=row.styleProbabilities||{};
      const rawCounts=Object.fromEntries(Object.keys(counts).map(style=>[
        style,Math.max(0,(Number(probabilities[style])||0)*(n+2)-0.5)
      ]));
      const denominator=n+4*alpha;
      if(denominator>0)for(const style of Object.keys(counts)){
        counts[style]+=(rawCounts[style]+alpha)/denominator;
      }
    }
    const predicted=scenarioForExpectedCounts(counts);
    return {predicted,actual:item.actualScenario,correct:predicted===item.actualScenario};
  });
  return {smoothingAlpha:alpha,eligibleRaces:eligible.length,correct:outcomes.filter(item=>item.correct).length,
    accuracyPercent:eligible.length?Number((outcomes.filter(item=>item.correct).length/eligible.length*100).toFixed(1)):null,
    outcomes};
});
const fullFieldFixedScenarioAccuracy={
  eligibleRaces:fullFieldScenarioCases.filter(item=>item.scenarioCorrect!==null).length,
  correct:fullFieldScenarioCases.filter(item=>item.scenarioCorrect===true).length,
  accuracyPercent:fullFieldScenarioCases.some(item=>item.scenarioCorrect!==null)
    ?Number((fullFieldScenarioCases.filter(item=>item.scenarioCorrect===true).length/
      fullFieldScenarioCases.filter(item=>item.scenarioCorrect!==null).length*100).toFixed(1)):null
};

const scenarioCoverage = [...raceCoverageMap.entries()].map(([raceCname,item])=>{
  const rows=resultByRace.get(raceCname)||{};
  const actualRowsByHorseNo=new Map();
  for(const [horseName,value] of Object.entries(rows)){
    const horseNo=Number(value?.horseNo);
    const firstCornerPosition=Array.isArray(value.cornerPositions)?Number(value.cornerPositions[0]):NaN;
    if(horseNo>0&&Array.isArray(value.cornerPositions)&&value.cornerPositions.length>=2&&
      Array.isArray(value.cornerNumbers)&&value.cornerNumbers.length===value.cornerPositions.length&&
      firstCornerPosition>0&&firstCornerPosition<=item.fieldSize){
      actualRowsByHorseNo.set(horseNo,{horseName,value,firstCornerPosition});
    }
  }
  const actualRows=[...actualRowsByHorseNo.values()];
  const actualStyles=actualRows.map(({firstCornerPosition})=>
    styleFromRate(firstCornerPosition/item.fieldSize));
  const countStyles=values=>Object.fromEntries(["escape","front","stalker","closer"].map(style=>[
    style,values.filter(value=>value===style).length
  ]));
  const raceObservations=observations.filter(row=>row.raceCname===raceCname);
  const flexibleExpectedStyleCounts=expectedStyleCounts(raceObservations.map(row=>({
    styleProbabilities:styleProbabilitiesFromRates(row.priorStyleRates)
  })));
  const flexibleExpectedScenario=scenarioForExpectedCounts(flexibleExpectedStyleCounts);
  return {
    raceCname,
    testedRunners:item.testedRunners,
    fieldSize:item.fieldSize,
    coverage:Number((item.testedRunners/item.fieldSize*100).toFixed(1)),
    predictedScenario:scenarioFor(item.predictedStyles),
    flexibleExpectedStyleCounts:Object.fromEntries(Object.entries(flexibleExpectedStyleCounts).map(([style,value])=>[style,Number(value.toFixed(2))])),
    flexibleExpectedScenario,
    potentialEscapeScenario:scenarioFor(item.potentialEscapeStyles),
    repeatEscapeScenario:scenarioFor(item.repeatEscapeStyles),
    sameSurfaceScenario:scenarioFor(item.sameSurfaceStyles),
    sameSurfaceDistanceScenario:scenarioFor(item.sameSurfaceDistanceStyles),
    predictedStyleCounts:countStyles(item.predictedStyles),
    sameSurfaceStyleCounts:countStyles(item.sameSurfaceStyles),
    sameSurfaceDistanceStyleCounts:countStyles(item.sameSurfaceDistanceStyles),
    potentialEscapeStyleCounts:countStyles(item.potentialEscapeStyles),
    repeatEscapeStyleCounts:countStyles(item.repeatEscapeStyles),
    actualFullFieldScenario:actualStyles.length>=Math.ceil(item.fieldSize*0.75)?scenarioFor(actualStyles):null,
    flexibleScenarioCorrect:raceObservations.length>=8&&actualStyles.length>=Math.ceil(item.fieldSize*0.75)
      ?flexibleExpectedScenario===scenarioFor(actualStyles):null,
    actualFirstCornerDataCount:actualStyles.length,
    actualStyleCounts:countStyles(actualStyles),
    actualCornerDataCount:actualStyles.length,
    actualFullFieldHorses:actualRows.map(({horseName,value,firstCornerPosition})=>({
      horseNo:Number(value.horseNo),
      horseName,
      actualStyle:styleFromRate(firstCornerPosition/item.fieldSize)
    })).sort((a,b)=>a.horseNo-b.horseNo),
    testedHorsePredictions:raceObservations.map(row=>({
      horse:row.horse,
      predictedStyle:row.predicted,
      potentialEscapeStyle:row.potentialEscapeStyle,
      repeatEscapeStyle:row.repeatEscapeStyle,
      actualStyle:row.actual,
      predictedPositionRate:Number(row.predictedRate.toFixed(3)),
      actualPositionRate:Number(row.actualRate.toFixed(3))
    }))
  };
});
const scenarioEligible=scenarioCoverage.filter(item=>item.testedRunners>=8&&item.coverage>=50&&item.actualFullFieldScenario);
const scenarioBacktest={
  eligibleRaces:scenarioEligible.length,
  availableRaceGroups:scenarioCoverage.length,
  correct:scenarioEligible.filter(item=>item.predictedScenario===item.actualFullFieldScenario).length,
  accuracyPercent:scenarioEligible.length?Number((scenarioEligible.filter(item=>item.predictedScenario===item.actualFullFieldScenario).length/scenarioEligible.length*100).toFixed(1)):null,
  flexibleCorrect:scenarioEligible.filter(item=>item.flexibleExpectedScenario===item.actualFullFieldScenario).length,
  flexibleAccuracyPercent:scenarioEligible.length?Number((scenarioEligible.filter(item=>item.flexibleExpectedScenario===item.actualFullFieldScenario).length/scenarioEligible.length*100).toFixed(1)):null,
  accuracyByScope:Object.fromEntries([
    ["all","predictedScenario"],
    ["sameSurface","sameSurfaceScenario"],
    ["sameSurfaceDistance","sameSurfaceDistanceScenario"]
  ].map(([scope,key])=>{
    const correct= scenarioEligible.filter(item=>item[key]===item.actualFullFieldScenario).length;
    return [scope,{correct,accuracyPercent:scenarioEligible.length?Number((correct/scenarioEligible.length*100).toFixed(1)):null}];
  })),
  coverageSamples:scenarioCoverage.sort((a,b)=>b.coverage-a.coverage).slice(0,20)
};

// Compare each horse's historical baseline with its actual position in the target race,
// grouped by the independently predicted whole-field pace scenario and historical stability.
// This is diagnostic only: no same-race outcomes are used to alter another runner's prediction.
const contextResidualDiagnostics = (() => {
  const stabilityByRaceHorse = new Map(observations.map(row => {
    const counts = Object.fromEntries(styles.map(style => [style, 0]));
    row.priorStyleRates.forEach(rate => { counts[styleFromRate(rate)] += 1; });
    const total = row.priorStyleRates.length;
    const dominantShare = total ? Math.max(...Object.values(counts)) / total : 0;
    return [row, dominantShare >= 0.6 ? "stable" : dominantShare >= 0.4 ? "mixed" : "variable"];
  }));
  const grouped = new Map();
  for (const [raceCname, item] of raceCoverageMap.entries()) {
    const raceRows = observations.filter(row => row.raceCname === raceCname);
    const scenario = scenarioFor(item.predictedStyles);
    for (const row of raceRows) {
      const stability = stabilityByRaceHorse.get(row);
      const key = scenario + "|" + (stability || "unknown");
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push({
        correct: row.predicted === row.actual,
        signedPositionError: row.actualRate - row.predictedRate,
        absolutePositionError: Math.abs(row.actualRate - row.predictedRate)
      });
    }
  }
  const summarize = rows => ({
    observations: rows.length,
    styleAccuracyPercent: rows.length
      ? Number((rows.filter(row => row.correct).length / rows.length * 100).toFixed(1)) : null,
    meanSignedPositionError: rows.length
      ? Number((rows.reduce((sum,row)=>sum+row.signedPositionError,0) / rows.length).toFixed(4)) : null,
    meanAbsolutePositionError: rows.length
      ? Number((rows.reduce((sum,row)=>sum+row.absolutePositionError,0) / rows.length).toFixed(4)) : null,
    reportable: rows.length >= 20
  });
  return {
    grouping: "whole-race baseline scenario (high/average/slow) × historical stability (stable/mixed/variable)",
    minimumRowsForInterpretation: 20,
    groups: Object.fromEntries([...grouped.entries()].sort(([a],[b])=>a.localeCompare(b))
      .map(([key,rows])=>[key,summarize(rows)])),
    caution: "descriptive only; no contextual position adjustment is applied to production predictions"
  };
})();
// Strict chronological test of whether whole-race pace context can improve each
// runner's expected position. Train residuals only on earlier race dates; hold out
// every runner from the same date together. Never use target-race outcomes as inputs.
const chronologicalContextAdjustment = (() => {
  const styleKeys = ["escape","front","stalker","closer"];
  const stabilityOf = row => {
    const counts = Object.fromEntries(styleKeys.map(style => [style, 0]));
    row.priorStyleRates.forEach(rate => { counts[styleFromRate(rate)] += 1; });
    const total = row.priorStyleRates.length;
    const share = total ? Math.max(...Object.values(counts)) / total : 0;
    return share >= 0.6 ? "stable" : share >= 0.4 ? "mixed" : "variable";
  };
  const contextRows = observations.map(row => {
    const race = raceCoverageMap.get(row.raceCname);
    return race ? {
      row,
      date: dateKey(row.date),
      scenario: scenarioFor(race.predictedStyles),
      stability: stabilityOf(row)
    } : null;
  }).filter(item => item && item.date);
  const dates = [...new Set(contextRows.map(item => item.date))].sort((a,b)=>a-b);
  const minimumGroupRows = 20;
  const minimumScenarioRows = 30;
  const evaluated = [];
  const adjustmentSources = { stabilityAndScenario: 0, scenarioFallback: 0, noAdjustment: 0 };
  for (const targetDate of dates) {
    const training = contextRows.filter(item => item.date < targetDate);
    const heldOut = contextRows.filter(item => item.date === targetDate);
    const residuals = values => values.map(item => item.row.actualRate - item.row.predictedRate);
    const medianOrNull = values => values.length ? median(values) : null;
    for (const item of heldOut) {
      const matching = training.filter(candidate =>
        candidate.scenario === item.scenario && candidate.stability === item.stability);
      const scenarioOnly = training.filter(candidate => candidate.scenario === item.scenario);
      let correction = null;
      let source = "noAdjustment";
      if (matching.length >= minimumGroupRows) {
        correction = medianOrNull(residuals(matching));
        source = "stabilityAndScenario";
      } else if (scenarioOnly.length >= minimumScenarioRows) {
        correction = medianOrNull(residuals(scenarioOnly));
        source = "scenarioFallback";
      }
      adjustmentSources[source]++;
      const baseRate = item.row.predictedRate;
      const adjustedRate = correction === null ? baseRate : Math.max(0,Math.min(1,baseRate+correction));
      evaluated.push({
        date: targetDate,
        actual: item.row.actual,
        basePredicted: item.row.predicted,
        adjustedPredicted: styleFromRate(adjustedRate),
        baseRate,
        adjustedRate,
        actualRate: item.row.actualRate,
        correction: correction || 0,
        source
      });
    }
  }
  const summarize = (rows,key) => ({
    observations: rows.length,
    styleAccuracyPercent: rows.length
      ? Number((rows.filter(row=>row[key]===row.actual).length/rows.length*100).toFixed(1)) : null,
    positionMae: rows.length
      ? Number((rows.reduce((sum,row)=>sum+Math.abs(row[key==="basePredicted"?"baseRate":"adjustedRate"]-row.actualRate),0)/rows.length).toFixed(4)) : null
  });
  return {
    observations: evaluated.length,
    baseline: summarize(evaluated,"basePredicted"),
    contextAdjusted: summarize(evaluated,"adjustedPredicted"),
    correctionSources: adjustmentSources,
    minimumGroupRows,
    minimumScenarioRows,
    heldOutByWholeDate: true,
    noFutureData: true,
    caution: "experimental only; use in production only if chronological accuracy and position MAE both improve"
  };
})();
const classifyWith = (rate, thresholds) => rate <= thresholds.escape ? "escape" :
  rate <= thresholds.front ? "front" : rate <= thresholds.stalker ? "stalker" : "closer";
const thresholdCandidates = [];
for (let escape=0.10; escape<=0.25001; escape+=0.025) {
  for (let front=0.25; front<=0.45001; front+=0.025) {
    if (front<=escape) continue;
    for (let stalker=0.50; stalker<=0.80001; stalker+=0.025) {
      if (stalker<=front) continue;
      thresholdCandidates.push({escape:Number(escape.toFixed(3)),front:Number(front.toFixed(3)),stalker:Number(stalker.toFixed(3))});
    }
  }
}
const balancedAccuracy = (rows, thresholds) => {
  const recalls = styles.map(style => {
    const subset = rows.filter(row => row.actual===style);
    return subset.length ? subset.filter(row=>classifyWith(row.predictedRate,thresholds)===style).length/subset.length : null;
  }).filter(value=>value!==null);
  return recalls.length ? recalls.reduce((sum,value)=>sum+value,0)/recalls.length : 0;
};
// Chronological expanding-window calibration: never tune thresholds with
// outcomes from the target date or any later race. All runners on one date
// are held out together to prevent same-race leakage.
const chronologicalPredictions = [];
const chronologicalThresholds = [];
const chronologicalDates = [...new Set(observations.map(row=>dateKey(row.date)).filter(Boolean))].sort((a,b)=>a-b);
const minimumCalibrationRows = 60;
const minimumCalibrationPerStyle = 5;
for (const targetDate of chronologicalDates) {
  const training = observations.filter(row=>dateKey(row.date)>0&&dateKey(row.date)<targetDate);
  const heldOut = observations.filter(row=>dateKey(row.date)===targetDate);
  if (training.length<minimumCalibrationRows ||
      styles.some(style=>training.filter(row=>row.actual===style).length<minimumCalibrationPerStyle)) continue;
  let best = null;
  for (const thresholds of thresholdCandidates) {
    const score = balancedAccuracy(training,thresholds);
    const correct = training.filter(row=>classifyWith(row.predictedRate,thresholds)===row.actual).length;
    const distance = Math.abs(thresholds.escape-0.15)+Math.abs(thresholds.front-0.35)+Math.abs(thresholds.stalker-0.65);
    if (!best || score>best.score+1e-9 ||
        (Math.abs(score-best.score)<=1e-9 && correct>best.correct) ||
        (Math.abs(score-best.score)<=1e-9 && correct===best.correct && distance<best.distance)) {
      best={thresholds,score,correct,distance};
    }
  }
  chronologicalThresholds.push({date:targetDate,...best.thresholds});
  for (const row of heldOut) {
    chronologicalPredictions.push({...row,calibratedPredicted:classifyWith(row.predictedRate,best.thresholds)});
  }
}
const chronologicalCorrect=chronologicalPredictions.filter(row=>row.calibratedPredicted===row.actual).length;
const chronologicalByClass=Object.fromEntries(styles.map(style=>{
  const subset=chronologicalPredictions.filter(row=>row.actual===style);
  return [style,{actual:subset.length,correct:subset.filter(row=>row.calibratedPredicted===style).length}];
}));
const medianThreshold=key=>median(chronologicalThresholds.map(value=>value[key]));
const chronologicalThresholdSummary={
  escape:chronologicalThresholds.length?Number(medianThreshold("escape").toFixed(3)):null,
  front:chronologicalThresholds.length?Number(medianThreshold("front").toFixed(3)):null,
  stalker:chronologicalThresholds.length?Number(medianThreshold("stalker").toFixed(3)):null,
  calibratedDates:chronologicalThresholds.length,
  thresholdsVaried:styles.slice(0,3).some(key=>new Set(chronologicalThresholds.map(value=>value[key])).size>1)
};
const fallbackNoFirst=fallbackObservations.filter(row=>!row.targetHasFirstCorner);
const fallbackNoFirstMetrics={
  observations:fallbackNoFirst.length,
  modelAccuracyPercent:fallbackNoFirst.length?Number((fallbackNoFirst.filter(row=>row.predicted===row.actual).length/fallbackNoFirst.length*100).toFixed(1)):null,
  latestRunBaselineAccuracyPercent:fallbackNoFirst.length?Number((fallbackNoFirst.filter(row=>row.persistence===row.actual).length/fallbackNoFirst.length*100).toFixed(1)):null,
  positionMae:fallbackNoFirst.length?Number((fallbackNoFirst.reduce((sum,row)=>sum+Math.abs(row.predictedRate-row.actualRate),0)/fallbackNoFirst.length).toFixed(4)):null,
  latestRunPositionMae:fallbackNoFirst.length?Number((fallbackNoFirst.reduce((sum,row)=>sum+Math.abs(row.persistenceRate-row.actualRate),0)/fallbackNoFirst.length).toFixed(4)):null
};
const scopeMetrics=Object.fromEntries(["all","sameSurface","sameSurfaceDistance"].map(scope=>{
  const rows=observations.filter(row=>row.scopePredictions?.[scope]);
  const total=rows.length;
  const correct=rows.filter(row=>row.scopePredictions[scope].predicted===row.actual).length;
  const positionMae=total?rows.reduce((sum,row)=>sum+Math.abs(row.scopePredictions[scope].predictedRate-row.actualRate),0)/total:0;
  const usage=Object.fromEntries(["all","sameSurface","sameSurfaceDistance"].map(actualScope=>[
    actualScope,rows.filter(row=>row.scopePredictions[scope].actualScope===actualScope).length
  ]));
  return [scope,{
    observations:total,
    accuracyPercent:total?Number((correct/total*100).toFixed(1)):0,
    firstCornerPositionMae:Number(positionMae.toFixed(4)),
    actualDataScopeUsed:usage
  }];
}));
const signalMetrics=Object.fromEntries(["first","last","mean"].map(mode=>{
  const rows=observations.filter(row=>row.signals?.[mode]);
  const total=rows.length;
  const correct=rows.filter(row=>row.signals[mode].predicted===row.signals[mode].actual).length;
  const persistence=rows.filter(row=>row.signals[mode].persistence===row.signals[mode].actual).length;
  const positionMae=key=>total?rows.reduce((sum,row)=>sum+Math.abs(row.signals[mode][key]-row.signals[mode].actualRate),0)/total:0;
  return [mode,{
    observations:total,
    medianPredictionAccuracyPercent:total?Number((correct/total*100).toFixed(1)):0,
    latestRunBaselineAccuracyPercent:total?Number((persistence/total*100).toFixed(1)):0,
    medianPositionMae:Number(positionMae("predictedRate").toFixed(4)),
    latestRunPositionMae:Number(positionMae("persistenceRate").toFixed(4))
  }];
}));

// Stratify first-corner median vs mean by target surface and distance.
// This is diagnostic only; no production thresholds or scoring are changed.
const distanceBand = distance => {
  const value=Number(distance);
  if(!Number.isFinite(value)||value<=0)return "unknown";
  if(value<=1400)return "1200-1400m";
  if(value<=1800)return "1401-1800m";
  if(value<=2200)return "1801-2200m";
  return "2201m+";
};
const stratifiedGroups=new Map();
for(const row of observations){
  for(const [dimension,key] of [["surface",row.surface||"unknown"],["distance",distanceBand(row.distance)],["surfaceDistance",(row.surface||"unknown")+" "+distanceBand(row.distance)]]){
    const groupKey=dimension+"|"+key;
    if(!stratifiedGroups.has(groupKey))stratifiedGroups.set(groupKey,{dimension,group:key,rows:[]});
    stratifiedGroups.get(groupKey).rows.push(row);
  }
}
const stratifiedPositionMetrics=[...stratifiedGroups.values()].map(group=>{
  const rows=group.rows;
  const metric=mode=>{
    const valid=rows.filter(row=>row.signals?.[mode]);
    const total=valid.length;
    const correct=valid.filter(row=>row.signals[mode].predicted===row.signals[mode].actual).length;
    const mae=total?valid.reduce((sum,row)=>sum+Math.abs(row.signals[mode].predictedRate-row.signals[mode].actualRate),0)/total:null;
    return {observations:total,accuracyPercent:total?Number((correct/total*100).toFixed(1)):null,positionMae:total?Number(mae.toFixed(4)):null};
  };
  return {dimension:group.dimension,group:group.group,observations:rows.length,medianFirstCorner:metric("first"),meanFirstCorner:metric("mean")};
}).filter(group=>group.observations>=12).sort((a,b)=>a.dimension.localeCompare(b.dimension)||a.group.localeCompare(b.group));

const classificationMetrics = (rows,predictionKey) => {
  const confusion=Object.fromEntries(styles.map(actual=>[actual,Object.fromEntries(styles.map(predicted=>[
    predicted,rows.filter(row=>row.actual===actual&&row[predictionKey]===predicted).length
  ]))]));
  const perStyle=Object.fromEntries(styles.map(style=>{
    const actual=rows.filter(row=>row.actual===style).length;
    const predicted=rows.filter(row=>row[predictionKey]===style).length;
    const correct=confusion[style][style];
    const precision=predicted?correct/predicted:null;
    const recall=actual?correct/actual:null;
    const f1=precision!==null&&recall!==null&&precision+recall>0?2*precision*recall/(precision+recall):null;
    return [style,{actual,predicted,correct,precisionPercent:precision===null?null:Number((precision*100).toFixed(1)),recallPercent:recall===null?null:Number((recall*100).toFixed(1)),f1:f1===null?null:Number(f1.toFixed(3))}];
  }));
  const f1Values=Object.values(perStyle).map(item=>item.f1).filter(value=>value!==null);
  const recalls=Object.values(perStyle).map(item=>item.recallPercent).filter(value=>value!==null);
  const correct=rows.filter(row=>row[predictionKey]===row.actual).length;
  return {
    observations:rows.length,
    accuracyPercent:rows.length?Number((correct/rows.length*100).toFixed(1)):null,
    macroF1:f1Values.length?Number((f1Values.reduce((sum,value)=>sum+value,0)/f1Values.length).toFixed(3)):null,
    balancedAccuracyPercent:recalls.length?Number((recalls.reduce((sum,value)=>sum+value,0)/recalls.length).toFixed(1)):null,
    perStyle,confusion
  };
};
const fixedClassificationMetrics=classificationMetrics(observations,"predicted");
const calibratedClassificationRows=chronologicalPredictions.map(row=>({...row,prediction:row.calibratedPredicted}));
const calibratedClassificationMetrics=classificationMetrics(calibratedClassificationRows,"prediction");
const chronologicalMethodPredictions=[];
const chronologicalMethodSelections=[];
const chronologicalMethodDates=[...new Set(observations.map(row=>dateKey(row.date)).filter(Boolean))].sort((a,b)=>a-b);
const minimumMethodGroupRows=40;
const minimumMethodGlobalRows=60;
for(const targetDate of chronologicalMethodDates){
  const training=observations.filter(row=>dateKey(row.date)>0&&dateKey(row.date)<targetDate&&row.signals?.first&&row.signals?.mean);
  const heldOut=observations.filter(row=>dateKey(row.date)===targetDate&&row.signals?.first&&row.signals?.mean);
  if(training.length<minimumMethodGlobalRows)continue;
  for(const row of heldOut){
    const groupKey=(row.surface||"unknown")+"|"+distanceBand(row.distance);
    const groupTraining=training.filter(item=>(item.surface||"unknown")+"|"+distanceBand(item.distance)===groupKey);
    const pool=groupTraining.length>=minimumMethodGroupRows?groupTraining:training;
    const firstAccuracy=pool.filter(item=>item.signals.first.predicted===item.actual).length/pool.length;
    const meanAccuracy=pool.filter(item=>item.signals.mean.predicted===item.actual).length/pool.length;
    const selected=meanAccuracy>firstAccuracy?"mean":"first";
    chronologicalMethodPredictions.push({...row,selectedMethod:selected,selectedPrediction:row.signals[selected].predicted});
    chronologicalMethodSelections.push({method:selected,usedGroupTraining:pool===groupTraining,groupKey});
  }
}
const chronologicalMethodSelectionMetrics={
  observations:chronologicalMethodPredictions.length,
  correct:chronologicalMethodPredictions.filter(row=>row.selectedPrediction===row.actual).length,
  accuracyPercent:chronologicalMethodPredictions.length?Number((chronologicalMethodPredictions.filter(row=>row.selectedPrediction===row.actual).length/chronologicalMethodPredictions.length*100).toFixed(1)):null,
  fixedFirstAccuracyPercent:chronologicalMethodPredictions.length?Number((chronologicalMethodPredictions.filter(row=>row.signals.first.predicted===row.actual).length/chronologicalMethodPredictions.length*100).toFixed(1)):null,
  fixedMeanAccuracyPercent:chronologicalMethodPredictions.length?Number((chronologicalMethodPredictions.filter(row=>row.signals.mean.predicted===row.actual).length/chronologicalMethodPredictions.length*100).toFixed(1)):null,
  selectedMethodCounts:Object.fromEntries(["first","mean"].map(method=>[method,chronologicalMethodPredictions.filter(row=>row.selectedMethod===method).length])),
  groupTrainingRowsUsed:chronologicalMethodSelections.filter(item=>item.usedGroupTraining).length,
  globalFallbackRowsUsed:chronologicalMethodSelections.filter(item=>!item.usedGroupTraining).length,
  minimumGroupTrainingRows:minimumMethodGroupRows,
  minimumGlobalTrainingRows:minimumMethodGlobalRows,
  noFutureData:true
};
const finalUnresolvedRacePages=expandedRaceCnames.filter(cname=>!resultByRace.has(cname));
console.log(JSON.stringify({
  profileCount: expandedProfiles.length,
  requestedProfileCount: allProfileCnames.length,
  successfulProfileCount: successfulProfiles.length,
  failedProfileCount: failedProfiles.length,
  profileCoverageComplete: unresolvedFailedProfiles.length === 0,
  verifiedPrimaryProfilesForFailedAliases: failedProfileAliases.map(alias=>({horse:alias.horse,failedAlias:alias.failed,verifiedPrimary:alias.verifiedPrimary})),
  unresolvedFailedProfiles,
  unverifiedTurfProfileCount: unverifiedTurfProfiles.length,
  uniqueHorseProfileCount: successful.length,
  paceBacktestProfileCount: expandedProfiles.length,
  failedProfiles,
  profileRunCount,
  uniqueRacePagesRequested: expandedRaceCnames.length,
  racePagesFetched: expandedRaceCnames.length-finalUnresolvedRacePages.length,
  racePageFailures: finalUnresolvedRacePages.length,
  racePageFailureSamples: finalUnresolvedRacePages.slice(0,5),
  paceHistoryRuns: paceRunCount,
  matchedPaceHistoryRuns: matchedPaceRuns,
  raceLinks,
  backtestObservations: count,
  model: { correct: modelCorrect, accuracyPercent: Number(modelRate.toFixed(1)) },
  escapePotentialExploration: {
    anyPriorRunAtOrAheadOfTop15Percent: { correct: potentialEscapeCorrect, accuracyPercent: Number((potentialEscapeCorrect/count*100).toFixed(1)) },
    atLeastTwoPriorRunsAtOrAheadOfTop15Percent: { correct: repeatEscapeCorrect, accuracyPercent: Number((repeatEscapeCorrect/count*100).toFixed(1)) }
  },
  latestRunBaseline: { correct: persistenceCorrect, accuracyPercent: Number(persistenceAccuracyRate.toFixed(1)) },
  differencePercentagePoints: Number((modelRate-persistenceAccuracyRate).toFixed(1)),
  normalizedFirstCornerPositionMae: {
    medianOfPriorRuns: Number(modelPositionMae.toFixed(4)),
    latestPriorRun: Number(persistencePositionMae.toFixed(4)),
    difference: Number((modelPositionMae-persistencePositionMae).toFixed(4))
  },
  byActualStyle: byClass,
  confusionMatrixActualRowsPredictedColumns: confusion,
  positionSignalComparison: signalMetrics,
  fallbackWithoutFirstCornerBacktest: fallbackNoFirstMetrics,
  flexibleMultiStyleProbabilityBacktest: flexibleStyleMetrics,
  stabilityDiagnostics,
  contextResidualDiagnostics,
  chronologicalContextAdjustment,
  historyScopeComparison: scopeMetrics,
  chronologicalMethodSelection: chronologicalMethodSelectionMetrics,
  fixedClassificationMetrics,
  chronologicalCalibratedClassificationMetrics: calibratedClassificationMetrics,
  chronologicalThresholdCalibration: {
    observations: chronologicalPredictions.length,
    correct: chronologicalCorrect,
    accuracyPercent: chronologicalPredictions.length?Number((chronologicalCorrect/chronologicalPredictions.length*100).toFixed(1)):null,
    differenceVsFixedThresholdsPercentagePoints: chronologicalPredictions.length?Number(((chronologicalCorrect/chronologicalPredictions.length*100)-(chronologicalPredictions.filter(row=>row.predicted===row.actual).length/chronologicalPredictions.length*100)).toFixed(1)):null,
    byActualStyle: chronologicalByClass,
    medianTrainingThresholds: chronologicalThresholdSummary,
    minimumCalibrationRows: minimumCalibrationRows,
    minimumCalibrationPerStyle: minimumCalibrationPerStyle,
    noFutureData: true
  },
  stratifiedPositionMetrics,
  racesWithAtLeastThreeTestedRunners: multiHorseRaces,
  scenarioBacktest,
  miyakoFullFieldBacktest,
  heianFullFieldBacktest,
  asoFullFieldBacktest,
  kokura7FullFieldBacktest,
  championsCupFullFieldBacktest,
  fullFieldFixedScenarioAccuracy,
  fullFieldScenarioSensitivity,
  noFutureData: true,
  method: "Each target race uses only that horse's earlier JRA runs; median of up to five previous verified first-corner positions, minimum three. Threshold calibration is expanding-window by target date; all runners on a target date are held out together and only earlier-date outcomes are used."
}, null, 2));

assert.ok(count >= 20, "Insufficient historical out-of-sample observations: " + count);
assert.equal(unresolvedFailedProfiles.length,0,"Unresolved JRA profile aliases remain: "+JSON.stringify(unresolvedFailedProfiles));
console.log("PASS: historical pace-style backtest computed using verified unique JRA horse profiles; " +
  successful.length + " unique horses, " + failedProfileAliases.length +
  " failed alternate aliases covered by verified primary profiles, " +
  unresolvedFailedProfiles.length + " unresolved profiles. No target/future results were used.");

})().catch(error => { console.error(error); process.exitCode = 1; });
