(async () => {
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const worker = "https://uma-baba-api.norihisa-19740617.workers.dev";
const targetDate = 20261213;
const targetRaceCname = "pw01sde0106202605041120261213/75";
const expectedHorses = [
  "ナムラフランク","サンライズアムール","ドラゴンウェルズ","クラスペディア",
  "ガビーズシスター","ジョーローリット","ブレーザー","ヤマニンチェルキ",
  "マーゴットゲイン","エコロレーヴ","インビンシブルパパ","クロジシジョー",
  "モンドプリューム","ベストグリーン","モズナナスター","ドンアミティエ"
];
const normalize = value => String(value||"").normalize("NFKC")
  .replace(/[（(【\[].*?[）)】\]]/g,"")
  .replace(/(ブリンカー着用|チークピーシズ着用|シャドーロール着用|ホライゾネット着用|メンコ着用|リングハミ着用|クロス鼻革着用|舌を括る|舌括り着用)/g,"")
  .replace(/[\s　]+/g,"").replace(/[・･]/g,"").replace(/^(?:マルガイ|カクチ)/,"").trim();
const dateKey = value => {
  const m=String(value||"").match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
  return m?Number(m[1])*10000+Number(m[2])*100+Number(m[3]):0;
};
const fetchJson = async (url,label) => {
  let last="";
  for(let attempt=0;attempt<2;attempt++){
    try{
      if(attempt)await new Promise(resolve=>setTimeout(resolve,10000));
      const response=await fetch(url,{signal:AbortSignal.timeout(60000)});
      if(!response.ok){last="HTTP "+response.status;continue;}
      const payload=await response.json();
      if(!payload.ok){last=JSON.stringify(payload);continue;}
      return payload;
    }catch(error){last=String(error?.message||error);}
  }
  throw new Error(label+" failed after retries: "+last);
};
const fieldPayload=await fetchJson(worker+"/race-field-profiles?"+new URLSearchParams({cname:targetRaceCname}),"capella official JRA result-page profile links");
assert.equal(fieldPayload.data?.entrantCount,16,"Official capella result page must resolve 16 profile links");
const profileCnames=fieldPayload.data.profileCnames;
assert.equal(profileCnames.length,16,"Official capella result page must provide 16 profile CNAMEs");
const localWorkerModule=await import("../cloudflare-worker/src/index.js");
const fetchLocalJson=async(path,label)=>{
  const response=await localWorkerModule.default.fetch(new Request(worker+path));
  const payload=await response.json();
  if(!response.ok||!payload.ok)throw new Error(label+" failed: "+JSON.stringify(payload));
  return payload;
};
const fetchLocalProfiles=async(cnames,label)=>{
  const profiles=[];
  for(let offset=0;offset<cnames.length;offset+=2){
    const query=new URLSearchParams({cname:cnames.slice(offset,offset+2).join(",")});
    const payload=await fetchLocalJson("/profiles?"+query,label+" "+(offset+1)+"/"+cnames.length);
    profiles.push(...(payload.data?.profiles||[]));
  }
  return {data:{profiles}};
};
const profilePayload=await fetchLocalProfiles(profileCnames,"capella branch Worker JRA horse profiles");
let profiles=profilePayload.data?.profiles||[];
// This targeted integration test covers the PR #10 base. The separate forced-403
// identity-fallback test remains in PR #8's dedicated validation and is not ported here.
const unresolvedProfiles=profiles.filter(profile=>!profile.ok);
if(unresolvedProfiles.length){
  const localPayload=await fetchLocalProfiles(unresolvedProfiles.map(profile=>profile.profileCname),"local branch Worker fallback profiles");
  const recovered=new Map((localPayload.data?.profiles||[]).map(profile=>[profile.profileCname,profile]));
  profiles=profiles.map(profile=>profile.ok?profile:(recovered.get(profile.profileCname)||profile));
  console.log("capella_PROFILE_FALLBACK="+JSON.stringify({attempted:unresolvedProfiles.map(p=>p.profileCname),recovered:[...recovered.values()].map(p=>({cname:p.profileCname,resolved:p.resolvedProfileCname,ok:p.ok,name:p.name||"",error:p.error||""}))}));
}
assert.equal(profiles.length,16,"Expected 16 official JRA profile responses");
const profileByName=new Map(profiles.filter(p=>p.ok).map(p=>[normalize(p.name),p]));
const missingProfiles=expectedHorses.filter(name=>!profileByName.has(normalize(name)));
console.log("capella_PROFILE_DIAGNOSTICS="+JSON.stringify({requested:profiles.map(p=>({cname:p.profileCname,ok:p.ok,name:p.name||"",error:p.error||""})),missingProfiles},null,2));
assert.deepEqual(missingProfiles,[],"Official JRA profile names did not cover the full capella field");
const selectedProfiles=expectedHorses.map(name=>profileByName.get(normalize(name)));
console.log("capella_PROFILE_STATUS_DIAGNOSTICS="+JSON.stringify(selectedProfiles.flatMap(profile=>(profile.runs||[])
  .filter(run=>["2026年6月13日","2026年9月12日"].includes(run.date))
  .map(run=>({horse:profile.name,date:run.date,finish:run.finish,resultStatus:run.resultStatus,excluded:run.excluded,marginNotApplicable:run.marginNotApplicable,raceCname:run.raceCname})))));
const allPriorByHorse=selectedProfiles.map(profile=>({
  horse:profile.name,
  runs:(profile.runs||[]).filter(run=>dateKey(run.date)>0&&dateKey(run.date)<targetDate)
    .sort((a,b)=>dateKey(b.date)-dateKey(a.date))
}));
assert.ok(allPriorByHorse.every(item=>item.runs.length>=3),
  "At least one Capella runner has fewer than three total prior JRA-profile history rows");
const priorByHorse=selectedProfiles.map(profile=>({
  horse:profile.name,
  runs:(profile.runs||[]).filter(run=>dateKey(run.date)>0&&dateKey(run.date)<targetDate&&run.raceCname&&!run.excluded&&run.resultStatus!=="excluded"&&run.resultStatus!=="cancelled")
    .sort((a,b)=>dateKey(b.date)-dateKey(a.date)).slice(0,5)
}));

// Fetch the five-run JRA scoring window used by the targeted prediction check.
 // The production app may enrich additional history runs in separate requests.
const appHistoryRaceCnames=selectedProfiles.flatMap(profile=>(profile.runs||[])
  .filter(run=>dateKey(run.date)>0&&dateKey(run.date)<targetDate&&run.raceCname&&!run.excluded&&run.resultStatus!=="excluded"&&run.resultStatus!=="cancelled")
  .slice(0,15).map(run=>run.raceCname));
const raceCnames=[...new Set([targetRaceCname,...appHistoryRaceCnames])];
const resultByRace=new Map();
const pageFailures=new Map();
for(let offset=0;offset<raceCnames.length;offset+=1){
  const batch=raceCnames.slice(offset,offset+1);
  const query=new URLSearchParams({cname:batch.join(",")});
  const payload=await fetchLocalJson("/margins?"+query,"JRA historical result pages");
  for(const [cname,rows] of Object.entries(payload.data?.results||{}))resultByRace.set(cname,rows);
  for(const [cname,error] of Object.entries(payload.data?.failures||{}))pageFailures.set(cname,error);
  console.log("capella_RESULT_PAGE_PROGRESS "+Math.min(offset+batch.length,raceCnames.length)+"/"+raceCnames.length+
    " fetched="+resultByRace.size+" failed="+pageFailures.size);

}
if(pageFailures.size){
  const failedCnames=[...pageFailures.keys()];
  for(let offset=0;offset<failedCnames.length;offset+=12){
    const batch=failedCnames.slice(offset,offset+12);
    const localQuery=new URLSearchParams({cname:batch.join(",")});
    const localResponse=await localWorkerModule.default.fetch(new Request("https://local-worker.test/margins?"+localQuery));
    const localPayload=await localResponse.json();
    assert.equal(localResponse.ok,true,"Local branch Worker result fallback request must succeed");
    assert.equal(localPayload.ok,true,"Local branch Worker result fallback payload must succeed");
    for(const [cname,rows] of Object.entries(localPayload.data?.results||{})){
      resultByRace.set(cname,rows);
      pageFailures.delete(cname);
    }
    for(const [cname,error] of Object.entries(localPayload.data?.failures||{}))pageFailures.set(cname,error);
  }
}
const findHorseRow=(rows,name)=>{
  if(!rows)return null;
  const key=normalize(name);
  for(const [rowName,value] of Object.entries(rows)){
    if(normalize(rowName)===key)return value;
  }
  return null;
};
const firstRecordedPosition=run=>{
  const numbers=run?.cornerNumbers,positions=run?.cornerPositions;
  if(!Array.isArray(numbers)||!Array.isArray(positions)||numbers.length!==positions.length)return null;
  const ordered=numbers.map((number,index)=>({number:Number(number),position:Number(positions[index])}))
    .filter(x=>Number.isInteger(x.number)&&x.number>=1&&x.number<=4&&Number.isFinite(x.position)&&x.position>0)
    .sort((a,b)=>a.number-b.number);
  return ordered[0]?.position??null;
};
const validPositionRun=run=>{
  const field=Number(run?.fieldSize);
  return run?.paceFetched===true&&run?.marginFetched===true&&
    Array.isArray(run.cornerPositions)&&run.cornerPositions.length>=2&&
    Array.isArray(run.cornerNumbers)&&run.cornerNumbers.length===run.cornerPositions.length&&
    run.cornerNumbers.every(n=>Number.isInteger(Number(n))&&Number(n)>=1&&Number(n)<=4)&&
    Number.isFinite(field)&&field>1&&run.cornerPositions.every(n=>Number(n)>0&&Number(n)<=field);
};
const styleFromRate=rate=>rate<=0.15?"escape":rate<=0.35?"front":rate<=0.65?"stalker":"closer";
const median=values=>{const a=[...values].sort((x,y)=>x-y),m=Math.floor(a.length/2);return a.length%2?a[m]:(a[m-1]+a[m])/2;};
const predictions=[];
const historyDiagnostics=[];
for(const item of priorByHorse){
  const valid=item.runs.map(run=>{
    const result=findHorseRow(resultByRace.get(run.raceCname),item.horse);
    return result?{...run,...result}:null;
  }).filter(run=>run&&validPositionRun(run));
  historyDiagnostics.push({
    horse:item.horse,profilePriorRuns:item.runs.length,validPriorMarginAndPaceRuns:valid.length,
    priorRows:item.runs.map(run=>{
      const row=findHorseRow(resultByRace.get(run.raceCname),item.horse);
      return {date:run.date,venue:run.venue,raceName:run.raceName,raceCname:run.raceCname,
        matched:Boolean(row),marginFetched:Boolean(row?.marginFetched),marginText:row?.marginText||"",
        marginToWinner:row?.marginToWinner??null,paceFetched:Boolean(row?.paceFetched),
        cornerNumbers:row?.cornerNumbers||[],cornerPositions:row?.cornerPositions||[]};
    })
  });
  const rates=valid.slice(0,5).map(run=>firstRecordedPosition(run)/Number(run.fieldSize));
  predictions.push({horse:item.horse,validPriorRuns:valid.length,predictedStyle:valid.length>=3?styleFromRate(median(rates)):null});
}
const targetRows=resultByRace.get(targetRaceCname);
assert.ok(targetRows,"Official JRA capella Stakes result page was not returned");
const actualByHorseNo=new Map();
for(const [horseName,row] of Object.entries(targetRows)){
  if(horseName.startsWith("@profile:"))continue;
  const horseNo=Number(row.horseNo);
  const first=firstRecordedPosition(row);
  if(horseNo>=1&&horseNo<=16&&first>=1&&first<=16){
    actualByHorseNo.set(horseNo,{horseNo,horse:horseName,firstCornerPosition:first,
      finish:row.finish??null,marginFetched:Boolean(row.marginFetched),marginText:row.marginText||"",
      marginToWinner:row.marginToWinner??null,paceFetched:Boolean(row.paceFetched),
      cornerNumbers:row.cornerNumbers||[],cornerPositions:row.cornerPositions||[]});
  }
}
assert.equal(actualByHorseNo.size,15,"Capella official corner data must cover 15 finishers; horse 7 was a DNF");
const nonFinisherNumbers=expectedHorses.map((horse,index)=>({horse,horseNo:index+1})).filter(item=>!actualByHorseNo.has(item.horseNo));
assert.equal(JSON.stringify(nonFinisherNumbers.map(item=>item.horseNo)),JSON.stringify([7]),"Only horse 7 Blazer should be a non-finisher");
const actualByName=new Map([...actualByHorseNo.values()].map(row=>[normalize(row.horse),row]));
const comparisons=predictions.flatMap(row=>{
  const actual=actualByName.get(normalize(row.horse));
  if(!actual||!row.predictedStyle)return [];
  return [{...row,actualStyle:styleFromRate(actual.firstCornerPosition/16),
    actualFirstCornerPosition:actual.firstCornerPosition,correct:row.predictedStyle===styleFromRate(actual.firstCornerPosition/16)}];
});
console.log("capella_STYLE_COVERAGE_DIAGNOSTIC="+JSON.stringify({predictions,actualFinisherNames:[...actualByName.keys()],comparisons:comparisons.map(row=>({horse:row.horse,validPriorRuns:row.validPriorRuns,predictedStyle:row.predictedStyle,actualStyle:row.actualStyle})),historyDiagnostics}));
assert.equal(comparisons.length,predictions.filter(row=>row.predictedStyle&&actualByName.has(normalize(row.horse))).length,"Style comparison must include only finishers with sufficient prior JRA corner data");
assert.ok(comparisons.length>=14,"Official profile-ID aliases must not replace named Capella result rows in the style comparison");
const summarize=rows=>{
  const counts=Object.fromEntries(["escape","front","stalker","closer"].map(style=>[style,rows.filter(x=>x===style).length]));
  const escapes=counts.escape,fronts=counts.front;
  const scenario=escapes>=3||(escapes>=2&&escapes+fronts>=5)?"high":escapes===0&&escapes+fronts<=2?"slow":"average";
  return {counts,scenario};
};
const predicted=summarize(comparisons.map(x=>x.predictedStyle));
const actual=summarize(comparisons.map(x=>x.actualStyle));
const marginPriorRows=historyDiagnostics.flatMap(x=>x.priorRows);
const report={
  target:"2026-12-13 Nakayama 11R Capella Stakes",
  officialProfileCoverage:profiles.filter(p=>p.ok).length+"/16",
  expectedHorseNameCoverage:16-missingProfiles.length+"/16",
  targetOfficialResultPage:resultByRace.has(targetRaceCname),
  targetFirstCornerCoverage:actualByHorseNo.size+"/16",
  targetMarginCoverage:[...actualByHorseNo.values()].filter(x=>x.marginFetched).length+"/16",
  targetPaceCoverage:[...actualByHorseNo.values()].filter(x=>x.paceFetched).length+"/16",
  priorProfileHistoryRows:allPriorByHorse.reduce((sum,item)=>sum+item.runs.length,0),
  jraStyleProfileCoverage:predictions.filter(row=>row.predictedStyle).length+"/16",
  styleComparisonCount:comparisons.length,
  uniqueOfficialResultPagesRequested:raceCnames.length,
  officialResultPagesFetched:resultByRace.size,
  officialResultPageFailures:[...pageFailures.entries()],
  priorRunRowsRequested:priorByHorse.reduce((sum,x)=>sum+x.runs.length,0),
  priorMarginMatches:marginPriorRows.filter(x=>x.matched&&x.marginFetched).length+"/"+marginPriorRows.length,
  priorPaceMatches:marginPriorRows.filter(x=>x.matched&&x.paceFetched).length+"/"+marginPriorRows.length,
  perHorseHistory:historyDiagnostics,
  predictedScenario:predicted.scenario,actualScenario:actual.scenario,
  scenarioCorrect:predicted.scenario===actual.scenario,
  styleComparisons:comparisons,
  styleAccuracyPercent:Number((comparisons.filter(x=>x.correct).length/comparisons.length*100).toFixed(1))
};
console.log("capella_TARGETED_VALIDATION_REPORT="+JSON.stringify(report,null,2));
assert.equal(resultByRace.has(targetRaceCname),true,"capella result page was not fetched");
assert.equal(predictions.length,16,"All 16 runners must receive a prior-history prediction");
assert.equal(actualByHorseNo.size,15,"15 runners finished and have corner positions; horse 7 was a DNF");

const appSource=fs.readFileSync("app.js","utf8");
const appStyleStart=appSource.indexOf("function firstRecordedCornerRate");
const appStyleEnd=appSource.indexOf("function currentTrackData",appStyleStart);
const appPaceStart=appSource.indexOf("function paceImpact");
const appPaceEnd=appSource.indexOf("function impactText",appPaceStart);
const appScoreStart=appSource.indexOf("function rawScore");
const appScoreEnd=appSource.indexOf("function styleLabel",appScoreStart);
const appPersistStart=appSource.indexOf("function persist()");
const appPersistEnd=appSource.indexOf("function esc",appPersistStart);
assert.ok([appStyleStart,appStyleEnd,appPaceStart,appPaceEnd,appScoreStart,appScoreEnd,appPersistStart,appPersistEnd].every(x=>x>=0),
  "Could not locate production app scoring and persistence functions");
const allProfilePriorRuns=allPriorByHorse.reduce((sum,item)=>sum+item.runs.length,0);
const priorJraRows=priorByHorse.reduce((sum,item)=>sum+item.runs.length,0);
const appHorses=allPriorByHorse.map(item=>({
  no:expectedHorses.indexOf(item.horse)+1,name:item.horse,pace:5,draw:5,
  jraPastRuns:item.runs.map(run=>{
    const row=run.raceCname?findHorseRow(resultByRace.get(run.raceCname),item.horse):null;
    return row?{...run,...row}:run;
  })
}));
assert.equal(appHorses.length,16);
const appCode=[
  "let horses = "+JSON.stringify(appHorses)+";",
  "const localStorage={data:{},setItem(k,v){this.data[k]=String(v);},getItem(k){return this.data[k]??null;}};",
  "const $=()=>({value:'ダート'}); const render=()=>{};",
  "const rawAbility=()=>8; const effectiveHistoryField=()=>5; const classAdjustment=()=>0;",
  "const trackFitAdjustment=()=>0; const goingFitAdjustment=()=>0; const effectiveDraw=h=>Number(h.draw)||5;",
  appSource.slice(appStyleStart,appStyleEnd),
  appSource.slice(appPaceStart,appPaceEnd),
  appSource.slice(appScoreStart,appScoreEnd),
  appSource.slice(appPersistStart,appPersistEnd),
  "globalThis.__appCheck=(()=>{",
  "const profiles=horses.map(h=>historicalStyleProfile(h));",
  "const scores=horses.map(h=>score(h));",
  "const paceChanges=horses.filter(h=>Math.abs(paceAdjustment(h))>0.000001).length;",
  "const ratingNeutral=horses.every(h=>Math.abs(score(h)-score({...h,rating:150}))<1e-10);",
  "persist(); const saved=JSON.parse(localStorage.getItem('uma_horses'));",
  "return {horseCount:horses.length,profileCount:profiles.filter(Boolean).length,",
  "profileRunCounts:profiles.map(p=>p?.count||0),scenario:currentScenario(),paceAdjustedHorseCount:paceChanges,",
  "scoreMin:Math.min(...scores),scoreMax:Math.max(...scores),ratingNeutral,",
  "savedHorseCount:saved.length,savedHistoryRunCount:saved.reduce((n,h)=>n+h.jraPastRuns.length,0),",
  "savedMarginCount:saved.reduce((n,h)=>n+h.jraPastRuns.filter(r=>r.marginFetched===true).length,0),",
  "savedPaceCount:saved.reduce((n,h)=>n+h.jraPastRuns.filter(r=>r.paceFetched===true).length,0),",
  "reloadRoundTrip:JSON.stringify(saved)===JSON.stringify(horses)};",
  "})();"
].join("\n");
const appSandbox={};
vm.runInNewContext(appCode,appSandbox,{timeout:5000});
const appCheck=appSandbox.__appCheck;
assert.equal(appCheck.horseCount,16,"Production app score test must include all 16 capella runners");
const styleEligibleCount=appHorses.filter(h=>h.jraPastRuns.filter(run=>run.paceFetched===true&&Array.isArray(run.cornerPositions)&&run.cornerPositions.length>=2&&Array.isArray(run.cornerNumbers)&&run.cornerNumbers.length===run.cornerPositions.length&&Number(run.fieldSize)>1).length>=3).length;
assert.equal(appCheck.profileCount,styleEligibleCount,"Production app must create style profiles only where three valid JRA corner histories exist");
assert.ok(Number.isFinite(appCheck.scoreMin)&&Number.isFinite(appCheck.scoreMax),"Production app scores must be finite");
assert.equal(appCheck.ratingNeutral,true,"JRA rating must not alter total score");
assert.equal(appCheck.savedHorseCount,16,"Production persist() must save all 16 runners");
assert.equal(appCheck.savedHistoryRunCount,allProfilePriorRuns,"Production persist() must save all official profile history rows");
assert.ok(appCheck.savedMarginCount>=priorJraRows,"Production persist() must retain all available JRA margin rows in the selected window");
assert.ok(appCheck.savedPaceCount>=priorJraRows,"Production persist() must retain all available JRA pace rows in the selected window");
assert.equal(appCheck.reloadRoundTrip,true,"Saved app data must survive JSON reload without changes");
console.log("capella_APP_SCORING_PERSISTENCE="+JSON.stringify(appCheck));

const {JSDOM}=require("jsdom");
const appHtml=fs.readFileSync("index.html","utf8");
const createAppDom=stored=>{
  const dom=new JSDOM(appHtml,{url:"https://uma-yosou-ai.test/",runScripts:"outside-only",pretendToBeVisual:true});
  dom.window.alert=()=>{};
  dom.window.confirm=()=>true;
  dom.window.open=()=>null;
  Object.entries(stored).forEach(([key,value])=>dom.window.localStorage.setItem(key,value));
  dom.window.document.getElementById("raceSurface").value="ダート";
  dom.window.document.getElementById("raceDistance").value="1200m";
  dom.window.document.getElementById("raceType").value="重賞";
  dom.window.document.getElementById("raceClass").innerHTML='<option value="G3">GⅢ</option>';
  dom.window.document.getElementById("raceClass").value="G3";
  const capture=[
    appSource,
    "globalThis.__browserRows=horses.map(h=>({name:h.name,score:score(h),paceAdjustment:paceAdjustment(h),style:styleLabel(h)}));",
    "persist(); globalThis.__browserSaved=localStorage.getItem('uma_horses');"
  ].join("\n");
  dom.window.eval(capture);
  return {dom,rows:dom.window.__browserRows,saved:dom.window.__browserSaved};
};
const browser=createAppDom({"uma_horses":JSON.stringify(appHorses)});
const browserDom=browser.dom,browserRows=browser.rows,browserSaved=browser.saved;
assert.equal(browserRows.length,16,"Actual browser app must render all 16 capella runners");
assert.ok(browserRows.every(row=>Number.isFinite(row.score)),"Actual browser app must calculate finite scores for all runners");
assert.ok(browserRows.every(row=>row.style.includes("過去の脚質傾向")),"Actual browser app must show historical tendency labels");
assert.ok(browserRows.some(row=>Math.abs(row.paceAdjustment)>0.000001),"Actual browser app score pipeline must include pace adjustments");
assert.ok(browserDom.window.document.getElementById("horseList").textContent.includes("エコロレーヴ"),"Actual browser app must render horse names");
assert.ok(browserSaved,"Actual browser app persist() must write uma_horses");
const reloaded=createAppDom({"uma_horses":browserSaved});
const reloadedDom=reloaded.dom,reloadedRows=reloaded.rows;
assert.equal(JSON.stringify(reloadedRows.map(row=>row.name)),JSON.stringify(browserRows.map(row=>row.name)),"Browser reload must preserve all runner identities");
assert.equal(JSON.stringify(reloadedRows.map(row=>row.score)),JSON.stringify(browserRows.map(row=>row.score)),"Browser reload must preserve all calculated app scores");
assert.equal(JSON.parse(browserSaved).reduce((n,h)=>n+h.jraPastRuns.length,0),allProfilePriorRuns,"Browser app storage must retain all official profile history rows");
console.log("capella_BROWSER_APP_RUNTIME="+JSON.stringify({
  renderedHorseCount:browserRows.length,
  scores:browserRows.map(row=>({name:row.name,score:Number(row.score.toFixed(3)),paceAdjustment:Number(row.paceAdjustment.toFixed(3))})),
  scoreRange:[Number(Math.min(...browserRows.map(row=>row.score)).toFixed(3)),Number(Math.max(...browserRows.map(row=>row.score)).toFixed(3))],
  savedHistoryRows:JSON.parse(browserSaved).reduce((n,h)=>n+h.jraPastRuns.length,0),
  allProfilePriorRuns,
  reloadScoresUnchanged:true
}));
browserDom.window.close();reloadedDom.window.close();

const predictionProfiles=profiles.map(profile=>({
  ...profile,
  runs:(profile.runs||[]).filter(run=>dateKey(run.date)>0&&dateKey(run.date)<targetDate).slice().reverse()
}));
const expectedImportedRuns=predictionProfiles.reduce((sum,profile)=>sum+profile.runs.length,0);
const importSeed=predictionProfiles.map(profile=>({
  no:expectedHorses.indexOf(profile.name)+1,name:profile.name,jraProfileCname:profile.profileCname,
  ability:8,course:5,form:5,pace:5,condition:5,jockeyScore:2,draw:5,bias:7
}));
const importDom=new JSDOM(appHtml,{url:"https://uma-yosou-ai.test/",runScripts:"outside-only",pretendToBeVisual:true});
const importWindow=importDom.window;
importWindow.alert=()=>{};importWindow.confirm=()=>true;importWindow.open=()=>null;
importWindow.localStorage.setItem("uma_horses",JSON.stringify(importSeed));
importWindow.document.getElementById("raceSurface").value="ダート";
importWindow.document.getElementById("raceDistance").value="1200m";
importWindow.document.getElementById("raceType").value="重賞";
importWindow.document.getElementById("raceClass").innerHTML='<option value="G3">GⅢ</option>';
importWindow.document.getElementById("raceClass").value="G3";
const regionalPayload=await fetchLocalJson("/regional-profiles?"+new URLSearchParams({names:expectedHorses.join(",")}),"official NAR regional horse histories");
const bestGreenRegional=regionalPayload.data.profiles.find(profile=>normalize(profile.name)==normalize("ベストグリーン"));
assert.equal(bestGreenRegional?.ok,true,"NAR Worker must resolve Best Green by official horse name");
assert.ok(bestGreenRegional.runs.filter(run=>dateKey(run.date)>0&&dateKey(run.date)<targetDate).length>=5,"Best Green must provide at least five NAR runs before Capella");
const invinciblePapaRegional=regionalPayload.data.profiles.find(profile=>normalize(profile.name)==normalize("インビンシブルパパ"));
assert.equal(invinciblePapaRegional?.ok,true,"Invincible Papa must be resolved without a false NAR search error");
assert.equal(invinciblePapaRegional?.noRegionalStarts,true,"Invincible Papa must be marked as having no regional starts only after official JRA local-prize verification");
assert.equal(invinciblePapaRegional?.runs?.length,0,"No invented NAR runs may be attached to Invincible Papa");
importWindow.document.getElementById("raceDate").value="2026-12-13";
const mockProfileBatchSizes=[];
importWindow.fetch=async input=>{
  const url=new URL(String(input));
  if(url.pathname.endsWith("/profiles")){
    const requestedCnames=(url.searchParams.get("cname")||"").split(",").filter(Boolean);
    const requestedProfiles=profiles.filter(profile=>requestedCnames.includes(profile.profileCname));
    mockProfileBatchSizes.push({requested:requestedCnames.length,returned:requestedProfiles.length});
    if(!requestedCnames.length||requestedProfiles.length!==requestedCnames.length)throw new Error("Mock JRA profile response did not match requested CNAME batch");
    return {ok:true,json:async()=>({ok:true,data:{profiles:requestedProfiles}})};
  }
  if(url.pathname.endsWith("/margins")){
    const cnames=(url.searchParams.get("cname")||"").split(",").filter(Boolean),results={};
    cnames.forEach(cname=>{if(resultByRace.has(cname))results[cname]=resultByRace.get(cname);});
    return {ok:true,json:async()=>({ok:true,data:{results,failures:{},requestedCount:cnames.length,pageCount:Object.keys(results).length}})};
  }
  if(url.pathname.endsWith("/regional-profiles"))return {ok:true,json:async()=>regionalPayload};
  if(url.pathname.endsWith("/race-field-profiles"))return {ok:true,json:async()=>({ok:true,data:{entrantCount:0,profileCnames:[]}})};
  throw new Error("Unexpected app API request: "+url.href);
};
const marginDiagnosticNeedle="const marginMatches=profiles.reduce(";
if(!appSource.includes(marginDiagnosticNeedle))throw new Error("Margin summary insertion point missing");
const diagnosticAppSource=appSource.replace(marginDiagnosticNeedle,"globalThis.__capellaMarginDiagnostics=profiles.map(p=>{const runs=Array.isArray(p.runs)?p.runs:[];const marginEligible=runs.filter(r=>r.raceCname).slice(0,10);const paceEligible=runs.filter(r=>r.raceCname).slice(0,15);return {name:p.name||\"\",runCount:runs.length,marginMatchedCount:p.marginMatchedCount||0,marginTargetCount:p.marginTargetCount||0,marginNotApplicableCount:p.marginNotApplicableCount||0,marginFetchFailureCount:p.marginFetchFailureCount||0,paceMatchedCount:p.paceMatchedCount||0,paceTargetCount:p.paceTargetCount||0,noCnameRecent:runs.slice(0,10).filter(r=>!r.raceCname).map(r=>({date:r.date,venue:r.venue,raceName:r.raceName})),marginEligible:marginEligible.map(r=>({date:r.date,venue:r.venue,raceName:r.raceName,raceCname:r.raceCname,marginFetched:r.marginFetched===true,marginNotApplicable:r.marginNotApplicable===true,paceFetched:r.paceFetched===true})),paceMissing:paceEligible.filter(r=>r.paceFetched!==true).map(r=>({date:r.date,venue:r.venue,raceName:r.raceName,raceCname:r.raceCname})),unmatched:p.marginUnmatchedRuns||[]};});"+"\n"+marginDiagnosticNeedle);
importWindow.eval(diagnosticAppSource+"\nglobalThis.__runJraImport=fetchJraHorseProfiles;globalThis.__getImportedScores=()=>horses.map(h=>({name:h.name,score:score(h),paceAdjustment:paceAdjustment(h)}));globalThis.__getRegionalScoreImpact=()=>horses.filter(h=>(h.jraPastRuns||[]).some(run=>run.source==='NAR公式競走馬成績')).map(h=>({name:h.name,regionalRuns:h.jraPastRuns.filter(run=>run.source==='NAR公式競走馬成績').length,scoreWith:score(h),scoreWithout:score({...h,jraPastRuns:h.jraPastRuns.filter(run=>run.source!=='NAR公式競走馬成績')})}));");
// app startup restores the saved race form; set the target date after that restoration, as a real user selection would.
importWindow.document.getElementById("raceDate").value="2026-12-13";
await importWindow.__runJraImport();
console.log("capella_MARGIN_REASON_DIAGNOSTICS="+JSON.stringify(importWindow.__capellaMarginDiagnostics));
const importedHorses=JSON.parse(importWindow.localStorage.getItem("uma_horses")||"[]");
const importedScores=importWindow.__getImportedScores();
const regionalScoreImpact=importWindow.__getRegionalScoreImpact();
assert.equal(importedHorses.length,16,"Actual JRA import flow must save all 16 capella runners");
assert.equal(mockProfileBatchSizes.length,8,"JRA profile import must make eight two-horse requests for 16 runners");
assert.ok(mockProfileBatchSizes.every(batch=>batch.requested===2&&batch.returned===2),"Each mocked JRA response must contain only its requested two profiles");
assert.ok(importWindow.document.getElementById("jraProfileStatus").textContent.includes("JRA公式の過去成績を取得しました：16/16頭"),"JRA profile success counter must report 16/16 unique runners");
assert.ok(importedHorses.every(h=>(h.jraPastRuns||[]).every(run=>dateKey(run.date)>0&&dateKey(run.date)<targetDate)),"Actual app import must exclude target-day and later JRA results from scoring history");
const bestGreenScoreImpact=regionalScoreImpact.find(row=>normalize(row.name)===normalize("ベストグリーン"));
assert.ok(bestGreenScoreImpact&&bestGreenScoreImpact.regionalRuns>=5,"Best Green regional runs must reach the production scoring input");
assert.ok(Math.abs(bestGreenScoreImpact.scoreWith-bestGreenScoreImpact.scoreWithout)>0.000001,"Best Green NAR history must materially affect the production score, not just be stored");
const importedBestGreen=importedHorses.find(h=>normalize(h.name)===normalize("ベストグリーン"));
const importedBestGreenRegional=(importedBestGreen?.jraPastRuns||[]).filter(run=>run.source==="NAR公式競走馬成績");
assert.ok(importedBestGreenRegional.length>=5,"Actual app import must merge Best Green NAR history into scoring history");
assert.ok(importedBestGreenRegional.every(run=>dateKey(run.date)>0&&dateKey(run.date)<targetDate),"App import must exclude Capella target date and later NAR runs");
const kusunoki=importedBestGreenRegional.find(run=>run.date==="2026年11月4日"&&run.venue==="園田");
assert.ok(kusunoki,"Best Green NAR Kusunoki Sho must be present in app history");
assert.equal(kusunoki.finish,1,"NAR finish position must map from official result column");
assert.equal(kusunoki.marginToWinner,1.8,"NAR margin must map from official result column");
assert.equal(kusunoki.last3F,37.1,"NAR last 3F must map from official result column");
const importedOrderMatches=importedHorses.every(h=>{
  const expected=allPriorByHorse.find(item=>normalize(item.horse)===normalize(h.name));
  const allRuns=h.jraPastRuns||[];
  const jraRuns=allRuns.filter(run=>run.source!=="NAR公式競走馬成績");
  const jraDates=jraRuns.map(run=>run.date);
  const newestFirst=allRuns.every((run,index)=>index===0||dateKey(allRuns[index-1].date)>=dateKey(run.date));
  return expected&&newestFirst&&JSON.stringify(jraDates)===JSON.stringify(expected.runs.map(run=>run.date));
});
assert.equal(importedOrderMatches,true,"Actual app import must keep JRA history intact and sort merged JRA/NAR history newest first");
const regionalExpectedAdded=regionalPayload.data.profiles.reduce((sum,profile)=>{
  if(!profile.ok||!Array.isArray(profile.runs))return sum;
  const jra=predictionProfiles.find(item=>normalize(item.name)===normalize(profile.name));
  const existingKeys=new Set((jra?.runs||[]).map(run=>[run.date,run.venue,run.raceName,run.distance].join("|")));
  return sum+profile.runs.filter(run=>dateKey(run.date)>0&&dateKey(run.date)<targetDate&&
    !existingKeys.has([run.date,run.venue,run.raceName,run.distance].join("|"))).length;
},0);
assert.equal(importedHorses.reduce((n,h)=>n+(h.jraPastRuns||[]).length,0),expectedImportedRuns+regionalExpectedAdded,"Actual JRA import flow must retain all JRA, NAR regional and overseas profile history rows");
const importedJraWindow=importedHorses.flatMap(h=>(h.jraPastRuns||[])
  .filter(run=>run.raceCname&&!run.excluded&&run.resultStatus!=="excluded"&&run.resultStatus!=="cancelled")
  .slice(0,5));
const excludedJraRecords=importedHorses.flatMap(h=>(h.jraPastRuns||[])
  .filter(run=>run.raceCname&&(run.excluded===true||run.resultStatus==="excluded"||run.resultStatus==="cancelled")&&
    dateKey(run.date)>0&&dateKey(run.date)<targetDate)
  .map(run=>({...run,importedHorseName:h.name})));
const mondoplumExcluded=excludedJraRecords.find(run=>normalize(run.importedHorseName)===normalize("モンドプリューム")&&
  run.date==="2026年9月12日"&&run.raceName==="ラジオ日本賞");
console.log("capella_JRA_WINDOW_ROW_DIAGNOSTIC="+JSON.stringify({
  expected:priorJraRows,actual:importedJraWindow.length,
  excludedRecords:excludedJraRecords.map(run=>({horse:run.importedHorseName,date:run.date,raceName:run.raceName,resultStatus:run.resultStatus,marginNotApplicable:run.marginNotApplicable})),
  perHorse:importedHorses.map(h=>({horse:h.name,firstFive:(h.jraPastRuns||[]).filter(run=>run.source!=="NAR公式競走馬成績").slice(0,5).map(run=>({date:run.date,raceName:run.raceName,raceCname:run.raceCname,resultStatus:run.resultStatus,excluded:run.excluded,marginNotApplicable:run.marginNotApplicable,marginFetched:run.marginFetched,paceFetched:run.paceFetched,source:run.source||""}))}))
}));
assert.equal(importedJraWindow.length,priorJraRows,"Actual JRA import flow must retain the same five valid JRA scoring-window rows per horse as the production selection");
assert.ok(mondoplumExcluded,"Mondoplum official Radio Nippon Sho non-runner record must remain in imported history");
// Keep this live-data assertion strict: a marginNotApplicable flag alone does not prove the official excluded status was preserved.
// JRA profile history may abbreviate the official exclusion label; the live integration below verifies the normalized value.
assert.equal(mondoplumExcluded.resultStatus,"excluded","Mondoplum official non-runner status must be retained");
assert.equal(mondoplumExcluded.marginNotApplicable,true,"Mondoplum official non-runner margin must be marked not applicable");
assert.ok(!importedJraWindow.some(run=>normalize(run.name||"")===normalize("モンドプリューム")&&run.date==="2026年9月12日"),"Excluded Mondoplum run must not enter the valid scoring window");
console.log("capella_JRA_WINDOW_MISSING_MARGIN="+JSON.stringify(importedJraWindow.filter(r=>r.marginFetched!==true).map(r=>({date:r.date,venue:r.venue,raceName:r.raceName,raceCname:r.raceCname,horseNo:r.horseNo,resultStatus:r.resultStatus,excluded:r.excluded,marginNotApplicable:r.marginNotApplicable,marginText:r.marginText,finish:r.finish}))));
console.log("capella_MISSING_MARGIN_PROFILE_INDEX="+JSON.stringify(profiles.filter(p=>p.ok&&normalize(p.name)==normalize("ヤマニンチェルキ")).map(p=>(p.runs||[]).map((run,index)=>({index,date:run.date,raceName:run.raceName,raceCname:run.raceCname,marginFetched:run.marginFetched,paceFetched:run.paceFetched})))));
console.log("capella_MISSING_MARGIN_RESULT_ROWS="+JSON.stringify(importedJraWindow.filter(run=>run.marginFetched!==true).map(run=>{const horse=importedHorses.find(h=>(h.jraPastRuns||[]).includes(run));const rows=Object.entries(resultByRace.get(run.raceCname)||{}).filter(([name])=>normalize(name)===normalize(horse?.name||"")).map(([name,value])=>({name,...value}));return {date:run.date,raceName:run.raceName,raceCname:run.raceCname,horse:horse?.name,rows};})));
assert.equal(importedJraWindow.filter(r=>r.marginFetched===true).length,importedJraWindow.length,"Actual JRA import flow must attach margins to every scoring-window starter");
assert.equal(importedJraWindow.filter(r=>r.paceFetched===true).length,importedJraWindow.length,"Actual JRA import flow must attach pace data to every scoring-window starter");
assert.equal(importedScores.length,16,"Actual JRA import flow must calculate all 16 app scores");
assert.ok(importedScores.every(row=>Number.isFinite(row.score)),"Actual JRA import flow scores must be finite");
assert.ok(importedScores.some(row=>Math.abs(row.paceAdjustment)>0.000001),"Actual JRA import flow must link pace adjustments to scoring");
assert.ok(importWindow.localStorage.getItem("uma_margin_backtest_archive_v1"),"Actual JRA import flow must save its margin archive");
console.log("capella_NAR_IMPORT_DIAGNOSTICS="+JSON.stringify({status:importWindow.document.getElementById("jraProfileStatus").textContent,profiles:regionalPayload.data.profiles.map(p=>({name:p.name,ok:p.ok,noRegionalStarts:p.noRegionalStarts,runCount:Array.isArray(p.runs)?p.runs.length:null,error:p.error||"",matchedHorse:importSeed.some(h=>normalize(h.name)===normalize(p.name))}))}));
assert.ok(importWindow.document.getElementById("jraProfileStatus").textContent.includes("NAR公式履歴：16/16頭"),"All 16 runners must have either verified NAR history or verified no-local-start status");
assert.ok(!importWindow.document.getElementById("jraProfileStatus").textContent.includes("未取得・照合不可"),"NAR import must finish without unresolved official-history errors");
console.log("capella_APP_IMPORT_FLOW="+JSON.stringify({
  importedHorseCount:importedHorses.length,
  newestFirst:importedOrderMatches,
  importedPriorRuns:importedHorses.reduce((n,h)=>n+h.jraPastRuns.length,0),
  expectedImportedRuns,
  regionalScoreImpact,
  jraScoringWindowRuns:importedJraWindow.length,
  jraScoringWindowMarginRows:importedJraWindow.filter(r=>r.marginFetched===true).length,
  jraScoringWindowPaceRows:importedJraWindow.filter(r=>r.paceFetched===true).length,
  scores:importedScores.map(row=>({name:row.name,score:Number(row.score.toFixed(3)),paceAdjustment:Number(row.paceAdjustment.toFixed(3))})),
  status:importWindow.document.getElementById("jraProfileStatus").textContent.slice(0,500)
}));
importWindow.close();



console.log("PASS: capella 16-runner targeted official JRA history, margin, pace and corner-position verification.");
})().catch(error=>{console.error(error);process.exitCode=1;});
