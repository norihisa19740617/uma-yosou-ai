const assert = require("node:assert/strict");

(async () => {
  const bases=["https://app.jra.jp","https://sp.jra.jp"];
  const ua="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36";
  const diagnostics=[];
  const extractCnames=html=>[...new Set([
    ...[...html.matchAll(/doAction\(\s*['"]\/JRADB\/accessD\.html['"]\s*,\s*['"]([^'"]+)['"]/gi)].map(m=>m[1]),
    ...[...html.matchAll(/(?:CNAME|cname)=((?:sw|pw)01d[a-z0-9]+\/[a-z0-9]+)/gi)].map(m=>m[1])
  ])];
  let targetCname="",targetHost="";
  for(const base of bases){
    let queue=["sw01dli00/F3","sw01dli00/80"];
    const seen=new Set();
    while(queue.length&&seen.size<4&&!targetCname){
      const cname=queue.shift();
      if(seen.has(cname))continue;
      seen.add(cname);
      try{
        const response=await fetch(base+"/JRADB/accessD.html",{
          method:"POST",
          headers:{
            "User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language":"ja,en-US;q=0.9,en;q=0.8","Origin":base,"Referer":"https://sp.jra.jp/",
            "Content-Type":"application/x-www-form-urlencoded"
          },
          body:"cname="+encodeURIComponent(cname),
          signal:AbortSignal.timeout(10000)
        });
        const html=response.ok?new TextDecoder("shift_jis").decode(await response.arrayBuffer()):"";
        const found=extractCnames(html);
        const target=found.find(value=>/^sw01dd[de]/.test(value)&&value.includes("20261227")&&/1120261227/.test(value));
        diagnostics.push({base,input:cname,status:response.status,htmlLength:html.length,
          foundCount:found.length,found:found.slice(0,20),target:target||"",
          text:[...html.matchAll(/.{0,80}(?:中山|有馬記念|12月27日|11レース|CNAME|doAction).{0,120}/gi)]
            .slice(0,8).map(m=>m[0].replace(/\s+/g," ").slice(0,240))});
        if(target){targetCname=target;targetHost=base;break;}
        for(const value of found){
          if(/^sw01d(?:li|rl|de)/i.test(value)&&!seen.has(value)&&queue.length<4)queue.push(value);
        }
      }catch(error){
        diagnostics.push({base,input:cname,error:String(error?.message||error).slice(0,180)});
      }
    }
    if(targetCname)break;
  }
  console.log("JRA_MOBILE_SELECTOR_POST_CHAIN "+JSON.stringify({diagnostics,targetCname,targetHost}));
  assert.ok(targetCname,"Official JRA smartphone selector POST chain did not expose the 2026-12-27 Nakayama 11R CNAME");
  const entryResponse=await fetch(targetHost+"/JRADB/accessD.html?CNAME="+encodeURIComponent(targetCname),{
    headers:{"User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","Referer":"https://sp.jra.jp/"},
    signal:AbortSignal.timeout(15000)
  });
  const entryBytes=await entryResponse.arrayBuffer();
  const entryHtml=new TextDecoder("shift_jis").decode(entryBytes);
  const profileLinks=[...entryHtml.matchAll(/accessU\.html/gi)].length;
  console.log("JRA_MOBILE_SELECTOR_ENTRY "+JSON.stringify({host:targetHost,status:entryResponse.status,bytes:entryBytes.byteLength,profileLinks,cname:targetCname}));
  assert.equal(entryResponse.status,200);
  assert.ok(entryHtml.includes("有馬記念")&&entryHtml.includes("2026年12月27日"));
  assert.equal(profileLinks,16);
  console.log("PASS JRA smartphone POST selector chain -> official 16-horse detailed entry page");
})().catch(error=>{console.error(error);process.exitCode=1;});
