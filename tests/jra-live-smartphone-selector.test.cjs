const assert = require("node:assert/strict");

(async () => {
  const base = "https://sp.jra.jp";
  const ua = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36";
  const response = await fetch(base + "/JRADB/accessJ.html", {
    method:"POST",
    headers:{
      "User-Agent":ua,
      "Accept":"application/json, text/javascript, */*; q=0.01",
      "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
      "Origin":base,
      "Referer":base + "/",
      "Content-Type":"application/x-www-form-urlencoded; charset=UTF-8",
      "X-Requested-With":"XMLHttpRequest"
    },
    body:"CNAME=" + encodeURIComponent("pw01iwtS3/CD"),
    signal:AbortSignal.timeout(20000)
  });
  const bytes=await response.arrayBuffer();
  const body=new TextDecoder("shift_jis").decode(bytes).replace(/^\uFEFF/,"").trim();
  assert.equal(response.status,200,"JRA smartphone meeting JSON HTTP status");
  let payload;
  try { payload=JSON.parse(body); }
  catch(error) { throw new Error("JRA smartphone meeting response was not JSON: "+String(error?.message||error).slice(0,200)+" body="+body.slice(0,300)); }
  assert.ok(Array.isArray(payload.kaisai_info),"JRA smartphone JSON has no kaisai_info array");
  const meeting=payload.kaisai_info.find(item=>item?.jyoname==="中山");
  assert.ok(meeting,"JRA smartphone JSON did not include Nakayama: "+JSON.stringify(payload.kaisai_info.map(item=>({jyoname:item?.jyoname,day:item?.day,kai:item?.kai}))));
  assert.ok(Array.isArray(meeting.race),"JRA smartphone meeting JSON has no race array");
  console.log("JRA_MOBILE_MEETING_SHAPE "+JSON.stringify({
    meetingKeys:Object.keys(meeting||{}),meeting:{jyoname:meeting.jyoname,day:meeting.day,kai:meeting.kai},
    raceCount:meeting.race.length,
    kaisai_ymd:meeting.kaisai_ymd,decided_link_para:meeting.decided_link_para,
    decided_link_para_sp:meeting.decided_link_para_sp,ba_s:meeting.ba_s,ba_d:meeting.ba_d,
    class:meeting.class,meetingJson:meeting,
    races:meeting.race.map(item=>({keys:Object.keys(item||{}),race_no:item?.race_no,race_name:item?.race_name,para_sp:item?.para_sp}))
  }));
  const race=meeting.race.find(item=>String(item?.race_no||"").replace(/R$/i,"").replace(/^0+/,"")==="11");
  assert.ok(race,"JRA smartphone JSON did not include Nakayama 11R");
  assert.ok(typeof race.para_sp==="string" && race.para_sp,"JRA smartphone JSON has no para_sp for Nakayama 11R");
  console.log("JRA_MOBILE_KAISAI_SHAPE "+JSON.stringify({
    response:{status:response.status,bytes:bytes.byteLength,keys:Object.keys(payload),kaisaiInfoCount:payload.kaisai_info.length},
    meeting:{keys:Object.keys(meeting),jyoname:meeting.jyoname,day:meeting.day,kai:meeting.kai},
    race:{keys:Object.keys(race),race_no:race.race_no,race_name:race.race_name,para_sp:race.para_sp}
  }));
  assert.match(race.para_sp,/^sw01ddd/i,"Expected official smartphone detailed-entry CNAME");
  assert.ok(race.para_sp.includes("20261227"),"JRA para_sp does not identify 2026-12-27: "+race.para_sp);
  const entryResponse=await fetch(base+"/JRADB/accessD.html?CNAME="+encodeURIComponent(race.para_sp),{
    headers:{"User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","Referer":base+"/"},
    signal:AbortSignal.timeout(20000)
  });
  const entryBytes=await entryResponse.arrayBuffer();
  const entryHtml=new TextDecoder("shift_jis").decode(entryBytes);
  const profileLinks=[...entryHtml.matchAll(/accessU\.html/gi)].length;
  console.log("JRA_MOBILE_KAISAI_ENTRY "+JSON.stringify({status:entryResponse.status,bytes:entryBytes.byteLength,profileLinks,raceName:race.race_name,para_sp:race.para_sp}));
  assert.equal(entryResponse.status,200);
  assert.ok(entryHtml.includes(race.race_name||"有馬記念"));
  assert.equal(profileLinks,16);
  console.log("PASS JRA official smartphone meeting JSON -> exact para_sp -> 16-horse entry page");
})().catch(error=>{console.error(error);process.exitCode=1;});
