const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");

(async()=>{
  const worker=await import("../cloudflare-worker/src/index.js");
  const originalFetch=global.fetch;
  const horseName="テスト地方馬";
  const cells=Array(20).fill("");
  Object.assign(cells,{
    0:"2026/11/04",1:"園田",3:"テスト特別",4:"B1",5:"1,400",7:"良",
    9:"12",12:"1",13:"1",14:"1:30.0",15:"1.8",16:"37.1",
    17:"500",18:"テスト騎手",19:"56.0"
  });
  const row="<tr>"+cells.map(value=>"<td>"+value+"</td>").join("")+"</tr>";
  const searchForm='<form name="raceHorseDBForm" action="/KeibaWeb/DataRoom/DataRoomTop"><input name="k_horseName" value=""><input name="k_birthYear" value="2023"></form>';
  let requests=0;
  let parsedRun=null;
  global.fetch=async input=>{
    const url=new URL(String(input));
    requests++;
    if(url.pathname==="/KeibaWeb/DataRoom/DataRoomTop"&&!url.searchParams.has("k_horseName")){
      return {ok:true,status:200,text:async()=>searchForm};
    }
    if(url.pathname==="/KeibaWeb/DataRoom/DataRoomTop"&&url.searchParams.has("k_horseName")){
      assert.equal(url.searchParams.get("k_horseName"),horseName);
      return {
        ok:true,status:200,url:"https://www.keiba.go.jp/KeibaWeb/DataRoom/DataRoomTop?k_lineageLoginCode=123456",
        text:async()=>"<html>"+horseName+"</html>",
        clone(){return {text:async()=>"<html>"+horseName+"</html>"};}
      };
    }
    if(url.pathname==="/KeibaWeb/DataRoom/HorseMarkInfo"){
      assert.equal(url.searchParams.get("k_lineageLoginCode"),"123456");
      return {ok:true,status:200,text:async()=>"<html>"+horseName+"<table>"+row+"</table></html>"};
    }
    throw new Error("Unexpected NAR URL: "+url.href);
  };
  try{
    const response=await worker.default.fetch(new Request("https://worker.test/regional-profiles?"+new URLSearchParams({names:horseName})));
    const payload=await response.json();
    assert.equal(response.status,200,JSON.stringify(payload));
    const profile=payload.data?.profiles?.[0];
    assert.equal(profile?.ok,true,JSON.stringify(profile));
    assert.equal(profile.name,horseName);
    assert.equal(profile.lineageId,"123456");
    assert.equal(profile.runs.length,1);
    parsedRun=profile.runs[0];
    assert.equal(parsedRun.date,"2026年11月4日");
    assert.equal(parsedRun.venue,"園田");
    assert.equal(parsedRun.finish,1);
    assert.equal(parsedRun.popularity,1);
    assert.equal(parsedRun.distance,1400);
    assert.equal(parsedRun.marginToWinner,1.8);
    assert.equal(parsedRun.last3F,37.1);
    assert.equal(parsedRun.source,"NAR公式競走馬成績");
    assert.equal(requests,3);
  }finally{global.fetch=originalFetch;}

  const prefixedNoStart=await worker.default.fetch(new Request("https://worker.test/regional-profiles?"+new URLSearchParams({names:"マルガイ インビンシブルパパ"})));
  const prefixedPayload=await prefixedNoStart.json();
  assert.equal(prefixedPayload.data?.profiles?.[0]?.ok,true,"NAR no-local-start verification must accept the JRA prefix");
  assert.equal(prefixedPayload.data?.profiles?.[0]?.name,"マルガイ インビンシブルパパ","NAR profile must retain the requested display name");
  assert.equal(prefixedPayload.data?.profiles?.[0]?.noRegionalStarts,true,"verified no-local-start horse must not be sent through ambiguous NAR name search");

  const app=fs.readFileSync("app.js","utf8");
  const start=app.indexOf("function jraDateKey(value){");
  const end=app.indexOf("function applyJraOfficialResultStatus(run, margin){",start);
  assert.ok(start>=0&&end>start,"date and regional merge helpers exist");
  const context=vm.createContext({String,Number,Array,Map,Date});
  vm.runInContext(app.slice(start,end),context);
  const horse={
    name:horseName,
    jraPastRuns:[
      {date:"2026年11月4日",venue:"園田",raceName:"テスト特別",distance:1400,finish:2,source:"JRA保存履歴"},
      {date:"2026年12月13日",venue:"中山",raceName:"対象レース",distance:1200},
      {date:"2026年12月14日",venue:"園田",raceName:"未来レース",distance:1400},
      {date:"不明",venue:"園田",raceName:"日付不明",distance:1400}
    ]
  };
  const regional={
    ok:true,name:horseName,runs:[
      {...parsedRun,finish:1},
      {date:"2026年11月1日",venue:"園田",raceName:"地方追加",distance:1400,finish:3,source:"NAR公式競走馬成績"},
      {date:"2026年12月13日",venue:"中山",raceName:"対象日混入",distance:1200},
      {date:"2026年12月15日",venue:"園田",raceName:"未来混入",distance:1400},
      {date:"不明",venue:"園田",raceName:"不明日混入",distance:1400}
    ]
  };
  const added=context.mergeRegionalHorseRuns(horse,regional,20261213);
  assert.equal(added,1,"only one new pre-race NAR run is added");
  assert.equal(horse.jraPastRuns.length,2,"duplicate JRA/NAR run is merged once");
  assert.deepEqual(Array.from(horse.jraPastRuns,x=>x.raceName).sort(),["テスト特別","地方追加"].sort());
  const duplicate=horse.jraPastRuns.find(x=>x.raceName==="テスト特別");
  assert.equal(duplicate.finish,2,"existing verified JRA result is retained on duplicate");
  assert.equal(duplicate.source,"JRA保存履歴");
  assert.equal(context.isPriorRaceDate("2026年12月13日",20261213),false);
  assert.equal(context.isPriorRaceDate("2026年12月12日",20261213),true);
  const prefixedHorse={name:"マルガイ "+horseName,jraPastRuns:[]};
  assert.equal(context.mergeRegionalHorseRuns(prefixedHorse,regional,20261213),2,"prefix-normalized NAR horse name must match its JRA entry");
  const before=horse.jraPastRuns.length;
  assert.equal(context.mergeRegionalHorseRuns(horse,{...regional,name:"別の馬"},20261213),-1);
  assert.equal(horse.jraPastRuns.length,before,"name mismatch must not merge another horse's history");
  assert.equal(context.mergeRegionalHorseRuns(horse,regional,0),0,"unknown target date fails closed");
  assert.equal(horse.jraPastRuns.length,0,"unknown target date cannot retain scoring history");
  console.log("PASS: NAR official profile route, field parsing, exact-name merge, duplicate handling and strict target-date cutoff.");
})().catch(error=>{console.error(error);process.exit(1);});
