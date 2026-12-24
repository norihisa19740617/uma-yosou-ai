const JRA_ORIGIN = "https://www.jra.go.jp";
const VENUES = ["札幌", "函館", "福島", "新潟", "東京", "中山", "中京", "京都", "阪神", "小倉"];

function plainText(value) {
  return String(value || "")
    .replace(/<script[\\s\\S]*?<\\/script>/gi, " ")
    .replace(/<style[\\s\\S]*?<\\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;|&#0*160;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/\\s+/g, " ")
    .trim();
}

export function findJraResultsPdf(html, date, venue) {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(String(date || "")) || !VENUES.includes(venue)) {
    throw new Error("開催日または競馬場が正しくありません。");
  }
  const [year, month, day] = date.split("-").map(Number);
  const anchors = [...String(html || "").matchAll(/<a\\b([^>]*)>([\\s\\S]*?)<\\/a>/gi)];
  const matches = [];
  for (const anchor of anchors) {
    const hrefMatch = anchor[1].match(/\\bhref\\s*=\\s*(["'])(.*?)\\1/i);
    if (!hrefMatch) continue;
    const href = hrefMatch[2].replace(/&amp;/gi, "&").trim();
    if (!/\\.pdf(?:$|[?#])/i.test(href)) continue;
    let url;
    try { url = new URL(href, JRA_ORIGIN + "/datafile/seiseki/report/"); } catch { continue; }
    if (url.origin !== JRA_ORIGIN ||
        !new RegExp("^/datafile/seiseki/report/" + year + "/" + year + "-[a-z0-9-]+\\.pdf$", "i").test(url.pathname)) continue;

    const preceding = String(html || "").slice(Math.max(0, anchor.index - 5000), anchor.index);
    const dateMatches = [...preceding.matchAll(/(\\d{1,2})\\s*月\\s*(\\d{1,2})\\s*日/g)];
    const nearestDate = dateMatches.at(-1);
    if (!nearestDate || Number(nearestDate[1]) !== month || Number(nearestDate[2]) !== day) continue;
    const label = plainText(anchor[2]);
    if (!label.includes(venue)) continue;
    matches.push(url.toString());
  }
  const unique = [...new Set(matches)];
  if (unique.length !== 1) {
    throw new Error(unique.length
      ? "JRA公式成績表PDFの候補が複数あり、対象を一意に確定できません。"
      : date + "の" + venue + "成績表PDFをJRA公式一覧で確認できませんでした。");
  }
  return unique[0];
}
