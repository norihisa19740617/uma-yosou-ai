const JRA_BASE = "https://www.jra.go.jp";
const VENUES = {
  "中山": "/keiba/baba/",
  "阪神": "/keiba/baba/index2.html",
  "中京": "/keiba/baba/index3.html",
  "京都": "/keiba/baba/index4.html",
  "東京": "/keiba/baba/index5.html",
  "小倉": "/keiba/baba/index6.html",
  "福島": "/keiba/baba/index7.html",
  "新潟": "/keiba/baba/index8.html",
  "札幌": "/keiba/baba/index9.html",
  "函館": "/keiba/baba/index10.html"
};
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store"
};
function clean(html) {
  return html
    .replace(/<script[\\s\\S]*?<\\/script>/gi, " ")
    .replace(/<style[\\s\\S]*?<\\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/\\s+/g, " ");
}
function extractStatus(statusText, label) {
  const re = new RegExp(label + "[\\\\s\\\\S]{0,40}?(稍重|不良|重|良)");
  return statusText.match(re)?.[1] || null;
}
async function getTrack(venue) {
  const path = VENUES[venue];
  if (!path) throw new Error("未対応の競馬場です");
  const response = await fetch(JRA_BASE + path, {
    headers: { "User-Agent": "UMA-Yosou-AI/1.0 (JRA track info reader)" }
  });
  if (!response.ok) throw new Error("JRA公式ページの取得に失敗しました: " + response.status);
  const html = await response.text();
  const text = clean(html);
  const dateMatch = text.match(/(第\\d+回[^。]{0,30}?競馬第\\d+日（\\d{4}年\\d+月\\d+日）)/);
  const weather = text.match(/天候：?\\s*(晴|曇|雨|小雨|雪|みぞれ)/)?.[1] || null;

  // 馬場状態の見出しからクッション値の見出しまでに範囲を限定する
  const statusStart = text.indexOf("馬場状態（");
  const statusEnd = statusStart >= 0 ? text.indexOf("芝のクッション値", statusStart) : -1;
  const statusText = statusStart >= 0
    ? text.slice(statusStart, statusEnd >= 0 ? statusEnd : statusStart + 500)
    : "";
  const turf = extractStatus(statusText, "芝");
  const dirt = extractStatus(statusText, "ダート");

  const moisture = text.match(/芝\\s*([0-9]+(?:\\.[0-9]+)?)\\s*([0-9]+(?:\\.[0-9]+)?)\\s*ダート\\s*([0-9]+(?:\\.[0-9]+)?)\\s*([0-9]+(?:\\.[0-9]+)?)/);
  const cushion = text.match(/クッション値\\s*([0-9]+(?:\\.[0-9]+)?)/);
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
