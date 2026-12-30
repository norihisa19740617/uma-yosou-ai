const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
(async()=>{
 const base="https://www.keiba.go.jp";
 const top=base+"/KeibaWeb/DataRoom/DataRoomTop";
 const r=await fetch(top,{headers:{"User-Agent":"Mozilla/5.0","Accept-Language":"ja,en-US;q=0.9"}});
 const html=await r.text();
 console.log("NAR_SEARCH_PAGE_STATUS="+r.status+" length="+html.length);
 assert.equal(r.status,200);
 const dom=new JSDOM(html);
 const form=dom.window.document.forms.namedItem("raceHorseDBForm");
 assert.ok(form,"raceHorseDBForm missing");
 const name=form.elements.namedItem("k_horseName");
 assert.ok(name,"k_horseName missing");
 name.value="ベストグリーン";
 const year=form.elements.namedItem("k_birthYear");
 if(year && [...year.options].some(o=>o.value==="2023"))year.value="2023";
 const params=new URLSearchParams();
 for(const el of [...form.elements]){
  if(!el.name||el.disabled||el.tagName==="BUTTON"||el.type==="submit")continue;
  if((el.type==="radio"||el.type==="checkbox")&&!el.checked)continue;
  params.append(el.name,el.value);
 }
 const searchUrl=new URL(form.getAttribute("action"),top);
 searchUrl.search=params.toString();
 const sr=await fetch(searchUrl,{headers:{"User-Agent":"Mozilla/5.0","Referer":top,"Accept-Language":"ja,en-US;q=0.9"},redirect:"follow"});
 const sh=await sr.text();
 console.log("NAR_SEARCH_RESULT_STATUS="+sr.status+" url="+sr.url+" length="+sh.length);
 assert.equal(sr.status,200);
 const resolved=new URL(sr.url);
 const lineage=resolved.searchParams.get("k_lineageLoginCode");
 assert.ok(lineage,"Official NAR search did not resolve lineage ID");
 assert.match(sh,/ベストグリーン/,"Resolved NAR horse page name mismatch");
 const historyUrl=new URL("/KeibaWeb/DataRoom/HorseMarkInfo",base);
 historyUrl.searchParams.set("k_lineageLoginCode",lineage);
 const hr=await fetch(historyUrl,{headers:{"User-Agent":"Mozilla/5.0","Referer":sr.url,"Accept-Language":"ja,en-US;q=0.9"}});
 const hh=await hr.text();
 console.log("NAR_HISTORY_STATUS="+hr.status+" url="+hr.url+" length="+hh.length);
 assert.equal(hr.status,200);
 const hd=new JSDOM(hh);
 const tables=[...hd.window.document.querySelectorAll("table")];
  const allRows=tables.flatMap(t=>[...t.querySelectorAll("tr")]);
  const first=allRows.find(tr=>tr.textContent.includes("2026/11/04"));
  console.log("NAR_FIRST_ROW_CELLS="+JSON.stringify([...first.querySelectorAll("td")].map(td=>td.textContent.replace(/\\s+/g," ").trim())));
  const matchingRows=allRows.map(tr=>tr.textContent.replace(/\\s+/g," ").trim()).filter(t=>/2026\/11\/04|2026\/09\/22|2026\/08\/13|2026\/06\/24|2026\/05\/21/.test(t));
 console.log("NAR_HISTORY_TARGET_ROWS="+JSON.stringify(matchingRows.slice(0,10)));
 assert.ok(matchingRows.length>=5,"Expected at least five pre-Capella official NAR runs");
 assert.ok(!matchingRows.some(t=>t.includes("2026/12/13")),"Target Capella race must be excluded from prior-history test window");
 const workerModule=await import("../cloudflare-worker/src/index.js");
 const endpoint=await workerModule.default.fetch(new Request("https://local-worker.test/regional-profiles?"+new URLSearchParams({names:"ベストグリーン"})));
 const payload=await endpoint.json();
 assert.equal(endpoint.status,200,"NAR regional profile endpoint must respond successfully");
 assert.equal(payload.ok,true,"NAR regional profile endpoint must return ok");
 const profile=payload.data?.profiles?.find(item=>item.name==="ベストグリーン");
 assert.equal(profile?.ok,true,"NAR endpoint must resolve Best Green by horse name");
 assert.ok(profile.runs.length>=5,"NAR endpoint must parse at least five official history rows");
 const prior=profile.runs.filter(run=>/^(2026年(?:11|9|8|6|5)月)/.test(run.date));
 assert.ok(prior.length>=5,"NAR endpoint must include the five verified pre-Capella runs");
 const november=profile.runs.find(run=>run.date==="2026年11月4日");
 assert.ok(november,"NAR endpoint must parse the 2026-11-04 Sonoda run");
 assert.equal(november.venue,"園田");
 assert.equal(november.finish,1,"NAR finish position must use the official finish column");
 assert.equal(november.popularity,1,"NAR popularity must use the official popularity column");
 assert.equal(november.distance,1400);
 assert.equal(november.marginToWinner,1.8);
 assert.equal(november.last3F,37.1);
 const app=await require("node:fs").promises.readFile("app.js","utf8");
 assert.match(app,/regional-profiles/,"App must call the NAR official profile endpoint");
 assert.match(app,/mergeRegionalHorseRuns\(horse,profile,jraDateKey\(targetRaceDate\)\)/,"NAR history must merge through the guarded common scoring helper");
 assert.match(app,/isPriorRaceDate\(run\.date,targetDateKey\)/,"NAR history must use the shared fail-closed target-date guard");
 console.log("NAR_APP_INTEGRATION="+JSON.stringify({
  resolved:profile.name,officialRuns:profile.runs.length,priorRuns:prior.length,
  sample:{date:november.date,venue:november.venue,finish:november.finish,popularity:november.popularity,distance:november.distance,margin:november.marginToWinner,last3F:november.last3F},
  appMerge:true,targetDateCutoff:true
 }));
})().catch(e=>{console.error(e);process.exit(1);});
