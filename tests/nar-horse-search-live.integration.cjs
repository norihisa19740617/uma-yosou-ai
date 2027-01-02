const assert=require("node:assert/strict");
(async()=>{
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
