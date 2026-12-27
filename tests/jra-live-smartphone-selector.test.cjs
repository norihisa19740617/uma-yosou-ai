const assert = require("node:assert/strict");

(async () => {
  const date = "2026-12-27";
  const compactDate = date.replace(/-/g, "");
  const wantedVenue = "06";
  const selectors = ["sw01dli00/F3", "pw01dli00/F3"];
  const results = [];
  const failures = [];
  // The previously probed sw01dli00/F3 endpoint may be the menu shell rather
  // than the live smartphone selector. Inspect the actual mobile home documents
  // and their referenced scripts before concluding that no mobile route exists.
  const mobileHomeDiagnostics = [];
  for (const base of ["https://sp.jra.jp"]) {
    try {
      const response = await fetch(base + "/", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "ja,en-US;q=0.9,en;q=0.8"
        },
        signal: AbortSignal.timeout(30000)
      });
      const html = response.ok ? new TextDecoder("shift_jis").decode(await response.arrayBuffer()) : "";
      const scripts = [...html.matchAll(/<script\b[^>]*src=["']([^"']+)["']/gi)]
        .map(match => new URL(match[1], base + "/").href)
        .filter(url => new URL(url).origin === base)
        .sort((a,b) => Number(/top|menu|race|kaisai|sp/i.test(b)) - Number(/top|menu|race|kaisai|sp/i.test(a)))
        .slice(0, 2);
      const scriptDiagnostics = [];
      for (const url of scripts) {
        try {
          const scriptResponse = await fetch(url, {headers:{"User-Agent":"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36"},signal:AbortSignal.timeout(10000)});
          const source = scriptResponse.ok ? await scriptResponse.text() : "";
          const snippets = [...source.matchAll(/.{0,100}(?:accessD\.html|accessS\.html|CNAME|cname|doAction|開催情報|出馬表|para_sp|race_data|kaisai|ajax|json).{0,220}/gi)]
            .slice(0, 80).map(match => match[0].replace(/\s+/g," ").slice(0,360));
          const paraContexts = [...source.matchAll(/para_sp/gi)].slice(0, 30)
            .map(match => source.slice(Math.max(0,match.index-500),Math.min(source.length,match.index+900)).replace(/\s+/g," ").slice(0,1500));
          const dataEndpoints = [...new Set([...source.matchAll(/(?:url|src|dataUrl|ajaxUrl)\s*:\s*['"]([^'"]+)['"]/gi)].map(match=>match[1]))].slice(0,40);
          const ajaxContexts = ["data:{CNAME:'pw01iwtS3/CD'}","data:{CNAME:'pw01ivdS3/C8'}"]
            .map(key => { const index = source.indexOf(key); return index >= 0
              ? source.slice(Math.max(0,index-1400),Math.min(source.length,index+1400)).replace(/\s+/g," ").slice(0,3000) : ""; })
            .filter(Boolean);
          const raceDataContexts = [...source.matchAll(/decided_link_para_sp|para_sp|race_no/gi)].slice(0,30)
            .map(match => source.slice(Math.max(0,match.index-300),Math.min(source.length,match.index+500)).replace(/\s+/g," ").slice(0,900));
          if (snippets.length) scriptDiagnostics.push({url,status:scriptResponse.status,sourceLength:source.length,snippets,paraContexts,dataEndpoints,ajaxContexts,raceDataContexts});
        } catch (error) {
          scriptDiagnostics.push({url,error:String(error?.message||error).slice(0,120)});
        }
      }
      const anchors = [...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
        .map(match => ({href:match[1].slice(0,240),text:match[2].replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim().slice(0,100)}))
        .filter(item => /開催|出馬表|レース結果|中山|阪神|東京/.test(item.text) || /CNAME|accessD|accessS/i.test(item.href)).slice(0,40);
      const inline = [...html.matchAll(/.{0,100}(?:accessD\.html|accessS\.html|CNAME|cname|doAction|開催情報|出馬表).{0,180}/gi)]
        .slice(0, 12).map(match => match[0].replace(/\s+/g," ").slice(0,280));
      mobileHomeDiagnostics.push({base,status:response.status,htmlLength:html.length,scripts,anchors,inline,scriptDiagnostics});
    } catch (error) {
      mobileHomeDiagnostics.push({base,error:String(error?.message||error).slice(0,180)});
    }
  }
  // Reproduce the official smartphone homepage's actual AJAX request:
  // top_2025_sp.js -> POST /JRADB/accessJ.html with CNAME=pw01iwtS3/CD.
  // The JSON payload contains race-specific para_sp values; never derive them.
  let mobileKaisaiJsonDiagnostic = null;
  try {
    const base = "https://sp.jra.jp";
    const response = await fetch(base + "/JRADB/accessJ.html", {
      method: "POST",
      headers: {
        "User-Agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
        "Accept": "application/json, text/javascript, */*; q=0.01",
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
        "Origin": base,
        "Referer": base + "/",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "X-Requested-With": "XMLHttpRequest"
      },
      body: "CNAME=" + encodeURIComponent("pw01iwtS3/CD"),
      signal: AbortSignal.timeout(30000)
    });
    const bytes = await response.arrayBuffer();
    const body = new TextDecoder("shift_jis").decode(bytes).replace(/^\uFEFF/, "").trim();
    let payload = null;
    let parseError = "";
    try { payload = JSON.parse(body); } catch (error) { parseError = String(error?.message || error).slice(0,240); }
    const info = Array.isArray(payload?.kaisai_info) ? payload.kaisai_info : [];
    const targetMeeting = info.find(item => item?.jyoname === "中山" && String(item?.day || "").includes("12月27日"));
    const targetRace = Array.isArray(targetMeeting?.race)
      ? targetMeeting.race.find(item => String(item?.race_no || "").replace(/^0+/,"") === "11")
      : null;
    let targetEntry = null;
    if (typeof targetRace?.para_sp === "string" && targetRace.para_sp) {
      try {
        const entryResponse = await fetch(base + "/JRADB/accessD.html?CNAME=" + encodeURIComponent(targetRace.para_sp), {
          headers: {
            "User-Agent":"Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
            "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Referer":base + "/"
          },
          signal:AbortSignal.timeout(20000)
        });
        const entryHtml = entryResponse.ok ? new TextDecoder("shift_jis").decode(await entryResponse.arrayBuffer()) : "";
        targetEntry = {
          status:entryResponse.status, url:entryResponse.url, cname:targetRace.para_sp,
          htmlLength:entryHtml.length, raceName:targetRace.race_name || "",
          horseProfileLinks:[...entryHtml.matchAll(/accessU\.html/gi)].length,
          hasExpectedRaceName:entryHtml.includes(targetRace.race_name || "有馬記念")
        };
      } catch (error) {
        targetEntry = {cname:targetRace.para_sp,error:String(error?.message || error).slice(0,240)};
      }
    }
    const samples = info.slice(0,12).map(item => ({
      keys:Object.keys(item || {}),
      dateFields:Object.fromEntries(Object.entries(item || {}).filter(([key,value]) =>
        /date|day|kaisai|yyyymmdd|nen|gatsu|hi/i.test(key) && (typeof value === "string" || typeof value === "number"))),
      kai:item?.kai, jyo:item?.jyo, jyoname:item?.jyoname, day:item?.day,
      races:Array.isArray(item?.race) ? item.race.slice(0,3).map(race => ({
        race_no:race?.race_no, race_name:race?.race_name, para_sp:race?.para_sp
      })) : []
    }));
    mobileKaisaiJsonDiagnostic = {
      status:response.status, finalUrl:response.url, bytes:bytes.byteLength,
      contentType:response.headers.get("content-type") || "",
      parseError, topKeys:payload && Object.keys(payload),
      kaisaiInfoCount:info.length, targetMeeting:targetMeeting ? {jyoname:targetMeeting.jyoname,day:targetMeeting.day,kai:targetMeeting.kai} : null, targetRace:targetRace ? {race_no:targetRace.race_no,race_name:targetRace.race_name,para_sp:targetRace.para_sp} : null, targetEntry, samples
    };
  } catch (error) {
    mobileKaisaiJsonDiagnostic = {error:String(error?.message || error).slice(0,300)};
  }
  console.log("JRA_MOBILE_KAISAI_JSON " + JSON.stringify(mobileKaisaiJsonDiagnostic));
  const mobileJsonEntryVerified = Boolean(
    mobileKaisaiJsonDiagnostic?.targetRace?.para_sp &&
    mobileKaisaiJsonDiagnostic?.targetEntry?.status === 200 &&
    mobileKaisaiJsonDiagnostic?.targetEntry?.htmlLength > 5000 &&
    mobileKaisaiJsonDiagnostic?.targetEntry?.hasExpectedRaceName
  );
  const extractCnames = html => [
    ...[...html.matchAll(/doAction\(\s*['"]\/JRADB\/accessD\.html['"]\s*,\s*['"]([^'"]+)['"]/gi)].map(m => m[1]),
    ...[...html.matchAll(/(?:CNAME|cname)=((?:sw|pw)01d(?:dd|rl|li)[^&"'<>\s]+)/gi)].map(m => m[1])
  ];
  const isWantedRace = cname => {
    const event = cname.match(/^(?:sw|pw)01ddd\d{2}(\d{2})\d{4}\d{2}\d{2}\d{2}(\d{8})\//) ||
      cname.match(/^(?:sw|pw)01drl(\d{4})\d{8}(\d{8})\//);
    if (!event) return false;
    const venue = cname.includes("01drl") ? event[1].slice(-2) : event[1];
    return venue === wantedVenue && event[2] === compactDate;
  };
  if (!mobileJsonEntryVerified) {
  for (const selector of selectors) {
    const bases = selector.startsWith("sw")
      ? ["https://app.jra.jp", "https://sp.jra.jp", "https://jra.jp", "https://www.jra.go.jp"]
      : ["https://jra.jp", "https://www.jra.go.jp"];
    for (const base of bases) {
      try {
        const response = await fetch(base + "/JRADB/accessD.html", {
          method: "POST",
          headers: {
            "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
            "Origin": base,
            "Referer": base + "/",
            "Content-Type": "application/x-www-form-urlencoded"
          },
          body: "cname=" + encodeURIComponent(selector),
          signal: AbortSignal.timeout(30000)
        });
        if (!response.ok) {
          failures.push({selector,host:base,status:response.status});
          continue;
        }
        const html = new TextDecoder("shift_jis").decode(await response.arrayBuffer());
        const cnames = extractCnames(html);
        const linkSamples = [...html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
          .map(match => ({href:match[1].slice(0,220),text:match[2].replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim().slice(0,90)}))
          .filter(item => /中山|開催|レース|出馬表/.test(item.text) || /CNAME|doAction/i.test(item.href)).slice(0,30);
        const relevantText = [...html.matchAll(/.{0,100}(?:中山|開催・レース選択|12月27日|11レース).{0,160}/g)]
          .slice(0,12).map(match => match[0].replace(/\s+/g," ").slice(0,260));
        const followups = [];
        for (const candidate of [...new Set(cnames)].filter(value => /^(?:sw|pw)01dli/.test(value))) {
          const followUrl = base + "/JRADB/accessD.html?CNAME=" + encodeURIComponent(candidate);
          try {
            const followResponse = await fetch(followUrl, {
              headers: {
                "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
                "Referer": base + "/"
              },
              signal: AbortSignal.timeout(30000)
            });
            const followHtml = followResponse.ok
              ? new TextDecoder("shift_jis").decode(await followResponse.arrayBuffer()) : "";
            const followCnames = extractCnames(followHtml);
            followups.push({cname:candidate,status:followResponse.status,htmlLength:followHtml.length,
              matchedCname:followCnames.find(isWantedRace)||"",sample:followCnames.slice(0,8)});
          } catch (error) {
            followups.push({cname:candidate,error:String(error?.message||error).slice(0,160)});
          }
        }
        const matched = cnames.find(isWantedRace) || followups.find(item => item.matchedCname)?.matchedCname || "";
        const row = {selector,host:base,htmlLength:html.length,cnameCount:cnames.length,
          matchedCname:matched||"",mobileCname:matched?.startsWith("sw")||false,
          sample:cnames.slice(0,8),linkSamples,relevantText,followups};
        results.push(row);
        if (matched) break;
      } catch (error) {
        failures.push({selector,host:base,error:String(error?.message||error).slice(0,180)});
      }
    }
  }
  }
  const found = results.find(item => item.matchedCname);
  assert.ok(found || mobileJsonEntryVerified, "JRA official smartphone JSON did not expose a verified 2026-12-27 Nakayama entry and desktop selector fallback also failed: " + JSON.stringify({mobileKaisaiJsonDiagnostic,results,failures}));
  const mobile = results.find(item => item.matchedCname && item.mobileCname &&
    ["https://app.jra.jp","https://sp.jra.jp"].includes(item.host));
  console.log("JRA_CURRENT_SELECTOR_DIAGNOSTICS " + JSON.stringify({mobileHomeDiagnostics,mobileKaisaiJsonDiagnostic,results,failures,mobileSelectorMatched:!!mobile,mobileJsonEntryVerified,selected:found}));
  if (!mobile && !mobileJsonEntryVerified) {
    console.warn("UNVERIFIED: the current selector did not expose a smartphone CNAME on app.jra.jp/sp.jra.jp; desktop official fallback was used.");
  } else if (mobileJsonEntryVerified) {
    console.log("PASS JRA smartphone current meeting JSON para_sp: " + mobileKaisaiJsonDiagnostic.targetEntry.cname);
  } else {
    console.log("PASS JRA smartphone current selector: " + mobile.host + " " + mobile.matchedCname);
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
