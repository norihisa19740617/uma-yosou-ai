const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const app = fs.readFileSync("app.js", "utf8");
const start = app.indexOf("function applyJraOfficialResultStatus(run, margin){");
const end = app.indexOf("\n\nasync function fetchJraHorseProfiles()", start);
assert.ok(start >= 0 && end > start, "official result status mapper exists");
const context = vm.createContext({ String });
vm.runInContext(app.slice(start, end), context);

for (const [source, expected, excluded] of [
  ["除外", "excluded", true],
  ["除", "excluded", true],
  ["取消", "cancelled", true],
  ["中止", "dnf", false],
  ["競走中止", "dnf", false],
  ["失格", "disqualified", false]
]) {
  const run = { finish: 9, marginFetched: true };
  context.applyJraOfficialResultStatus(run, { status: source, marginNotApplicable: true });
  assert.equal(run.resultStatus, expected, source + " status");
  assert.equal(run.excluded, excluded, source + " excluded flag");
  assert.equal(run.marginNotApplicable, true, source + " margin applicability");
  assert.equal(run.marginFetched, false, source + " margin fetch flag");
  assert.equal(run.finish, null, source + " finish must not be treated as a numeric placing");
}
const worker = fs.readFileSync("cloudflare-worker/src/index.js", "utf8");
assert.match(worker, /resultStatus:.*statusMatch/, "JRA profile rows carry normalized result status");
assert.match(worker, /resultStatus,\s*excluded:resultStatus===\"excluded\"\|\|resultStatus===\"cancelled\"/,
  "JRA official result rows carry excluded/cancelled status");

(async()=>{
  const workerModule=await import("../cloudflare-worker/src/index.js");
  const originalFetch=global.fetch;
  const OriginalTextDecoder=global.TextDecoder;
  const rows=[
    ["除外","テスト除外馬",1],
    ["取消","テスト取消馬",2],
    ["中止","テスト中止馬",3],
    ["失格","テスト失格馬",4],
    ["1","テスト勝馬",5]
  ];
  const html="<html><table>"+rows.map(([status,name,no])=>
    "<tr><td>"+status+"</td><td></td><td>"+no+"</td><td><a href=\"/JRADB/accessU.html?CNAME=pw01dud102026100001/0"+no+"\">"+name+"</a></td></tr>"
  ).join("")+"</table></html>";
  global.TextDecoder=class { decode(bytes){return Buffer.from(bytes).toString("utf8");} };
  global.fetch=async()=>new Response(Buffer.from(html,"utf8"),{status:200,headers:{"content-type":"text/html"}});
  try{
    const response=await workerModule.default.fetch(new Request("https://worker.test/margins?cname=pw01sde0106202605041120261213/75"),{},{});
    const payload=await response.json();
    assert.equal(response.status,200,JSON.stringify(payload));
    assert.ok(payload.data?.results?.["pw01sde0106202605041120261213/75"],"Worker parser returned no rows: "+JSON.stringify(payload));
    const result=payload.data.results["pw01sde0106202605041120261213/75"];
    for(const [status,name,expected,excluded] of [
      ["除外","テスト除外馬","excluded",true],
      ["取消","テスト取消馬","cancelled",true],
      ["中止","テスト中止馬","dnf",false],
      ["失格","テスト失格馬","disqualified",false]
    ]){
      assert.ok(result[name],"missing "+name+"; parsed keys="+JSON.stringify(Object.keys(result))+" payload="+JSON.stringify(payload));
      assert.equal(result[name].resultStatus,expected,status+" parser status");
      assert.equal(result[name].excluded,excluded,status+" parser excluded flag");
      assert.equal(result[name].marginNotApplicable,true,status+" parser margin applicability");
    }
    assert.equal(result["テスト勝馬"].resultStatus,"finished","normal finisher status");
    assert.equal(result["テスト勝馬"].excluded,false,"normal finisher must not be excluded");
    const multiCellHtml="<html><table><tr><td></td><td></td><td>4</td><td><a href=\"/JRADB/accessU.html?CNAME=pw01dud102026100001/04\">セル位置違い除外馬</a> 除外</td></tr></table></html>";
    global.fetch=async()=>new Response(Buffer.from(multiCellHtml,"utf8"),{status:200,headers:{"content-type":"text/html"}});
    const multiResponse=await workerModule.default.fetch(new Request("https://worker.test/margins?cname=pw01sde0106202605041120261213/76"),{},{});
    const multiPayload=await multiResponse.json();
    const multiResult=multiPayload.data?.results?.["pw01sde0106202605041120261213/76"]?.["セル位置違い除外馬"];
    assert.equal(multiResult?.resultStatus,"excluded","official non-runner status must be found when the table puts the status in a non-leading cell");
    assert.equal(multiResult?.marginNotApplicable,true,"multi-cell non-runner margin must be not applicable");
    // JRA mobile horse profiles abbreviate the official "除外" label to a standalone "除".
    const profileHtml="<html><h1>競走馬情報</h1><div class=\"bameiSection\">モンドプリューム</div><h2>プロフィール</h2><table><tr><td>2026年9月12日 中山 <a href=\"/JRADB/accessS.html?CNAME=pw01sde1006202604031120260912/C5\">ラジオ日本賞</a> ダ1200 重 15頭 ユキマル</td><td>除 506kg 58.0</td></tr></table></html>";
    global.fetch=async()=>new Response(Buffer.from(profileHtml,"utf8"),{status:200,headers:{"content-type":"text/html"}});
    const profileResponse=await workerModule.default.fetch(new Request("https://worker.test/profiles?cname=sj01ude102020103876/91"),{},{});
    const profilePayload=await profileResponse.json();
    const mondoplumRun=profilePayload.data?.profiles?.[0]?.runs?.find(run=>run.date==="2026年9月12日"&&run.raceName==="ラジオ日本賞");
    assert.equal(mondoplumRun?.resultStatus,"excluded","JRA mobile profile abbreviation 除 must normalize to excluded");
    assert.equal(mondoplumRun?.excluded,true,"JRA mobile profile abbreviation 除 must set excluded true");
    assert.equal(mondoplumRun?.marginNotApplicable,true,"JRA mobile profile abbreviation 除 must mark margin not applicable");
    console.log("PASS: Worker margin parser reads official non-runner rows and distinguishes excluded, cancelled, DNF and disqualified.");
  }finally{global.fetch=originalFetch;global.TextDecoder=OriginalTextDecoder;}
})().catch(error=>{console.error(error);process.exitCode=1;});

