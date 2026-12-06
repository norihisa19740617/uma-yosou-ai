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
async function getPublishedVenuePaths() {
  const response = await fetch(JRA_BASE + "/keiba/baba/", {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; UMA-Yosou-AI/1.0)" }
  });
  if (!response.ok) throw new Error("JRA公式の馬場情報一覧を取得できません: " + response.status);
  const bytes = await response.arrayBuffer();
  const html = new TextDecoder("shift_jis").decode(bytes);
  const paths = {};
  const anchors = html.matchAll(/<a\\b[^>]*href=["']([^"']+)["'][^>]*>([\\s\\S]*?)<\\/a>/gi);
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
    if (url.pathname === "/tracks") {
      const results = [];
      let publishedPaths = {};
      try { publishedPaths = await getPublishedVenuePaths(); } catch (error) {
        return Response.json({ ok: false, error: error.message }, { status: 502, headers: cors });
      }
      for (const venue of Object.keys(VENUES)) {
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