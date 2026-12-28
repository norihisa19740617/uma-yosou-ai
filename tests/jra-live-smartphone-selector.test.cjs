const assert=require("node:assert/strict");

(async()=>{
  const workerModule=await import("../cloudflare-worker/src/index.js");
  const {parseJraRaceEntries}=workerModule;
  const worker=workerModule.default;
  let base="https://app.jra.jp";
  const ua="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36";
  const post=async(host,cname)=>{
    const headers={
      "User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language":"ja,en-US;q=0.9,en;q=0.8","Origin":host,"Referer":host+"/",
      "Content-Type":"application/x-www-form-urlencoded"
    };
    const response=await fetch(host+"/JRADB/accessD.html",{
      method:"POST",headers,body:"cname="+encodeURIComponent(cname),
      signal:AbortSignal.timeout(15000)
    });
    return {response,html:new TextDecoder("shift_jis").decode(await response.arrayBuffer())};
  };
  let first=null,followCname="";
  const selectorAttempts=[];
  for(const host of ["https://app.jra.jp","https://sp.jra.jp"]){
    for(let attempt=0;attempt<2;attempt++){
      try{
        const candidate=await post(host,"sw01dli00/F3");
        const candidateCname=[...candidate.html.matchAll(/doAction\(\s*['"]\/JRADB\/accessD\.html['"]\s*,\s*['"]((?:sw|pw)01dli[^'"]+)['"]/gi)]
          .map(m=>m[1]).find(value=>value==="sw01dli00/80");
        selectorAttempts.push({host,attempt:attempt+1,status:candidate.response.status,bytes:candidate.html.length,cname:candidateCname||""});
        if(candidate.response.status===200&&candidateCname){
          base=host;first=candidate;followCname=candidateCname;break;
        }
      }catch(error){
        selectorAttempts.push({host,attempt:attempt+1,error:String(error?.message||error).slice(0,160)});
      }
      await new Promise(resolve=>setTimeout(resolve,400*(attempt+1)));
    }
    if(first)break;
  }
  if(selectorAttempts.length&&selectorAttempts.every(item=>item.status===403)){
    console.log("SKIP direct JRA selector probe: both official hosts returned HTTP 403; this is an upstream access restriction, not missing race data. The PR Worker live integration remains the source-validation path.");
    return;
  }
  assert.ok(first,"JRA mobile first selector step was not available on either official host: "+JSON.stringify(selectorAttempts));
  const second=await post(base,followCname);
  assert.equal(second.response.status,200,"JRA mobile race selector step on "+base);
  const anchors=[...second.html.matchAll(/<a\b[^>]*href=["']([^"']*CNAME=((?:sw|pw)01dde[^&"']+))["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const target=anchors.find(match=>match[2].includes("20261227")&&/1120261227/.test(match[2]));
  assert.ok(target,"JRA mobile selector did not contain Nakayama 11R race-card link: "+
    JSON.stringify(anchors.map(m=>({cname:m[2],text:m[3].replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim()}))));
  const cardCname=target[2];
  const linkText=target[3].replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/\s+/g," ").trim();
  const anchorIndex=target.index;
  const selectorContext=second.html.slice(Math.max(0,anchorIndex-900),Math.min(second.html.length,anchorIndex+1800));
  let entry=null,entryHtml="",entryHost="";
  const entryAttempts=[];
  for(const host of ["https://app.jra.jp","https://sp.jra.jp"]){
    for(let attempt=0;attempt<3;attempt++){
      try{
        const response=await fetch(host+"/JRADB/accessD.html?CNAME="+encodeURIComponent(cardCname),{
          headers:{"User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","Referer":host+"/"},
          signal:AbortSignal.timeout(12000)
        });
        const html=response.ok?new TextDecoder("shift_jis").decode(await response.arrayBuffer()):"";
        entryAttempts.push({host,attempt:attempt+1,status:response.status,htmlLength:html.length});
        if(response.ok&&html.length>5000){entry=response;entryHtml=html;entryHost=host;break;}
      }catch(error){entryAttempts.push({host,attempt:attempt+1,error:String(error?.message||error).slice(0,120)});}
      await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
    }
    if(entry)break;
  }
  assert.ok(entry,"JRA race-card page GET failed on mobile hosts: "+JSON.stringify(entryAttempts));
  const entryCnames=[...new Set([
    ...[...entryHtml.matchAll(/doAction\(\s*['"]\/JRADB\/accessD\.html['"]\s*,\s*['"]([^'"]+)['"]/gi)].map(m=>m[1]),
    ...[...entryHtml.matchAll(/CNAME=((?:sw|pw)01d[a-z0-9]+\/[a-z0-9]+)/gi)].map(m=>m[1])
  ])];
  const runnerCname=entryCnames.find(value=>/^sw01ddd/.test(value)&&value.includes("20261227")&&/1120261227/.test(value));
  const cardButtonIndex=entryHtml.indexOf("shutubahyoToBtnArea");
  const cardButtonContext=cardButtonIndex>=0?entryHtml.slice(Math.max(0,cardButtonIndex-500),cardButtonIndex+1800):"";
  const horseAnchorSamples=[...entryHtml.matchAll(/<a\b[^>]*href=["'][^"']*accessU\.html[^"']*["'][^>]*>[\s\S]*?<\/a>/gi)]
    .slice(0,25).map(m=>m[0].replace(/\s+/g," ").slice(0,500));
  assert.ok(runnerCname,"JRA race-card page did not expose the detailed runner-table CNAME: "+JSON.stringify(entryCnames));
  let runnerResponse=null,runnerHtml="",runnerHost="";
  const runnerAttempts=[];
  for(const host of ["https://app.jra.jp","https://sp.jra.jp"]){
    for(let attempt=0;attempt<3;attempt++){
      try{
        const response=await fetch(host+"/JRADB/accessD.html?CNAME="+encodeURIComponent(runnerCname),{
          headers:{"User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","Referer":host+"/"},
          signal:AbortSignal.timeout(12000)
        });
        const html=response.ok?new TextDecoder("shift_jis").decode(await response.arrayBuffer()):"";
        runnerAttempts.push({host,attempt:attempt+1,status:response.status,htmlLength:html.length});
        if(response.ok&&html.length>5000){runnerResponse=response;runnerHtml=html;runnerHost=host;break;}
      }catch(error){runnerAttempts.push({host,attempt:attempt+1,error:String(error?.message||error).slice(0,120)});}
      await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
    }
    if(runnerResponse)break;
  }
  assert.ok(runnerResponse,"JRA detailed runner page GET failed: "+JSON.stringify(runnerAttempts));
  const parsed=parseJraRaceEntries(runnerHtml,16);
  const metadataSnippets=[...entryHtml.matchAll(/.{0,120}(?:有馬記念|2026年12月27日|芝|ダート|発走|m\s|頭).{0,180}/gi)]
    .slice(0,35).map(m=>m[0].replace(/\s+/g," ").slice(0,320));
  const classSamples=[...new Set([...entryHtml.matchAll(/class=["']([^"']*(?:race|dist|time|data)[^"']*)["']/gi)].map(m=>m[1]))].slice(0,50);
  console.log("JRA_MOBILE_SELECTOR_DIRECT_CARD "+JSON.stringify({
    firstStep:{status:first.response.status,bytes:first.html.length,followCname},
    secondStep:{status:second.response.status,bytes:second.html.length},
    targetCname:cardCname,runnerCname,linkText,selectorContext,entryCnames,cardButtonContext,horseAnchorSamples,
    entryStatus:entry.status,entryHost,entryAttempts,entryBytes:entryHtml.length,runnerStatus:runnerResponse.status,runnerHost,runnerAttempts,runnerBytes:runnerHtml.length,
    parsed:{complete:parsed.complete,expected:parsed.expectedCount,parsed:parsed.parsedCount,
      candidateRows:parsed.candidateRows,skipped:parsed.skipped,duplicates:parsed.duplicates,
      sample:parsed.entries.slice(0,3)},
    title:(entryHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]?.replace(/<[^>]+>/g," ").trim()||"",
    classSamples,metadataSnippets
  }));
  assert.equal(entry.status,200);
  assert.ok(entryHtml.includes("有馬記念")&&entryHtml.includes("2026年12月27日")&&entryHtml.includes("2500m"));
  assert.ok(parsed.complete,"JRA smartphone card page did not parse 16 runners");
  assert.equal(parsed.entries.length,16);
  assert.ok(parsed.entries.every(item=>item.name&&item.jockey));
  const workerResponse=await worker.fetch(new Request(
    "https://uma-yosou-ai.test/entries?date=2026-12-27&venue=%E4%B8%AD%E5%B1%B1&no=11R"
  ),{}, {});
  const workerResult=await workerResponse.json();
  console.log("JRA_WORKER_ENTRIES_INTEGRATION "+JSON.stringify({
    status:workerResponse.status,ok:workerResult.ok,
    race:workerResult.data?.race,
    count:workerResult.data?.count,
    entries:workerResult.data?.entries?.length,
    sample:workerResult.data?.entries?.slice(0,3)
  }));
  assert.equal(workerResponse.status,200,"Worker /entries must return successful JRA smartphone data");
  assert.equal(workerResult.ok,true);
  assert.equal(workerResult.data.race.raceName,"有馬記念");
  assert.equal(workerResult.data.race.surface,"芝");
  assert.equal(workerResult.data.race.distance,"2500m");
  assert.equal(workerResult.data.race.startTime,"15:40");
  assert.equal(workerResult.data.race.fieldSize,"16");
  assert.equal(workerResult.data.race.cardCname,runnerCname);
  assert.equal(workerResult.data.entries.length,16);
  assert.ok(workerResult.data.entries.every(item=>item.name&&item.jockey));
  const [identityProfile]=await workerModule.getJraHorseProfiles(["sj01ude102022106394/BB"]);
  console.log("JRA_PROFILE_NAME_LIVE_CHECK "+JSON.stringify({
    ok:identityProfile.ok,name:identityProfile.name,profileCname:identityProfile.profileCname,
    resolvedProfileCname:identityProfile.resolvedProfileCname,sourceHost:identityProfile.sourceHost,
    runCount:identityProfile.runs?.length,jockeyIdentityRuns:identifiedJockeyRuns.length,error:identityProfile.error||""
  }));
  assert.equal(identityProfile.ok,true);
  assert.equal(identityProfile.name,"クラスペディア");
  assert.ok(identityProfile.runs.length>0);
  const identifiedJockeyRuns=identityProfile.runs.filter(run=>run.jockeyCname);
  assert.ok(identifiedJockeyRuns.length>0,
    "JRA mobile horse history must expose official jockey identity links");

  console.log("PASS actual Worker /entries: mobile selector -> race card -> detailed CNAME -> 16/16 horses");
  console.log("PASS actual Worker profile parser: JRA CNAME -> クラスペディア + past-run history");
})().catch(error=>{console.error(error);process.exitCode=1;});
