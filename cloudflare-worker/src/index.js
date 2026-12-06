const JRA_BASE = "https://jra.jp";
const VENUES = ["中山", "阪神", "中京", "京都", "東京", "小倉", "福島", "新潟", "札幌", "函館"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store"
};
function clean(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/\s+/g, " ");
}

const NETKEIBA_BASE = "https://race.netkeiba.com";
const VENUE_CODES = { "札幌":"01", "函館":"02", "福島":"03", "新潟":"04", "東京":"05", "中山":"06", "中京":"07", "京都":"08", "阪神":"09", "小倉":"10" };
function htmlText(value) {
  return String(value || "").replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&gt;/g, ">").replace(/&lt;/g, "<")
    .replace(/\s+/g, " ").trim();
}
function classText(block, className) {
  const re = new RegExp('<[^>]*class="[^"]*\\b' + className + '\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/', "i");
  const match = block.match(re);
  return match ? htmlText(match[1]) : "";
}
function classifyRace(title, block) {
  const gradeIcon = block.match(/Icon_GradeType[^"']*?([123])(?:\s|["'])/i);
  const gradeText = title.match(/(?:J\s*[・.]?\s*)?G\s*([123１-３]|Ⅰ|Ⅱ|Ⅲ)/i);
  const gradeValue = gradeIcon ? gradeIcon[1] : gradeText ? ({ "Ⅰ":"1","Ⅱ":"2","Ⅲ":"3","１":"1","２":"2","３":"3" }[gradeText[1]] || gradeText[1]) : "";
  if (gradeValue) return { type:"重賞", raceClass:({ "1":"G1","2":"G2","3":"G3" })[gradeValue] || "" };
  const flat = title.match(/新馬|未勝利|[１1]勝クラス|[２2]勝クラス|[３3]勝クラス|オープン/);
  if (flat) {
    const t = flat[0].replace(/[１２３]/g, c => String("１２３".indexOf(c)+1));
    const value = t === "新馬" ? "新馬" : t === "未勝利" ? "未勝利" : t.includes("1勝") ? "1勝クラス" : t.includes("2勝") ? "2勝クラス" : t.includes("3勝") ? "3勝クラス" : "オープン";
    return { type:"平場", raceClass:value };
  }
  return { type:"", raceClass:"" };
}
async function getRaceInfo(date, venue, raceNo) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !VENUE_CODES[venue] || !/^(?:[1-9]|1[0-2])R$/.test(raceNo)) {
    throw new Error("開催日・競馬場・レース番号を確認してください。");
  }
  const compactDate = date.replace(/-/g, "");
  const url = NETKEIBA_BASE + "/top/race_list_sub.html?kaisai_date=" + compactDate;
  const response = await fetch(url, { headers: { "User-Agent":"Mozilla/5.0 (compatible; UMA-Yosou-AI/1.0)", "Referer": NETKEIBA_BASE + "/top/race_list.html" } });
  if (!response.ok) throw new Error("netkeibaのレース一覧を取得できません: " + response.status);
  const contentType = response.headers.get("content-type") || "";
  const charset = contentType.match(/charset=([^;]+)/i)?.[1]?.trim() || "utf-8";
  const html = new TextDecoder(charset).decode(await response.arrayBuffer());
  const items = html.match(/<li\b[^>]*class=["'][^"']*RaceList_DataItem[^"']*["'][^>]*>[\s\S]*?<\/li>/gi) || [];
  const wantedCode = VENUE_CODES[venue];
  for (const block of items) {
    const link = block.match(/href=["'][^"']*race_id=(\d{12})/i);
    if (!link) continue;
    const raceId = link[1];
    if (raceId.slice(4,6) !== wantedCode) continue;
    const num = classText(block, "Race_Num").match(/(\d{1,2})\s*R/i)?.[1] || "";
    if (num !== raceNo.replace("R","")) continue;
    const title = classText(block, "ItemTitle");
    const distanceText = classText(block, "RaceList_ItemLong");
    const startTime = classText(block, "RaceList_Itemtime");
    const horsesText = classText(block, "RaceList_Itemnumber");
    const distanceMatch = distanceText.match(/(芝|ダ|ダート|障害)\s*(\d{3,4})\s*m?/);
    if (!title || !distanceMatch) throw new Error("該当レースは見つかりましたが、詳細項目を読み取れませんでした。");
    const classification = classifyRace(title, block);
    return {
      date, venue, raceNo, raceId, raceName:title,
      surface: distanceMatch[1] === "芝" ? "芝" : distanceMatch[1] === "障害" ? "障害" : "ダート",
      distance: distanceMatch[2] + "m", startTime,
      fieldSize: (horsesText.match(/\d+/) || [])[0] || "",
      type: classification.type, raceClass: classification.raceClass,
      source: url, fetchedAt:new Date().toISOString()
    };
  }
  throw new Error("指定日の" + venue + " " + raceNo + "は、netkeibaの公開レース一覧で確認できませんでした。開催日・競馬場を確認してください。");
}

async function getPublishedVenuePaths() {");
  const re = new RegExp("<([a-z0-9]+)\\\\b[^>]*class=[\\\"'][^\\\"']*(?:^|\\\\s)" + escaped + "(?:\\\\s|$)[^\\\"']*[\\\"'][^>]*>([\\\\s\\\\S]*?)<\\\\/\\\\1>", "i");
  const match = block.match(re);
  return match ? htmlText(match[2]) : "";
}
function classifyRace(title, block) {
  const gradeIcon = block.match(/Icon_GradeType(?:\\s|\\\")*([123])/i);
  const gradeText = title.match(/(?:J\\s*[・.]?\\s*)?G\\s*([123１-３]|Ⅰ|Ⅱ|Ⅲ)/i);
  const gradeValue = gradeIcon ? gradeIcon[1] : gradeText ? ({ "Ⅰ":"1","Ⅱ":"2","Ⅲ":"3","１":"1","２":"2","３":"3" }[gradeText[1]] || gradeText[1]) : "";
  if (gradeValue) return { type:"重賞", raceClass:({ "1":"G1","2":"G2","3":"G3" })[gradeValue] || "" };
  const flat = title.match(/新馬|未勝利|[１1]勝クラス|[２2]勝クラス|[３3]勝クラス|オープン/);
  if (flat) {
    const t = flat[0].replace(/[１２３]/g, c => String("１２３".indexOf(c)+1));
    const value = t === "新馬" ? "新馬" : t === "未勝利" ? "未勝利" : t.includes("1勝") ? "1勝クラス" : t.includes("2勝") ? "2勝クラス" : t.includes("3勝") ? "3勝クラス" : "オープン";
    return { type:"平場", raceClass:value };
  }
  return { type:"", raceClass:"" };
}
async function getRaceInfo(date, venue, raceNo) {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || !VENUE_CODES[venue] || !/^(?:[1-9]|1[0-2])R$/.test(raceNo)) {
    throw new Error("開催日・競馬場・レース番号を確認してください。");
  }
  const compactDate = date.replace(/-/g, "");
  const url = NETKEIBA_BASE + "/top/race_list_sub.html?kaisai_date=" + compactDate;
  const response = await fetch(url, { headers: { "User-Agent":"Mozilla/5.0 (compatible; UMA-Yosou-AI/1.0)", "Referer": NETKEIBA_BASE + "/top/race_list.html" } });
  if (!response.ok) throw new Error("netkeibaのレース一覧を取得できません: " + response.status);
  const html = await response.text();
  const items = html.match(/<li\\b[^>]*class=["'][^"']*RaceList_DataItem[^"']*["'][^>]*>[\\s\\S]*?<\\/li>/gi) || [];
  const wantedCode = VENUE_CODES[venue];
  for (const block of items) {
    const link = block.match(/href=["'][^"']*race_id=(\\d{12})/i);
    if (!link) continue;
    const raceId = link[1];
    if (raceId.slice(4,6) !== wantedCode) continue;
    const num = classText(block, "Race_Num").match(/(\\d{1,2})\\s*R/i)?.[1] || "";
    if (num !== raceNo.replace("R","")) continue;
    const title = classText(block, "ItemTitle");
    const distanceText = classText(block, "RaceList_ItemLong");
    const startTime = classText(block, "RaceList_Itemtime");
    const horsesText = classText(block, "RaceList_Itemnumber");
    const distanceMatch = distanceText.match(/(芝|ダ|ダート|障害)\\s*(\\d{3,4})\\s*m?/);
    if (!title || !distanceMatch) throw new Error("該当レースは見つかりましたが、詳細項目を読み取れませんでした。");
    const classification = classifyRace(title, block);
    return {
      date, venue, raceNo, raceId, raceName:title,
      surface: distanceMatch[1] === "芝" ? "芝" : distanceMatch[1] === "障害" ? "障害" : "ダート",
      distance: distanceMatch[2] + "m", startTime,
      fieldSize: (horsesText.match(/\\d+/) || [])[0] || "",
      type: classification.type, raceClass: classification.raceClass,
      source: url, fetchedAt:new Date().toISOString()
    };
  }
  throw new Error("指定日の" + venue + " " + raceNo + "は、netkeibaの公開レース一覧で確認できませんでした。開催日・競馬場を確認してください。");
}

async function getPublishedVenuePaths() {
  const response = await fetch(JRA_BASE + "/keiba/baba/", {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; UMA-Yosou-AI/1.0)" }
  });
  if (!response.ok) throw new Error("JRA公式の馬場情報一覧を取得できません: " + response.status);
  const bytes = await response.arrayBuffer();
  const html = new TextDecoder("shift_jis").decode(bytes);
  const paths = {};
  const anchors = html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi);
  for (const match of anchors) {
    const href = match[1].replace(/&amp;/g, "&");
    const label = clean(match[2]);
    for (const venue of VENUES) {
      if (label.includes(venue + "競馬場")) {
        const target = new URL(href, JRA_BASE + "/keiba/baba/");
        if (target.origin === JRA_BASE && target.pathname.startsWith("/keiba/baba/")) {
          paths[venue] = target.pathname + target.search;
        }
      }
    }
  }
  return paths;
}
async function getTrack(venue, publishedPaths) {
  if (!VENUES.includes(venue)) throw new Error("未対応の競馬場です");
  const paths = publishedPaths || await getPublishedVenuePaths();
  const path = paths[venue];
  if (!path) throw new Error("JRA公式サイトで今週の" + venue + "競馬場の馬場情報は公開されていません。自動登録は行いません。");
  const response = await fetch(JRA_BASE + path, {
    headers: { "User-Agent": "UMA-Yosou-AI/1.0 (JRA track info reader)" }
  });
  if (!response.ok) throw new Error("JRA公式ページの取得に失敗しました: " + response.status);
  const bytes = await response.arrayBuffer();
  const html = new TextDecoder("shift_jis").decode(bytes);
  const text = clean(html);
  const dateMatch = text.match(/(第\d+回[^。]{0,30}?競馬第\d+日（\d{4}年\d+月\d+日）)/);
  const weather = text.match(/天候：?\s*(晴|曇|雨|小雨|雪|みぞれ)/)?.[1] || null;

  // 馬場状態の見出しからクッション値の見出しまでに範囲を限定
  const statusHeading = text.match(/馬場状態\s*（/);
  const statusStart = statusHeading ? statusHeading.index : -1;
  const statusEnd = statusStart >= 0 ? text.indexOf("芝のクッション値", statusStart) : -1;
  const statusText = statusStart >= 0
    ? text.slice(statusStart, statusEnd >= 0 ? statusEnd : statusStart + 500)
    : "";
  const turf = statusText.match(/芝[\s\S]{0,40}?(稍重|不良|重|良)/)?.[1] || null;
  const dirt = statusText.match(/ダート[\s\S]{0,40}?(稍重|不良|重|良)/)?.[1] || null;

  const moisture = text.match(/芝\s*([0-9]+(?:\.[0-9]+)?)\s*([0-9]+(?:\.[0-9]+)?)\s*ダート\s*([0-9]+(?:\.[0-9]+)?)\s*([0-9]+(?:\.[0-9]+)?)/);
  const cushion = text.match(/クッション値\s*([0-9]+(?:\.[0-9]+)?)/);
  if (!turf && !dirt) throw new Error("JRAページから馬場状態を特定できませんでした。自動登録は行いません。");
  return {
    venue, turf, dirt, weather,
    moisture: moisture ? {
      turfGoal: Number(moisture[1]), turf4c: Number(moisture[2]),
      dirtGoal: Number(moisture[3]), dirt4c: Number(moisture[4])
    } : null,
    cushionValue: cushion ? Number(cushion[1]) : null,
    meeting: dateMatch?.[1] || null,
    fetchedAt: new Date().toISOString(),
    source: JRA_BASE + path
  };
}
export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    const url = new URL(request.url);
    if (url.pathname === "/health") return Response.json({ ok: true, service: "UMA JRA Track API" }, { headers: cors });
    if (url.pathname === "/race") {
      const date = url.searchParams.get("date") || "";
      const venue = url.searchParams.get("venue") || "";
      const raceNo = url.searchParams.get("no") || "";
      try {
        const data = await getRaceInfo(date, venue, raceNo);
        return Response.json({ ok:true, data }, { headers:cors });
      } catch (error) {
        return Response.json({ ok:false, error:error.message }, { status:502, headers:cors });
      }
    }
    if (url.pathname === "/tracks") {
      const results = [];
      let publishedPaths = {};
      try { publishedPaths = await getPublishedVenuePaths(); } catch (error) {
        return Response.json({ ok: false, error: error.message }, { status: 502, headers: cors });
      }
      for (const venue of VENUES) {
        try {
          results.push({ ok: true, data: await getTrack(venue, publishedPaths) });
        } catch (error) {
          results.push({ ok: false, venue, error: error.message });
        }
      }
      const successCount = results.filter(item => item.ok).length;
      return Response.json({
        ok: successCount > 0,
        successCount,
        failureCount: results.length - successCount,
        results
      }, { headers: cors });
    }
    if (url.pathname === "/debug") {
      const venue = url.searchParams.get("venue") || "中京";
      if (!VENUES.includes(venue)) return Response.json({ ok: false, error: "未対応の競馬場です" }, { status: 400, headers: cors });
      try {
        const paths = await getPublishedVenuePaths();
        const path = paths[venue];
        if (!path) return Response.json({ ok: false, error: "JRA公式サイトで今週の" + venue + "競馬場の馬場情報は公開されていません。" }, { status: 404, headers: cors });
        const response = await fetch(JRA_BASE + path, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; UMA-Yosou-AI/1.0)" }
        });
        const bytes = await response.arrayBuffer();
        const html = new TextDecoder("shift_jis").decode(bytes);
        const text = clean(html);
        const start = text.indexOf("馬場状態");
        return Response.json({
          ok: true,
          httpStatus: response.status,
          responseUrl: response.url,
          contentType: response.headers.get("content-type"),
          htmlLength: html.length,
          hasStatusHeading: start >= 0,
          statusSnippet: start >= 0 ? text.slice(start, start + 500) : text.slice(0, 500)
        }, { headers: cors });
      } catch (error) {
        return Response.json({ ok: false, error: error.message }, { status: 502, headers: cors });
      }
    }
    if (url.pathname !== "/track") return Response.json({ error: "Not found" }, { status: 404, headers: cors });
    const venue = url.searchParams.get("venue") || "";
    try {
      const data = await getTrack(venue);
      return Response.json({ ok: true, data }, { headers: cors });
    } catch (error) {
      return Response.json({ ok: false, error: error.message }, { status: 502, headers: cors });
    }
  }
};