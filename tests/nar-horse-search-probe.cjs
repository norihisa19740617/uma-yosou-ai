const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
(async()=>{
 const base="https://www.keiba.go.jp";
 const url=base+"/KeibaWeb/DataRoom/DataRoomTop";
 const r=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0","Accept-Language":"ja,en-US;q=0.9"}});
 const html=await r.text();
 console.log("NAR_SEARCH_PAGE_STATUS="+r.status+" length="+html.length+" url="+r.url);
 assert.equal(r.status,200);
 const dom=new JSDOM(html);
 const form=dom.window.document.forms.namedItem("raceHorseDBForm");
 assert.ok(form,"raceHorseDBForm missing");
 console.log("NAR_SEARCH_SELECTS="+JSON.stringify([...form.querySelectorAll("select")].map(s=>({name:s.name,value:s.value,options:[...s.options].map(o=>({value:o.value,text:o.textContent.trim(),selected:o.selected}))}))));
 const name=form.elements.namedItem("k_horseName");
 assert.ok(name,"k_horseName missing");
 name.value="ベストグリーン";
 const params=new URLSearchParams();
 for(const el of [...form.elements]){
  if(!el.name||el.disabled||el.tagName==="BUTTON"||el.type==="submit")continue;
  if((el.type==="radio"||el.type==="checkbox")&&!el.checked)continue;
  params.append(el.name,el.value);
 }
 const searchUrl=new URL(form.getAttribute("action"),url);
 searchUrl.search=params.toString();
 console.log("NAR_SEARCH_REQUEST="+searchUrl.toString());
 const sr=await fetch(searchUrl,{headers:{"User-Agent":"Mozilla/5.0","Referer":url,"Accept-Language":"ja,en-US;q=0.9"}});
 const sh=await sr.text();
 console.log("NAR_SEARCH_RESULT_STATUS="+sr.status+" length="+sh.length+" url="+sr.url);
 const resultDom=new JSDOM(sh);
 const rows=[...resultDom.window.document.querySelectorAll("tr")].map(tr=>tr.textContent.replace(/\\s+/g," ").trim()).filter(t=>t.includes("ベストグリーン"));
 const links=[...resultDom.window.document.querySelectorAll("a[href]")].filter(a=>a.textContent.includes("ベストグリーン")).map(a=>({text:a.textContent.trim(),href:a.href}));
 console.log("NAR_SEARCH_MATCH_ROWS="+JSON.stringify(rows.slice(0,10)));
 console.log("NAR_SEARCH_MATCH_LINKS="+JSON.stringify(links.slice(0,10)));
 assert.ok(rows.length>0||links.length>0,"Official NAR search returned no Best Green match");
 assert.ok(links.some(x=>/HorseMarkInfo|lineageLoginCode/i.test(x.href)),"Horse history link not found");
})().catch(e=>{console.error(e);process.exit(1);});
