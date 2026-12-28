(async () => {
const assert = require("node:assert/strict");
const worker = "https://uma-baba-api.norihisa-19740617.workers.dev";
const targetDate = 20261108;
const targetRaceCname = "pw01sde1008202605021120261108/DE";
const expectedHorses = [
  "ロードクロンヌ","テスティモーネ","パシアンジャン","ヴァルツァーシャル",
  "ムルソー","ビービークローサー","トリポリタニア","ショウナンバンライ",
  "サイモンザナドゥ","マイノワール","ルシュヴァルドール","ラムジェット",
  "シゲルショウグン","レヴォントゥレット","シリウスコルト","バスタードサフラン"
];
const profileCnames = [
  "pw01dud102021100169/CD","pw01dud102022103686/E2",
  "pw01dud102021104503/3B","pw01dud102019102437/1D",
  "pw01dud102021103020/1E","pw01dud102023100547/A3",
  "pw01dud102022104928/EA","pw01dud102023107036/B4",
  "pw01dud102020104497/DA","pw01dud102021104411/34",
  "pw01dud102021105630/32","pw01dud102021106640/31",
  "pw01dud102020101694/16","pw01dud102021103717/8A",
  "pw01dud102021104094/49","pw01dud102021106610/01"
];
const normalize = value => String(value||"").normalize("NFKC")
  .replace(/[（(【\[].*?[）)】\]]/g,"")
  .replace(/(ブリンカー着用|チークピーシズ着用|シャドーロール着用|ホライゾネット着用|メンコ着用|リングハミ着用|クロス鼻革着用|舌を括る|舌括り着用)/g,"")
  .replace(/[\s　]+/g,"").replace(/[・･]/g,"").trim();
const dateKey = value => {
  const m=String(value||"").match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
  return m?Number(m[1])*10000+Number(m[2])*100+Number(m[3]):0;
};
const fetchJson = async (url,label) => {
  let last="";
  for(let attempt=0;attempt<3;attempt++){
    try{
      if(attempt)await new Promise(resolve=>setTimeout(resolve,5000*attempt));
      const response=await fetch(url,{signal:AbortSignal.timeout(180000)});
      if(!response.ok){last="HTTP "+response.status;continue;}
      const payload=await response.json();
      if(!payload.ok){last=JSON.stringify(payload);continue;}
      return payload;
    }catch(error){last=String(error?.message||error);}
  }
  throw new Error(label+" failed after retries: "+last);
};
const profileQuery=new URLSearchParams({cname:profileCnames.join(",")});
const profilePayload=await fetchJson(worker+"/profiles?"+profileQuery,"Miyako JRA horse profiles");
const profiles=profilePayload.data?.profiles||[];
assert.equal(profiles.length,16,"Expected 16 official JRA profile responses");
const profileByName=new Map(profiles.filter(p=>p.ok).map(p=>[normalize(p.name),p]));
const missingProfiles=expectedHorses.filter(name=>!profileByName.has(normalize(name)));
console.log("MIYAKO_PROFILE_DIAGNOSTICS="+JSON.stringify({requested:profiles.map(p=>({cname:p.profileCname,ok:p.ok,name:p.name||"",error:p.error||""})),missingProfiles},null,2));
assert.deepEqual(missingProfiles,[],"Official JRA profile names did not cover the full Miyako field");
const selectedProfiles=expectedHorses.map(name=>profileByName.get(normalize(name)));
const priorByHorse=selectedProfiles.map(profile=>({
  horse:profile.name,
  runs:(profile.runs||[]).filter(run=>dateKey(run.date)>0&&dateKey(run.date)<targetDate&&run.raceCname)
    .sort((a,b)=>dateKey(b.date)-dateKey(a.date)).slice(0,5)
}));
assert.ok(priorByHorse.every(item=>item.runs.length>=3),
  "At least one Miyako runner has fewer than three prior official JRA starts in its profile");
const raceCnames=[...new Set([targetRaceCname,...priorByHorse.flatMap(item=>item.runs.map(run=>run.raceCname))])];
const resultByRace=new Map();
const pageFailures=new Map();
for(let offset=0;offset<raceCnames.length;offset+=12){
  const batch=raceCnames.slice(offset,offset+12);
  const query=new URLSearchParams({cname:batch.join(",")});
  const payload=await fetchJson(worker+"/margins?"+query,"JRA historical result pages");
  for(const [cname,rows] of Object.entries(payload.data?.results||{}))resultByRace.set(cname,rows);
  for(const [cname,error] of Object.entries(payload.data?.failures||{}))pageFailures.set(cname,error);
  console.log("MIYAKO_RESULT_PAGE_PROGRESS "+Math.min(offset+batch.length,raceCnames.length)+"/"+raceCnames.length+
    " fetched="+resultByRace.size+" failed="+pageFailures.size);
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
  assert.ok(valid.length>=3,item.horse+" has only "+valid.length+" valid prior runs with margin, pace and corner positions");
  const rates=valid.slice(0,5).map(run=>firstRecordedPosition(run)/Number(run.fieldSize));
  predictions.push({horse:item.horse,validPriorRuns:valid.length,predictedStyle:styleFromRate(median(rates))});
}
const targetRows=resultByRace.get(targetRaceCname);
assert.ok(targetRows,"Official JRA Miyako Stakes result page was not returned");
const actualByHorseNo=new Map();
for(const [horseName,row] of Object.entries(targetRows)){
  const horseNo=Number(row.horseNo);
  const first=firstRecordedPosition(row);
  if(horseNo>=1&&horseNo<=16&&first>=1&&first<=16){
    actualByHorseNo.set(horseNo,{horseNo,horse:horseName,firstCornerPosition:first,
      finish:row.finish??null,marginFetched:Boolean(row.marginFetched),marginText:row.marginText||"",
      marginToWinner:row.marginToWinner??null,paceFetched:Boolean(row.paceFetched),
      cornerNumbers:row.cornerNumbers||[],cornerPositions:row.cornerPositions||[]});
  }
}
assert.equal(actualByHorseNo.size,16,"Miyako official first-recorded-corner data must cover all 16 runners");
const actualByName=new Map([...actualByHorseNo.values()].map(row=>[normalize(row.horse),row]));
const comparisons=predictions.map(row=>{
  const actual=actualByName.get(normalize(row.horse));
  assert.ok(actual,"Target JRA result horse-name mismatch: "+row.horse);
  return {...row,actualStyle:styleFromRate(actual.firstCornerPosition/16),
    actualFirstCornerPosition:actual.firstCornerPosition,correct:row.predictedStyle===styleFromRate(actual.firstCornerPosition/16)};
});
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
  target:"2026-11-08 Kyoto 11R Miyako Stakes",
  officialProfileCoverage:profiles.filter(p=>p.ok).length+"/16",
  expectedHorseNameCoverage:16-missingProfiles.length+"/16",
  targetOfficialResultPage:resultByRace.has(targetRaceCname),
  targetFirstCornerCoverage:actualByHorseNo.size+"/16",
  targetMarginCoverage:[...actualByHorseNo.values()].filter(x=>x.marginFetched).length+"/16",
  targetPaceCoverage:[...actualByHorseNo.values()].filter(x=>x.paceFetched).length+"/16",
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
console.log("MIYAKO_TARGETED_VALIDATION_REPORT="+JSON.stringify(report,null,2));
assert.equal(resultByRace.has(targetRaceCname),true,"Miyako result page was not fetched");
assert.equal(predictions.length,16,"All 16 runners must receive a prior-history prediction");
assert.equal(actualByHorseNo.size,16,"All 16 target corner positions must be verified");
console.log("PASS: Miyako 16-runner targeted official JRA history, margin, pace and corner-position verification.");
})().catch(error=>{console.error(error);process.exitCode=1;});
