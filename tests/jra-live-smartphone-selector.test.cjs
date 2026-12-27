const assert=require("node:assert/strict");

(async()=>{
  const {parseJraRaceEntries}=await import("../cloudflare-worker/src/index.js");
  const base="https://app.jra.jp";
  const ua="Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36";
  const selector=await fetch(base+"/JRADB/accessD.html",{
    method:"POST",
    headers:{
      "User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language":"ja,en-US;q=0.9,en;q=0.8","Origin":base,"Referer":"https://sp.jra.jp/",
      "Content-Type":"application/x-www-form-urlencoded"
    },
    body:"cname="+encodeURIComponent("sw01dli00/80"),
    signal:AbortSignal.timeout(15000)
  });
  const selectorHtml=new TextDecoder("shift_jis").decode(await selector.arrayBuffer());
  assert.equal(selector.status,200);
  const anchors=[...selectorHtml.matchAll(/<a\b[^>]*href=["']([^"']*CNAME=((?:sw|pw)01dde[^&"']+))["'][^>]*>([\s\S]*?)<\/a>/gi)];
  const target=anchors.find(match=>{
    const cname=match[2];
    return cname.includes("20261227")&&/1120261227/.test(cname);
  });
  assert.ok(target,"JRA mobile selector did not contain Nakayama 11R race-card link: "+
    JSON.stringify(anchors.map(m=>({cname:m[2],text:m[3].replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim()}))));
  const cardCname=target[2];
  const linkText=target[3].replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/\s+/g," ").trim();
  const anchorIndex=target.index;
  const selectorContext=selectorHtml.slice(Math.max(0,anchorIndex-900),Math.min(selectorHtml.length,anchorIndex+1800));
  const entry=await fetch(base+"/JRADB/accessD.html?CNAME="+encodeURIComponent(cardCname),{
    headers:{"User-Agent":ua,"Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","Referer":"https://sp.jra.jp/"},
    signal:AbortSignal.timeout(20000)
  });
  const entryHtml=new TextDecoder("shift_jis").decode(await entry.arrayBuffer());
  const parsed=parseJraRaceEntries(entryHtml,16);
  const metadataSnippets=[...entryHtml.matchAll(/.{0,120}(?:有馬記念|2026年12月27日|芝|ダート|発走|m\s|頭).{0,180}/gi)]
    .slice(0,35).map(m=>m[0].replace(/\s+/g," ").slice(0,320));
  const classSamples=[...new Set([...entryHtml.matchAll(/class=["']([^"']*(?:race|dist|time|data)[^"']*)["']/gi)].map(m=>m[1]))].slice(0,50);
  console.log("JRA_MOBILE_SELECTOR_DIRECT_CARD "+JSON.stringify({
    selectorStatus:selector.status,selectorBytes:selectorHtml.length,
    targetCname:cardCname,linkText,selectorContext,
    entryStatus:entry.status,entryBytes:entryHtml.length,
    parsed:{complete:parsed.complete,expected:parsed.expectedCount,parsed:parsed.parsedCount,
      candidateRows:parsed.candidateRows,skipped:parsed.skipped,duplicates:parsed.duplicates,
      sample:parsed.entries.slice(0,3)},
    title:(entryHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]?.replace(/<[^>]+>/g," ").trim()||"",
    classSamples,metadataSnippets
  }));
  assert.equal(entry.status,200);
  assert.ok(entryHtml.includes("有馬記念")&&entryHtml.includes("2026年12月27日"));
  assert.ok(parsed.complete,"JRA smartphone card page did not parse 16 runners");
  assert.equal(parsed.entries.length,16);
  assert.ok(parsed.entries.every(item=>item.name&&item.jockey));
  console.log("PASS JRA mobile selector directly exposes Nakayama 11R card CNAME and all 16 horses");
})().catch(error=>{console.error(error);process.exitCode=1;});
