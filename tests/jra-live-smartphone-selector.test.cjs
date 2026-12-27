const assert = require("node:assert/strict");

(async () => {
  const hosts = ["https://sp.jra.jp","https://app.jra.jp","https://jra.jp","https://www.jra.go.jp"];
  const ua = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36";
  const homeResponse = await fetch("https://sp.jra.jp/", {
    headers:{"User-Agent":ua,"Accept":"text/html,application/xhtml+xml,*/*;q=0.8","Accept-Language":"ja,en-US;q=0.9,en;q=0.8"},
    signal:AbortSignal.timeout(15000)
  });
  const cookieValues = typeof homeResponse.headers.getSetCookie === "function"
    ? homeResponse.headers.getSetCookie()
    : [homeResponse.headers.get("set-cookie") || ""];
  const cookies = cookieValues.map(value=>value.split(";")[0]).filter(Boolean).join("; ");
  const attempts = await Promise.all(hosts.map(async base => {
    try {
      const response = await fetch(base + "/JRADB/accessJ.html", {
        method:"POST",
        headers:{
          "User-Agent":ua,
          "Accept":"application/json, text/javascript, */*; q=0.01",
          "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
          "Origin":base,
          "Referer":base + "/",
          "Content-Type":"application/x-www-form-urlencoded; charset=UTF-8",
          "X-Requested-With":"XMLHttpRequest",
          ...(base==="https://sp.jra.jp" && cookies ? {Cookie:cookies} : {})
        },
        body:"CNAME=" + encodeURIComponent("pw01iwtS3/CD"),
        signal:AbortSignal.timeout(15000)
      });
      const bytes = await response.arrayBuffer();
      const body = new TextDecoder("shift_jis").decode(bytes).replace(/^\uFEFF/,"").trim();
      let payload = null, parseError = "";
      try { payload = JSON.parse(body); } catch(error) { parseError=String(error?.message||error).slice(0,180); }
      const info = Array.isArray(payload?.kaisai_info) ? payload.kaisai_info : [];
      const meeting = info.find(item=>item?.jyoname==="中山" && String(item?.day||"").includes("12月27日"));
      const race = Array.isArray(meeting?.race)
        ? meeting.race.find(item=>String(item?.race_no||"").replace(/^0+/,"")==="11") : null;
      return {base,status:response.status,bytes:bytes.byteLength,contentType:response.headers.get("content-type")||"",
        parseError,topKeys:payload&&Object.keys(payload),kaisaiInfoCount:info.length,
        sample:info.slice(0,4).map(item=>({jyoname:item?.jyoname,day:item?.day,kai:item?.kai})),
        targetMeeting:meeting?{jyoname:meeting.jyoname,day:meeting.day}:null,
        targetRace:race?{race_no:race.race_no,race_name:race.race_name,para_sp:race.para_sp,fields:Object.keys(race)}:null,
        bodyStart:payload?undefined:body.slice(0,350)};
    } catch(error) {
      return {base,error:String(error?.message||error).slice(0,220)};
    }
  }));
  console.log("JRA_MOBILE_KAISAI_JSON_PROBES " + JSON.stringify({homeStatus:homeResponse.status,
    homeCookies:cookieValues.length,cookieNames:cookieValues.map(value=>value.split("=")[0]),attempts}));
  const success = attempts.find(item=>item.targetRace?.para_sp);
  assert.ok(success,"JRA official homepage meeting JSON did not yield the 2026-12-27 Nakayama 11R para_sp CNAME");
  assert.match(success.targetRace.para_sp,/^sw01ddd/i);
  const entryResponse=await fetch("https://sp.jra.jp/JRADB/accessD.html?CNAME="+encodeURIComponent(success.targetRace.para_sp),{
    headers:{"User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","Referer":"https://sp.jra.jp/"},
    signal:AbortSignal.timeout(20000)
  });
  const entryBytes=await entryResponse.arrayBuffer();
  const entryHtml=new TextDecoder("shift_jis").decode(entryBytes);
  const profileLinks=[...entryHtml.matchAll(/accessU\.html/gi)].length;
  console.log("JRA_MOBILE_KAISAI_ENTRY " + JSON.stringify({host:"https://sp.jra.jp",status:entryResponse.status,
    bytes:entryBytes.byteLength,profileLinks,raceName:success.targetRace.race_name,para_sp:success.targetRace.para_sp}));
  assert.equal(entryResponse.status,200);
  assert.ok(entryHtml.includes(success.targetRace.race_name||"有馬記念"));
  assert.equal(profileLinks,16);
  console.log("PASS JRA official meeting JSON -> para_sp -> smartphone 16-horse entry page");
})().catch(error => { console.error(error); process.exitCode=1; });
