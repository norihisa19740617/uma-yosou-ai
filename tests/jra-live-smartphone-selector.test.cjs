const assert = require("node:assert/strict");

(async () => {
  const base="https://sp.jra.jp";
  const ua="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36";
  const headers={
    "User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/json,*/*;q=0.8",
    "Accept-Language":"ja,en-US;q=0.9,en;q=0.8","Origin":base,"Referer":base+"/",
    "Content-Type":"application/x-www-form-urlencoded"
  };
  const extractCnames=html=>[...new Set([
    ...[...html.matchAll(/doAction\(\s*['"]\/JRADB\/accessD\.html['"]\s*,\s*['"]([^'"]+)['"]/gi)].map(m=>m[1]),
    ...[...html.matchAll(/(?:CNAME|cname)=((?:sw|pw)01d[a-z0-9]+\/[a-z0-9]+)/gi)].map(m=>m[1])
  ])];
  const queue=["sw01dli00/80","sw01dli00/F3"];
  const seen=new Set();
  const diagnostics=[];
  let targetCname="";
  while(queue.length && seen.size<10 && !targetCname){
    const cname=queue.shift();
    if(seen.has(cname)) continue;
    seen.add(cname);
    try{
      const response=await fetch(base+"/JRADB/accessD.html",{
        method:"POST",headers,body:"cname="+encodeURIComponent(cname),
        signal:AbortSignal.timeout(15000)
      });
      const html=response.ok?new TextDecoder("shift_jis").decode(await response.arrayBuffer()):"";
      const found=extractCnames(html);
      const target=found.find(value=>/^sw01ddd/.test(value)&&value.includes("20261227")&&/1120261227/.test(value));
      diagnostics.push({input:cname,status:response.status,htmlLength:html.length,
        title:(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]?.replace(/<[^>]+>/g," ").trim()||"",
        foundCount:found.length,found:found.slice(0,24),target:target||"",
        textSamples:[...html.matchAll(/.{0,80}(?:中山|12月27日|有馬記念|11レース|CNAME|doAction).{0,120}/gi)]
          .slice(0,12).map(m=>m[0].replace(/\s+/g," ").slice(0,260))});
      if(target){targetCname=target;break;}
      for(const value of found){
        if(/^sw01d(?:li|rl|de|dd)/i.test(value)&&!seen.has(value)&&queue.length<10) queue.push(value);
      }
    }catch(error){
      diagnostics.push({input:cname,error:String(error?.message||error).slice(0,220)});
    }
  }
  console.log("JRA_MOBILE_SELECTOR_POST_CHAIN "+JSON.stringify({seen:[...seen],diagnostics,targetCname}));
  assert.ok(targetCname,"Official JRA smartphone POST selector chain did not expose the 2026-12-27 Nakayama 11R detailed-entry CNAME");
  const entryResponse=await fetch(base+"/JRADB/accessD.html?CNAME="+encodeURIComponent(targetCname),{
    headers:{"User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","Referer":base+"/"},
    signal:AbortSignal.timeout(20000)
  });
  const entryBytes=await entryResponse.arrayBuffer();
  const entryHtml=new TextDecoder("shift_jis").decode(entryBytes);
  const profileLinks=[...entryHtml.matchAll(/accessU\.html/gi)].length;
  console.log("JRA_MOBILE_SELECTOR_ENTRY "+JSON.stringify({status:entryResponse.status,bytes:entryBytes.byteLength,profileLinks,cname:targetCname}));
  assert.equal(entryResponse.status,200);
  assert.ok(entryHtml.includes("有馬記念")&&entryHtml.includes("2026年12月27日"));
  assert.equal(profileLinks,16);
  console.log("PASS JRA smartphone POST selector chain -> official 16-horse detailed entry page");
})().catch(error=>{console.error(error);process.exitCode=1;});
