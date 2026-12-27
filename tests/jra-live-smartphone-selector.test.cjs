const assert = require("node:assert/strict");

(async () => {
  const base = "https://sp.jra.jp";
  const wanted = { venue:"中山", day:"12月27日", raceNo:"11", raceName:"有馬記念" };
  // Reproduce the request used by JRA's official top_2025_sp.js:
  // POST /JRADB/accessJ.html with CNAME=pw01iwtS3/CD.
  const response = await fetch(base + "/JRADB/accessJ.html", {
    method:"POST",
    headers:{
      "User-Agent":"Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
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
  const bytes = await response.arrayBuffer();
  const body = new TextDecoder("shift_jis").decode(bytes).replace(/^\uFEFF/,"").trim();
  assert.equal(response.status,200,"JRA smartphone meeting JSON HTTP status");
  let payload;
  try { payload = JSON.parse(body); }
  catch (error) { throw new Error("JRA smartphone meeting response was not JSON: " + String(error?.message || error).slice(0,240) + " body=" + body.slice(0,500)); }
  assert.ok(Array.isArray(payload.kaisai_info),"JRA JSON must contain kaisai_info array");
  const meeting = payload.kaisai_info.find(item =>
    item?.jyoname === wanted.venue && String(item?.day || "").includes(wanted.day)
  );
  assert.ok(meeting,"JRA mobile JSON did not contain requested venue/date: " +
    JSON.stringify(payload.kaisai_info.slice(0,12).map(item=>({jyoname:item?.jyoname,day:item?.day,kai:item?.kai}))));
  assert.ok(Array.isArray(meeting.race),"JRA mobile meeting has no race array");
  const race = meeting.race.find(item =>
    String(item?.race_no || "").replace(/^0+/,"") === wanted.raceNo
  );
  assert.ok(race,"JRA mobile JSON did not contain requested race: " +
    JSON.stringify(meeting.race.slice(0,15).map(item=>({race_no:item?.race_no,race_name:item?.race_name}))));
  assert.ok(typeof race.para_sp === "string" && race.para_sp,
    "JRA mobile JSON did not provide para_sp for target race: " + JSON.stringify(race));
  assert.match(race.para_sp,/^sw01ddd/i,"Expected official smartphone detailed-entry CNAME, not a guessed alias");
  const entryResponse = await fetch(base + "/JRADB/accessD.html?CNAME=" + encodeURIComponent(race.para_sp),{
    headers:{
      "User-Agent":"Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
      "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Referer":base + "/"
    },
    signal:AbortSignal.timeout(20000)
  });
  const entryBytes = await entryResponse.arrayBuffer();
  const entryHtml = new TextDecoder("shift_jis").decode(entryBytes);
  const profileLinks = [...entryHtml.matchAll(/accessU\.html/gi)].length;
  const result = {
    meetingJson:{status:response.status,bytes:bytes.byteLength,keys:Object.keys(payload),
      kaisaiInfoCount:payload.kaisai_info.length,venue:meeting.jyoname,day:meeting.day,kai:meeting.kai},
    race:{race_no:race.race_no,race_name:race.race_name,para_sp:race.para_sp,
      fields:Object.keys(race)},
    entry:{status:entryResponse.status,url:entryResponse.url,bytes:entryBytes.byteLength,
      profileLinks,hasRaceName:entryHtml.includes(race.race_name || wanted.raceName)}
  };
  console.log("JRA_MOBILE_KAISAI_JSON " + JSON.stringify(result));
  assert.equal(entryResponse.status,200,"JRA smartphone detailed entry HTTP status");
  assert.ok(entryHtml.length>5000,"JRA smartphone detailed entry HTML was unexpectedly short");
  assert.ok(entryHtml.includes(race.race_name || wanted.raceName),"Detailed entry page does not match JSON race name");
  assert.equal(profileLinks,16,"JRA smartphone detailed entry must expose all 16 horse-profile links");
  console.log("PASS JRA smartphone homepage JSON -> para_sp -> official 16-horse entry page");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
