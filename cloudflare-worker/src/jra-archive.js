const JRA_ORIGIN = "https://www.jra.go.jp";
const VENUES = ["札幌", "函館", "福島", "新潟", "東京", "中山", "中京", "京都", "阪神", "小倉"];

function decodeHtml(value) {
  return String(value || "")
    .replace(/&amp;/gi, "&")
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&nbsp;|&#0*160;/gi, " ");
}

function plainText(value) {
  return decodeHtml(value.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

export function findJraArchivePdf(html, date, venue) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !VENUES.includes(venue)) {
    throw new Error("開催日または競馬場が正しくありません。");
  }
  const compactDate = date.replace(/-/g, "");
  const anchors = [...String(html || "").matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
  const matches = [];
  for (const anchor of anchors) {
    const hrefMatch = anchor[1].match(/\bhref\s*=\s*(["'])(.*?)\1/i);
    if (!hrefMatch) continue;
    const href = decodeHtml(hrefMatch[2]).trim();
    const label = plainText(anchor[2]);
    if (!label.includes(venue) || !/\.pdf(?:$|[?#])/i.test(href)) continue;
    if (!href.includes(compactDate)) continue;
    let url;
    try { url = new URL(href, JRA_ORIGIN + "/keiba/rpdf/"); } catch { continue; }
    if (url.origin !== JRA_ORIGIN || !/^\/keiba\/rpdf\/pdf\/[\w-]+\.pdf$/i.test(url.pathname)) continue;
    matches.push(url.toString());
  }
  const unique = [...new Set(matches)];
  if (unique.length !== 1) {
    throw new Error(unique.length
      ? "JRA公式PDFの候補が複数あり、対象を一意に確定できません。"
      : date + "の" + venue + "開催PDFはJRA公式一覧で確認できませんでした。");
  }
  return unique[0];
}
