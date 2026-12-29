const assert=require("node:assert/strict");
(async()=>{
 const url="https://www.keiba.go.jp/KeibaWeb/DataRoom/DataRoomTop";
 const r=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0","Accept-Language":"ja,en-US;q=0.9"}});
 const html=await r.text();
 console.log("NAR_SEARCH_PAGE_STATUS="+r.status+" length="+html.length+" url="+r.url);
 const forms=[...html.matchAll(/<form\\b([^>]*)>([\\s\\S]*?)<\\/form>/gi)].map(m=>({attrs:m[1],body:m[2]}));
 console.log("NAR_SEARCH_FORMS="+JSON.stringify(forms.map(f=>({attrs:f.attrs,fields:[...f.body.matchAll(/<(?:input|select)\\b([^>]*)>/gi)].map(x=>x[1]).slice(0,40)}))));
 console.log("NAR_SEARCH_SNIPPET="+html.slice(Math.max(0,html.indexOf("競走馬")-1500),html.indexOf("競走馬")+4500));
 assert.equal(r.status,200);
})().catch(e=>{console.error(e);process.exit(1);});