const assert = require("node:assert/strict");

(async () => {
  const {parseJraRaceEntries}=await import("../cloudflare-worker/src/index.js");
  const base="https://app.jra.jp";
  const ua="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36";
  const headers={
    "User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language":"ja,en-US;q=0.9,en;q=0.8","Origin":base,"Referer":"https://sp.jra.jp/",
    "Content-Type":"application/x-www-form-urlencoded"
  };
  const selectorCname="sw01dli00/80";
  const selectorResponse=await fetch(base+"/JRADB/accessD.html",{
    method:"POST",headers,body:"cname="+encodeURIComponent(selectorCname),
    signal:AbortSignal.timeout(15000)
  });
  const selectorHtml=new TextDecoder("shift_jis").decode(await selectorResponse.arrayBuffer());
  assert.equal(selectorResponse.status,200,"JRA mobile selector status");
  const eventCnames=[...new Set([
    ...[...selectorHtml.matchAll(/doAction\(\s*['"]\/JRADB\/accessD\.html['"]\s*,\s*['"]((?:sw|pw)01drl[^'"]+)['"]/gi)].map(m=>m[1]),
    ...[...selectorHtml.matchAll(/CNAME=((?:sw|pw)01drl[^&"'<>\s]+)/gi)].map(m=>m[1])
  ])];
  const eventCname=eventCnames.find(value=>value.startsWith("sw01drl0006")&&value.includes("20261227"));
  assert.ok(eventCname,"JRA mobile selector did not expose Nakayama 2026-12-27 event CNAME: "+JSON.stringify(eventCnames));
  const selectorCookies=typeof selectorResponse.headers.getSetCookie==="function"
    ? selectorResponse.headers.getSetCookie().map(value=>value.split(";")[0]).filter(Boolean).join("; ")
    : (selectorResponse.headers.get("set-cookie")||"").split(";")[0];
  const meetingAttempts=[];
  let meetingResponse=null,meetingHtml="",meetingHost="";
  for(const host of ["https://app.jra.jp","https://sp.jra.jp","https://jra.jp","https://www.jra.go.jp"]){
    for(let attempt=0;attempt<3;attempt++){
      try{
        const response=await fetch(host+"/JRADB/accessD.html",{
          method:"POST",
          headers:{
            ...headers,"Origin":host,"Referer":host+"/",
            ...(host==="https://app.jra.jp"&&selectorCookies?{Cookie:selectorCookies}:{})
          },
          body:"cname="+encodeURIComponent(eventCname),
          signal:AbortSignal.timeout(12000)
        });
        const html=response.ok?new TextDecoder("shift_jis").decode(await response.arrayBuffer()):"";
        meetingAttempts.push({host,attempt:attempt+1,status:response.status,htmlLength:html.length});
        if(response.ok){meetingResponse=response;meetingHtml=html;meetingHost=host;break;}
      }catch(error){
        meetingAttempts.push({host,attempt:attempt+1,error:String(error?.message||error).slice(0,120)});
      }
      await new Promise(resolve=>setTimeout(resolve,500*(attempt+1)));
    }
    if(meetingResponse)break;
  }
  assert.ok(meetingResponse,"JRA mobile event CNAME POST failed on all official hosts: "+JSON.stringify(meetingAttempts));
  const rows=[...meetingHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(match=>match[1])
    .filter(row=>/class=["'][^"']*\brace_num\b/i.test(row)&&/CNAME=(?:sw|pw)01dde/i.test(row));
  const selectedRow=rows.find(row=>{
    const cardMatch=row.match(/CNAME=((?:sw|pw)01dde[^&"']+)/i);
    if(!cardMatch)return false;
    const numberMatch=cardMatch[1].match(/^(?:sw|pw)01dde\d{2}\d{2}\d{4}\d{2}\d{2}(\d{2})\d{8}\//);
    const altMatch=row.match(/alt=["']\s*(\d+)\s*レース/i);
    const number=altMatch?altMatch[1].padStart(2,"0"):numberMatch?numberMatch[1]:"";
    return number==="11";
  });
  assert.ok(selectedRow,"JRA Nakayama event page did not expose the 11R race row; rows="+rows.length);
  const cardCname=selectedRow.match(/CNAME=((?:sw|pw)01dde[^&"']+)/i)?.[1]||"";
  const titleMatch=selectedRow.match(/<td\b[^>]*class=["'][^"]*\brace_name\b[^"]*["'][^>]*>([\s\S]*?)<\/td>/i);
  const title=(titleMatch?.[1]||"").replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/\s+/g," ").trim();
  const distMatch=selectedRow.match(/<td\b[^>]*class=["'][^"]*\bdist\b[^"]*["'][^>]*>([\s\S]*?)<\/td>/i);
  const raceData=(distMatch?.[1]||"").replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/\s+/g," ").trim();
  const timeMatch=selectedRow.match(/<td\b[^>]*class=["'][^"]*\btime\b[^"]*["'][^>]*>([\s\S]*?)<\/td>/i);
  const timeText=(timeMatch?.[1]||"").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
  console.log("JRA_MOBILE_SELECTOR_CHAIN "+JSON.stringify({
    selectorCname,selectorBytes:selectorHtml.length,eventCname,eventCnames,
    selectorSetCookie:Boolean(selectorCookies),meetingAttempts,meetingHost,meetingBytes:meetingHtml.length,raceRows:rows.length,cardCname,title,raceData,timeText
  }));
  assert.ok(cardCname&&cardCname.includes("20261227")&&cardCname.includes("1120261227"),"Race card CNAME did not match requested date and race: "+cardCname);
  assert.equal(title,"有馬記念");
  assert.ok(/芝|ダート/.test(raceData),"Race surface/distance data missing: "+raceData);
  const entryResponse=await fetch(meetingHost+"/JRADB/accessD.html?CNAME="+encodeURIComponent(cardCname),{
    headers:{"User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","Referer":"https://sp.jra.jp/"},
    signal:AbortSignal.timeout(20000)
  });
  const entryHtml=new TextDecoder("shift_jis").decode(await entryResponse.arrayBuffer());
  const parsed=parseJraRaceEntries(entryHtml,16);
  console.log("JRA_MOBILE_SELECTOR_ENTRIES "+JSON.stringify({status:entryResponse.status,cname:cardCname,
    complete:parsed.complete,expected:parsed.expectedCount,parsed:parsed.parsedCount,
    candidateRows:parsed.candidateRows,skipped:parsed.skipped,duplicates:parsed.duplicates,
    sample:parsed.entries.slice(0,3)}));
  assert.equal(entryResponse.status,200);
  assert.ok(entryHtml.includes("有馬記念")&&entryHtml.includes("2026年12月27日"));
  assert.ok(parsed.complete,"JRA smartphone card CNAME did not parse all 16 horses");
  assert.equal(parsed.entries.length,16);
  assert.ok(parsed.entries.every(entry=>entry.name&&entry.jockey));
  console.log("PASS JRA smartphone selector -> event -> race card -> all 16 entries");
})().catch(error=>{console.error(error);process.exitCode=1;});
