import { findJraArchivePdf } from "./jra-archive.js";
import { findJraResultsPdf } from "./jra-results-pdf.js";
import { HISTORICAL_RACE_CACHE } from "./historical-race-cache.js";
const JRA_BASE = "https://www.jra.go.jp";
const JRA_RESULT_BASE = "https://jra.jp";
function jraRaceResultBases(cname) {
  // Verified official routing: smartphone sw CNAMEs resolve on app.jra.jp;
  // desktop pw CNAMEs resolve on jra.jp. Keep the other official host as fallback.
  return String(cname||"").startsWith("sw")
    ? ["https://app.jra.jp","https://sp.jra.jp",JRA_RESULT_BASE,JRA_BASE]
    : [JRA_RESULT_BASE,JRA_BASE];
}
function jraRaceEntryBases(cname) {
  // Keep the same official-source priority for both selector and detailed-entry pages.
  return String(cname||"").startsWith("sw")
    ? ["https://app.jra.jp","https://sp.jra.jp",JRA_RESULT_BASE,JRA_BASE]
    : [JRA_RESULT_BASE,JRA_BASE];
}
const JRA_RESULT_CNAME_ALTERNATES = new Map([
  // Independently verified on the official JRA smartphone result pages.
  ["pw01sde0106202605041120261213/75",["sw01sde0106202605041120261213/02"]],
  ["sw01sde0106202605041120261213/02",["pw01sde0106202605041120261213/75"]],
  ["pw01sde1006202605021120261206/4B",["sw01sde1006202605021120261206/D8"]],
  ["sw01sde1006202605021120261206/D8",["pw01sde1006202605021120261206/4B"]]
]);
function jraRaceResultTargets(cname) {
  // sw/pw CNAMEs have different check digits. Never fabricate a mobile CNAME
  // by replacing the prefix; use only exact aliases independently verified on JRA pages.
  const value=String(cname||"");
  const aliases=JRA_RESULT_CNAME_ALTERNATES.get(value)||[];
  const candidates=value.startsWith("pw")?[...aliases,value]:[value,...aliases];
  return [...new Set(candidates)].flatMap(candidate=>
    jraRaceResultBases(candidate).map(base=>({cname:candidate,base}))
  );
}
function jraRaceResultBase(cname) {
  return jraRaceResultBases(cname)[0];
}
const VENUES = ["中山", "阪神", "中京", "京都", "東京", "小倉", "福島", "新潟", "札幌", "函館"];
// JRAの馬場情報トップにある競馬場リンクが取得できない場合の、現行3場の公式ページ。
// 開催日照合は getTrack 側で必ず行い、別日の情報は保存しない。
const FALLBACK_TRACK_PATHS = {
  "中山": "/keiba/baba/index.html",
  "阪神": "/keiba/baba/index2.html",
  "中京": "/keiba/baba/index3.html"
};
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store"
};
async function fetchJraWithRetry(url, options = {}) {
  let lastError = new Error("JRA公式ページを取得できませんでした");
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      if (attempt > 0) await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      const response = await fetch(url, {
        ...options,
        cf: { ...(options.cf || {}), cacheTtl: 0, cacheEverything: false }
      });
      if (response.ok) return response;
      lastError = new Error("HTTP " + response.status);
      if (![403,429,500,502,503,504].includes(response.status)) break;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}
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
const NETKEIBA_DB_BASE = "https://db.netkeiba.com";
const VENUE_CODES = { "札幌":"01", "函館":"02", "福島":"03", "新潟":"04", "東京":"05", "中山":"06", "中京":"07", "京都":"08", "阪神":"09", "小倉":"10" };
function htmlText(value) {
  return String(value || "").replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&gt;/g, ">").replace(/&lt;/g, "<")
    .replace(/\s+/g, " ").trim();
}
function classText(block, className) {
  const re = new RegExp('<[^>]*class="[^"]*\\b' + className + '\\b[^"]*"[^>]*>([\s\\S]*?)<\\/', "i");
  const match = block.match(re);
  return match ? htmlText(match[1]) : "";
}
function classifyRace(title, block) {
  // JRAの開催一覧では、格付けが span.Icon_GradeType1～3 として付与される。
  // class属性全体を調べ、追加クラスや並び順に左右されないようにする。
  const gradeIcon = block.match(/class=["'][^"']*\bIcon_GradeType([123])\b[^"']*["']/i);
  const gradeImage = block.match(/(?:grade|Grade)[^"'<>]*?([123])\.(?:gif|png|svg)/i);
  const gradeText = title.match(/(?:J\s*[・.]?\s*)?G\s*([123１-３]|Ⅰ|Ⅱ|Ⅲ)/i);
  const gradeValue = gradeIcon?.[1] || gradeImage?.[1] || (gradeText ? ({ "Ⅰ":"1","Ⅱ":"2","Ⅲ":"3","１":"1","２":"2","３":"3" }[gradeText[1]] || gradeText[1]) : "");
  if (gradeValue) return { type:"重賞", raceClass:({ "1":"G1","2":"G2","3":"G3" })[gradeValue] || "" };

  const flat = title.match(/新馬|未勝利|[１1]勝クラス|[２2]勝クラス|[３3]勝クラス|オープン/);
  if (flat) {
    const t = flat[0].replace(/[１２３]/g, c => String("１２３".indexOf(c)+1));
    const value = t === "新馬" ? "新馬" : t === "未勝利" ? "未勝利" : t.includes("1勝") ? "1勝クラス" : t.includes("2勝") ? "2勝クラス" : t.includes("3勝") ? "3勝クラス" : "オープン";
    return { type:"平場", raceClass:value };
  }
  return { type:"", raceClass:"" };
}
// The JRA event selector only exposes the active/upcoming meeting window; its current event CNAME uses drl.
// Historical races must use the verified archive/cache + JRA result/profile path,
// not be treated as missing because they are absent from the current selector.
function jstDateKey(value = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(value);
  const part = type => parts.find(item => item.type === type)?.value || "";
  return part("year") + "-" + part("month") + "-" + part("day");
}
function isPastRaceDate(date, now = new Date()) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) && date < jstDateKey(now);
}

async function getRaceInfo(date, venue, raceNo) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !VENUE_CODES[venue] || !/^(?:[1-9]|1[0-2])R$/.test(raceNo)) {
    throw new Error("開催日・競馬場・レース番号を確認してください。");
  }
  const compactDate = date.replace(/-/g, "");
  const wantedVenue = VENUE_CODES[venue];
  const wantedNumber = raceNo.replace("R", "").padStart(2, "0");
  const headers = {
    "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
    "Origin":JRA_BASE,
    "Referer":JRA_BASE + "/"
  };
  async function postJraDb(cname) {
    // Smartphone CNAMEs must be queried on JRA's smartphone hosts first.
    // A 403 on app.jra.jp is a host-level denial, not proof that the official
    // smartphone page is absent; continue to sp.jra.jp before PC fallbacks.
    const bases = jraRaceEntryBases(cname);
    const failures = [];
    for (const base of bases) {
      try {
        const response = await fetchJraWithRetry(base + "/JRADB/accessD.html", {
          method:"POST",
          headers:{
            ...headers,
            "User-Agent":String(cname).startsWith("sw")
              ? "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36"
              : headers["User-Agent"],
            "Origin":base,
            "Referer":base + "/",
            "Content-Type":"application/x-www-form-urlencoded"
          },
          body:"cname=" + encodeURIComponent(cname)
        });
        const bytes = await response.arrayBuffer();
        const html=new TextDecoder("shift_jis").decode(bytes);
        // Some JRA hosts return an HTTP-200 parameter-error page for a CNAME
        // they do not serve. Treat a page without usable JRA race links as a
        // host mismatch and continue to the next official host.
        const hasJraLinks=/doAction\s*\(\s*['"]\/JRADB\/accessD\.html['"]\s*,\s*['"](?:sw|pw)01d/i.test(html) ||
          /(?:CNAME|cname)=((?:sw|pw)01d(?:dd|rl|de)[^&"'<> \s]+)/i.test(html);
        if(!hasJraLinks)throw new Error("JRA公式の開催・レースCNAMEを確認できない応答でした。");
        return { html, base };
      } catch (error) {
        failures.push({host:new URL(base).hostname,error:String(error?.message || error).slice(0,120)});
      }
    }
    throw new Error("JRA公式開催情報の取得先を切り替えましたが取得できませんでした: " +
      JSON.stringify({cname,failures}));
  }

  // 公式スマホ版の実際の二段階導線:
  // POST sw01dli00/F3 -> menu CNAME sw01dli00/80 -> race-card CNAME sw01dde...
  // race-card page -> "詳細出馬表" CNAME sw01ddd... (馬番・馬名・騎手の一覧)。
  const selectionDiagnostics = [];
  try {
    const firstSelector = await postJraDb("sw01dli00/F3");
    const menuCname = [...firstSelector.html.matchAll(
      /doAction\(\s*['"]\/JRADB\/accessD\.html['"]\s*,\s*['"]([^'"]+)['"]/gi
    )].map(match => match[1]).find(cname => /^sw01dli00\/80$/i.test(cname));
    if (!menuCname) throw new Error("公式スマホ版の出馬表メニューCNAME sw01dli00/80 を確認できませんでした。");

    const raceSelector = await postJraDb(menuCname);
    const raceCardCnames = [...new Set([
      ...[...raceSelector.html.matchAll(/(?:CNAME|cname)=((?:sw|pw)01dde[^&"'<> \s]+)/gi)].map(match => match[1]),
      ...[...raceSelector.html.matchAll(
        /doAction\(\s*['"]\/JRADB\/accessD\.html['"]\s*,\s*['"]((?:sw|pw)01dde[^'"]+)['"]/gi
      )].map(match => match[1])
    ])];
    const raceCardCname = raceCardCnames.find(cname => {
      const match = cname.match(/^(?:sw|pw)01dde\d{2}(\d{2})\d{4}\d{2}\d{2}(\d{2})(\d{8})\//);
      return match && match[1] === wantedVenue && match[2] === wantedNumber && match[3] === compactDate;
    });
    if (!raceCardCname) {
      throw new Error("公式スマホ版の開催選択画面で対象レースカードCNAMEを確認できませんでした: " +
        JSON.stringify(raceCardCnames.slice(0, 20)));
    }

    let cardPage = null;
    const cardPageFailures = [];
    for (const base of jraRaceEntryBases(raceCardCname)) {
      try {
        const response = await fetchJraWithRetry(
          base + "/JRADB/accessD.html?CNAME=" + encodeURIComponent(raceCardCname),
          {
            headers:{
              "User-Agent":"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
              "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
              "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
              "Referer":base + "/"
            }
          }
        );
        const html = new TextDecoder("shift_jis").decode(await response.arrayBuffer());
        if (!html.includes("titleRaceName") || !html.includes("shutubahyoToBtnArea")) {
          throw new Error("JRA race-card page did not contain race metadata/detail-entry link");
        }
        cardPage = {html,base};
        break;
      } catch (error) {
        cardPageFailures.push({host:new URL(base).hostname,error:String(error?.message || error).slice(0,140)});
      }
    }
    if (!cardPage) throw new Error("JRA公式レースカードを取得できませんでした: " + JSON.stringify(cardPageFailures));

    const runnerCnames = [...new Set([
      ...[...cardPage.html.matchAll(/(?:CNAME|cname)=((?:sw|pw)01ddd[^&"'<> \s]+)/gi)].map(match => match[1]),
      ...[...cardPage.html.matchAll(
        /doAction\(\s*['"]\/JRADB\/accessD\.html['"]\s*,\s*['"]((?:sw|pw)01ddd[^'"]+)['"]/gi
      )].map(match => match[1])
    ])];
    const runnerCname = runnerCnames.find(cname => {
      const match = cname.match(/^(?:sw|pw)01ddd\d{2}(\d{2})\d{4}\d{2}\d{2}(\d{2})(\d{8})\//);
      return match && match[1] === wantedVenue && match[2] === wantedNumber && match[3] === compactDate;
    });
    if (!runnerCname) {
      throw new Error("JRA公式レースカードの「詳細出馬表」CNAMEを確認できませんでした: " +
        JSON.stringify(runnerCnames.slice(0, 20)));
    }

    const titleMatch = cardPage.html.match(
      /<span\b[^>]*class=["'][^"']*\btitleRaceName\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
    );
    const title = htmlText((titleMatch?.[1] || "").replace(/<img\b[^>]*>/gi, ""));
    const conditionMatch = cardPage.html.match(
      /<div\b[^>]*class=["'][^"']*\bkyosoJoken\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
    );
    const conditionText = htmlText(conditionMatch?.[1] || "");
    const distanceMatch = conditionText.match(/コース\s*([\d,]+)\s*m\s*(芝|ダート|障害|ダ)/);
    if (!title || !distanceMatch) {
      throw new Error("JRA公式レースカードからレース名・コース・距離を読み取れませんでした。");
    }
    const timeMatch = conditionText.match(/発走\s*(\d{1,2}):(\d{2})/);
    const horseNumbers = [...cardPage.html.matchAll(
      /<td\b[^>]*class=["'][^"']*\buban\b[^"']*["'][^>]*>([\s\S]*?)<\/td>/gi
    )].map(match => htmlText(match[1])).filter(value => /^(?:[1-9]|1[0-8])$/.test(value));
    const fieldSize = String(new Set(horseNumbers).size);
    if (!Number(fieldSize)) throw new Error("JRA公式レースカードから出走頭数を確認できませんでした。");
    const gradeMatch = cardPage.html.match(/icon_g([123])\.(?:gif|png|svg)/i);
    const classification = gradeMatch
      ? {type:"重賞",raceClass:"G" + gradeMatch[1]}
      : classifyRace(title + " " + conditionText, cardPage.html);
    const surface = distanceMatch[2] === "芝" ? "芝" :
      distanceMatch[2] === "障害" ? "障害" : "ダート";
    const raceId = compactDate + wantedVenue + wantedNumber;
    return {
      date, venue, raceNo, raceId, raceName:title,
      surface, distance:distanceMatch[1].replace(/,/g, "") + "m",
      startTime:timeMatch ? timeMatch[1].padStart(2, "0") + ":" + timeMatch[2] : "",
      fieldSize,
      type:classification.type, raceClass:classification.raceClass,
      cardCname:runnerCname, raceCardCname,
      source:cardPage.base + "/JRADB/accessD.html?CNAME=" + encodeURIComponent(runnerCname),
      fetchedAt:new Date().toISOString()
    };
  } catch (error) {
    selectionDiagnostics.push({
      selectorCname:"sw01dli00/F3 -> sw01dli00/80 -> race-card -> detailed entry",
      fetchError:String(error?.message || error)
    });
  }

  // 予備経路: 旧開催選択画面・PC版。現行スマホ版二段階導線が取得できない場合だけ使う。
  let meetingCname = "";
  for (const selectorCname of ["sw01dli00/F3", "pw01dli00/F3"]) {
    let selectionHtml = "";
    try {
      const selectionResult = await postJraDb(selectorCname);
      selectionHtml = selectionResult.html;
    } catch (error) {
      selectionDiagnostics.push({ selectorCname, fetchError: String(error.message || error) });
      continue;
    }
    const selectionCnames = [
      ...[...selectionHtml.matchAll(
        /doAction\(\s*['"]\/JRADB\/accessD\.html['"]\s*,\s*['"]([^'"]+)['"]/gi
      )].map(match => match[1]),
      ...[...selectionHtml.matchAll(/(?:CNAME|cname)=((?:sw|pw)01d(?:dd|rl)[^&"'<> \s]+)/gi)].map(match => match[1])
    ];
    const matchedCname = selectionCnames.find(cname => {
      const eventMatch = cname.match(/^(?:sw|pw)01ddd\d{2}(\d{2})\d{4}\d{2}\d{2}\d{2}(\d{8})\//) ||
        cname.match(/^(?:sw|pw)01drl(\d{4})\d{8}(\d{8})\//);
      if (!eventMatch) return false;
      // Current JRA selector uses drl + a four-digit venue key (0006 = Nakayama).
      // Older selector pages used ddd + separate two-digit venue field.
      const venueCode = cname.includes("01drl") ? eventMatch[1].slice(-2) : eventMatch[1];
      return venueCode === wantedVenue && eventMatch[2] === compactDate;
    }) || "";
    selectionDiagnostics.push({
      selectorCname,
      htmlLength: selectionHtml.length,
      cnameCount: selectionCnames.length,
      cnameSamples: selectionCnames.slice(0, 8),
      matched: Boolean(matchedCname)
    });
    if (matchedCname) {
      meetingCname = matchedCname;
      break;
    }
  }
  if (!meetingCname) {
    throw new Error("JRA公式の開催選択画面で" + date + "の" + venue +
      "開催を確認できませんでした。取得診断：" + JSON.stringify(selectionDiagnostics));
  }

  const meetingResult = await postJraDb(meetingCname);
  const meetingHtml = meetingResult.html;
  const rows = [...meetingHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map(match => match[1])
    .filter(row => /class=["'][^"']*\brace_num\b/i.test(row) && /CNAME=(?:sw|pw)01dde/i.test(row));
  function cellText(row, className) {
    const match = row.match(new RegExp(
      '<td\\b[^>]*class="[^"]*\\b' + className + '\\b[^"]*"[^>]*>([\\s\\S]*?)<\\/td>', "i"
    ));
    return match ? htmlText(match[1]) : "";
  }
  const selectedRow = rows.find(row => {
    const cardMatch = row.match(/CNAME=((?:sw|pw)01dde[^&"']+)/i);
    if (!cardMatch) return false;
    const numberMatch = cardMatch[1].match(/^(?:sw|pw)01dde\d{2}\d{2}\d{4}\d{2}\d{2}(\d{2})\d{8}\//);
    const altMatch = row.match(/alt=["']\s*(\d+)\s*レース/i);
    const number = altMatch ? altMatch[1].padStart(2, "0") : numberMatch ? numberMatch[1] : "";
    return number === wantedNumber;
  });
  if (!selectedRow) {
    throw new Error("JRA公式の" + venue + "開催一覧で" + raceNo + "を確認できませんでした。");
  }

  const cardMatch = selectedRow.match(/CNAME=((?:sw|pw)01dde[^&"']+)/i);
  const cardCname = cardMatch ? cardMatch[1] : "";
  const title = cellText(selectedRow, "race_name");
  const raceData = cellText(selectedRow, "dist");
  const distanceMatch = raceData.match(/(芝|ダート|障害|ダ)\s*([\d,]+)\s*m\s*(\d+)\s*頭/i);
  if (!title || !distanceMatch) {
    throw new Error("JRA公式の開催一覧からレース名・コース・距離を読み取れませんでした。");
  }
  const surface = distanceMatch[1] === "芝" ? "芝" : distanceMatch[1] === "障害" ? "障害" : "ダート";
  const timeText = cellText(selectedRow, "time");
  const timeMatch = timeText.match(/(\d{1,2})時(\d{2})分/);
  const classification = classifyRace(title, selectedRow);
  const raceId = compactDate + wantedVenue + wantedNumber;
  return {
    date, venue, raceNo, raceId, raceName:title,
    surface, distance:distanceMatch[2].replace(/,/g, "") + "m",
    startTime:timeMatch ? timeMatch[1].padStart(2, "0") + ":" + timeMatch[2] : "",
    fieldSize:distanceMatch[3] || "",
    type:classification.type, raceClass:classification.raceClass,
    cardCname,
    source:(cardCname.startsWith("sw")
      ? (["https://app.jra.jp", "https://sp.jra.jp"].includes(meetingResult.base)
        ? meetingResult.base : "https://app.jra.jp")
      : (["https://jra.jp", "https://www.jra.go.jp"].includes(meetingResult.base)
        ? meetingResult.base : JRA_RESULT_BASE)) +
      "/JRADB/accessD.html?CNAME=" + encodeURIComponent(cardCname),
    fetchedAt:new Date().toISOString()
  };
}
async function getPublishedVenuePaths() {
  const response = await fetchJraWithRetry(JRA_BASE + "/keiba/baba/", {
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
  // JRA側のリンク文言・HTML構造が変わっても、現在掲載中の主要3場は取得経路を確保する。
  // ここで補完するのはURLだけ。開催日・馬場状態の検証は getTrack で引き続き必須。
  for (const [venue, officialPath] of Object.entries(FALLBACK_TRACK_PATHS)) {
    // 現行3場はJRA公式で確認済みの正規ページを優先する。
    paths[venue] = officialPath;
  }
  return paths;
}
async function getJraCushionValue(venue, expectedDate) {
  try {
    const response = await fetchJraWithRetry(JRA_BASE + "/keiba/baba/_data_cushion.html", {
      headers: { "User-Agent": "UMA-Yosou-AI/1.0 (JRA cushion reader)" }
    });
    if (!response.ok) return null;
    const html = new TextDecoder("shift_jis").decode(await response.arrayBuffer());

    // 値専用データを競馬場ブロック単位に分割し、クッション値欄だけを読む。
    const starts = [];
    for (const match of html.matchAll(/<div\b[^>]*>/gi)) {
      const tag = match[0];
      const id = tag.match(/\bid=["'](rc[A-Z])["']/i)?.[1];
      const title = tag.match(/\btitle=["']([^"']+)["']/i)?.[1];
      if (id && title) starts.push({ title: title.trim(), index: match.index });
    }
    const venueBlock = starts.find(item => item.title === venue);
    if (!venueBlock) return null;
    const nextBlock = starts.find(item => item.index > venueBlock.index);
    const block = html.slice(venueBlock.index, nextBlock ? nextBlock.index : undefined);

    const wanted = expectedDate ? String(expectedDate).match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
    if (expectedDate && !wanted) return null;
    const wantedMonth = wanted ? Number(wanted[2]) : null;
    const wantedDay = wanted ? Number(wanted[3]) : null;
    const measurements = [];
    const pattern = /<div\b[^>]*class=["'][^"']*\btime\b[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<div\b[^>]*class=["'][^"']*\bcushion\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi;
    for (const match of block.matchAll(pattern)) {
      const date = clean(match[1]).match(/(\d{1,2})月(\d{1,2})日/);
      const valueText = clean(match[2]).trim();
      const value = /^\d{1,2}(?:\.\d+)?$/.test(valueText) ? Number(valueText) : null;
      if (date && value !== null) measurements.push({ month:Number(date[1]), day:Number(date[2]), value });
    }
    if (wantedMonth === null) return measurements[0]?.value ?? null;
    const exact = measurements.find(item => item.month === wantedMonth && item.day === wantedDay);
    return exact ? exact.value : null;
  } catch (_) {
    return null;
  }
}

async function getTrack(venue, publishedPaths, expectedDate) {
  if (!VENUES.includes(venue)) throw new Error("未対応の競馬場です");
  const paths = publishedPaths || await getPublishedVenuePaths();
  const path = paths[venue];
  if (!path) throw new Error("JRA公式サイトで今週の" + venue + "競馬場の馬場情報は公開されていません。自動登録は行いません。");
  const response = await fetchJraWithRetry(JRA_BASE + path, {
    headers: { "User-Agent": "UMA-Yosou-AI/1.0 (JRA track info reader)" }
  });
  if (!response.ok) throw new Error("JRA公式ページの取得に失敗しました: " + response.status);
  const bytes = await response.arrayBuffer();
  const html = new TextDecoder("shift_jis").decode(bytes);
  const text = clean(html);
  // JRAページでは日付の前後にHTML要素が挿入される場合があるため、
  // 開催見出し全体ではなく「競馬」の近くにある年月日を抽出する。
  const dateText = text.replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0));
  // JRAのHTMLタグ除去後に全角数字や空白が残っても、年月日を確実に照合する。
  const dateCandidates = [...dateText.matchAll(/(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/g)];
  const dateMatch = dateCandidates.find(match =>
    dateText.slice(Math.max(0, match.index - 120), match.index).includes("競馬")
  ) || dateCandidates[0] || null;
  const meetingText = dateMatch
    ? dateText.slice(Math.max(0, dateMatch.index - 60), dateMatch.index + dateMatch[0].length).trim()
    : null;
  if (expectedDate) {
    const requested = String(expectedDate).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!requested || !dateMatch) {
      throw new Error("JRA公式ページの開催日を確認できないため、自動保存を中止しました。");
    }
    const requestedDate = requested[1] + "-" + requested[2] + "-" + requested[3];
    const publishedDate = dateMatch[1] + "-" + dateMatch[2].padStart(2, "0") + "-" + dateMatch[3].padStart(2, "0");
    if (requestedDate !== publishedDate) {
      throw new Error("選択した開催日（" + requestedDate + "）とJRA公式の掲載日（" + publishedDate + "）が一致しません。自動保存を中止しました。");
    }
  }
  const weather = text.match(/天候：?\s*(小雨|みぞれ|晴|曇|雨|雪)/)?.[1] || null;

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
  const cushionValue = await getJraCushionValue(venue, expectedDate);
  if (!turf && !dirt) throw new Error("JRAページから馬場状態を特定できませんでした。自動登録は行いません。");
  return {
    venue, turf, dirt, weather,
    moisture: moisture ? {
      turfGoal: Number(moisture[1]), turf4c: Number(moisture[2]),
      dirtGoal: Number(moisture[3]), dirt4c: Number(moisture[4])
    } : null,
    cushionValue,
    meeting: meetingText,
    fetchedAt: new Date().toISOString(),
    source: JRA_BASE + path
  };
}

function classCellText(row, className) {
  const match = row.match(new RegExp(
    `<td\\b[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/td>`, "i"
  ));
  return match ? htmlText(match[1]) : "";
}
function classElementBlock(html, tagName, className) {
  const match = html.match(new RegExp(
    `<${tagName}\\b[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i"
  ));
  return match ? match[1] : "";
}
function extractJraJockeyCname(html) {
  const source = String(html || "").replace(/&amp;/g, "&");
  const links = [...source.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/gi)].map(match => match[0]);
  for (const link of links) {
    if (!/accessK\.html/i.test(link)) continue;
    const direct = link.match(/[?&]CNAME=([^&"'<>]+)/i);
    const action = link.match(/doAction\(\s*['"][^'"]*accessK\.html['"]\s*,\s*['"]([^'"]+)['"]/i);
    const value = direct?.[1] || action?.[1] || "";
    if (!value) continue;
    try { return decodeURIComponent(value); } catch { return value; }
  }
  return "";
}

function parseJraRaceEntries(html, expectedCount) {
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(match => match[1]);
  const candidates = rows.filter(row =>
    /<td\b[^>]*class=["'][^"']*\bnum\b[^"']*["']/i.test(row) &&
    /<td\b[^>]*class=["'][^"']*\bhorse\b[^"']*["']/i.test(row)
  );
  const entries = [];
  const skipped = [];
  for (const row of candidates) {
    const no = classCellText(row, "num").replace(/番/g, "").trim();
    const horseCell = classElementBlock(row, "td", "horse");
    const nameBlock = classElementBlock(horseCell, "div", "name") ||
      classElementBlock(horseCell, "span", "name") || horseCell;
    const nameAnchor = nameBlock.match(/<a\b([^>]*)>([\s\S]*?)<\/a>/i);
    const name = nameAnchor ? htmlText(nameAnchor[2]) : "";
    const horseHref = nameAnchor ? (nameAnchor[1].match(/href=["']([^"']+)["']/i) || [])[1] || "" : "";
    const horseCnameMatch = horseHref.replace(/&amp;/g, "&").match(/[?&]CNAME=((?:pw01dud|sj01ude)[^&"'#]+)/i);
    const profileCname = horseCnameMatch ? decodeURIComponent(horseCnameMatch[1]) : "";
    const jockeyText = classCellText(row, "jockey");
    const jockeyCname = extractJraJockeyCname(row);
    // JRA詳細出馬表では騎手セル末尾にプレレーティングが付く形式を確認。
    // 騎手名・斤量・性齢と分離し、末尾の数値だけをPRtとして取得する。
    const fallbackRatingText = classCellText(row, "rating") || classCellText(row, "pre_rating") ||
      classCellText(row, "pre-rating") || classCellText(row, "odds");
    const ratingMatch = jockeyText.match(/(?:^|\s)(\d{2,3})(?:\s+([A-Z](?:\s*,\s*[A-Z])*))?\s*$/) ||
      fallbackRatingText.match(/(?:^|\s)(\d{2,3})(?:\s+([A-Z](?:\s*,\s*[A-Z])*))?\s*$/);
    const rating = ratingMatch ? ratingMatch[1] : "";
    const ratingCategory = ratingMatch && ratingMatch[2] ? ratingMatch[2].replace(/\s+/g, "") : "";
    const jockeyCoreText = ratingMatch && jockeyText.match(/(?:^|\s)(\d{2,3})(?:\s+([A-Z](?:\s*,\s*[A-Z])*))?\s*$/)
      ? jockeyText.replace(/(?:^|\s)(\d{2,3})(?:\s+([A-Z](?:\s*,\s*[A-Z])*))?\s*$/, "").trim()
      : jockeyText;
    const jockeyParts = jockeyCoreText.split(/\s+/).filter(Boolean);
    const jockey = jockeyParts.length >= 4 ? jockeyParts.slice(3).join(" ") : "";
    const sexAge = jockeyParts[0] || "";
    const weightCarried = jockeyParts.length >= 3 ? jockeyParts[1] + " " + jockeyParts[2] : "";
    const frameCell = row.match(/<td\b[^>]*class=["'][^"']*\bwaku\b[^"']*["'][^>]*>([\s\S]*?)<\/td>/i);
    const frameAlt = frameCell ? frameCell[1].match(/alt=["'](?:枠)?([1-8])/i) : null;
    const frameNo = frameAlt ? frameAlt[1] : classCellText(row, "waku").replace(/\D/g, "");
    if (!/^([1-9]|1[0-8])$/.test(no) || !name || !jockey) {
      skipped.push({ no, name, jockey, reason: "馬番・馬名・騎手のいずれかを読み取れません" });
      continue;
    }
    const currentRow = row.replace(/<td\b[^>]*class=["'][^"']*\bpast\b[^"']*["'][\s\S]*?<\/td>/gi, " ");
    entries.push({
      no, name, jockey, jockeyCname, rating, ratingCategory, profileCname,
      frameNo: /^([1-8])$/.test(frameNo) ? frameNo : "",
      sexAge, weightCarried,
      status: /出走取消|競走除外|取消|除外/.test(htmlText(currentRow)) ? "withdrawn" : "active"
    });
  }
  const numbers = entries.map(item => Number(item.no));
  const duplicates = [...new Set(numbers.filter((n, i) => numbers.indexOf(n) !== i))];
  const complete = Number.isInteger(Number(expectedCount)) &&
    entries.length === Number(expectedCount) &&
    candidates.length === Number(expectedCount) &&
    skipped.length === 0 &&
    duplicates.length === 0;
  return {
    complete,
    expectedCount: Number(expectedCount) || null,
    candidateRows: candidates.length,
    parsedCount: entries.length,
    skipped,
    duplicates,
    entries
  };
}
function netkeibaClassText(block, className) {
  const pattern = new RegExp(
    "<([a-z][\\w:-]*)\\b[^>]*class=[\"'][^\"']*\\b" + className + "\\b[^\"']*[\"'][^>]*>([\\s\\S]*?)<\\/\\1>",
    "i"
  );
  const match = block.match(pattern);
  return match ? htmlText(match[2]) : "";
}
function netkeibaCells(row) {
  return [...row.matchAll(/<td\b([^>]*)>([\s\S]*?)<\/td>/gi)].map(match => {
    const className = (match[1].match(/\bclass=["']([^"']+)["']/i) || [,""])[1];
    return { className, html:match[2], text:htmlText(match[2]) };
  });
}
function parseNetkeibaRaceEntries(html, expectedCount) {
  const rows = [...html.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/gi)]
    .filter(match => /\bHorseList\b/i.test((match[1].match(/\bclass=["']([^"']+)["']/i) || [,""])[1] || ""))
    .map(match => match[2]);
  const entries = [];
  const skipped = [];
  for (const row of rows) {
    const cells = netkeibaCells(row);
    const findCell = pattern => cells.find(cell => pattern.test(cell.className)) || null;
    const numberCell = findCell(/\bUmaban\d*\b/i);
    const nameCell = findCell(/\bHorseInfo\b/i);
    const jockeyCell = findCell(/\bJockey\b/i);
    const no = numberCell ? numberCell.text.replace(/\D/g, "") : "";
    const horseAnchor = nameCell ? nameCell.html.match(/<a\b([^>]*)>([\s\S]*?)<\/a>/i) : null;
    const horseTitle = horseAnchor ? (horseAnchor[1].match(/\btitle=["']([^"']+)["']/i) || [,""])[1] : "";
    const name = horseTitle ? htmlText(horseTitle) : horseAnchor ? htmlText(horseAnchor[2]) : "";
    // 番号のない予備登録行は出走頭数に含めない。番号付きで欠損がある行は安全側で失敗扱い。
    if (!no && !name) continue;
    if (!/^([1-9]|1[0-8])$/.test(no) || !name || !jockeyCell?.text) {
      skipped.push({ no, name, jockey:jockeyCell?.text || "", reason:"馬番・馬名・騎手のいずれかを読み取れません" });
      continue;
    }
    const frameCell = findCell(/\bWaku[1-8]\b/i);
    const frameMatch = frameCell?.className.match(/\bWaku([1-8])\b/i);
    const sexAge = findCell(/\bBarei\b/i)?.text || "";
    const weightCarried = findCell(/\bDredging\b/i)?.text || "";
    const jockeyAnchor = jockeyCell.html.match(/<a\b([^>]*)>([\s\S]*?)<\/a>/i);
    const jockeyTitle = jockeyAnchor ? (jockeyAnchor[1].match(/\btitle=["']([^"']+)["']/i) || [,""])[1] : "";
    const jockey = jockeyTitle ? htmlText(jockeyTitle) : jockeyAnchor ? htmlText(jockeyAnchor[2]) : jockeyCell.text;
    entries.push({
      no, name, jockey, rating:"", ratingCategory:"", profileCname:"",
      frameNo:frameMatch ? frameMatch[1] : "",
      sexAge, weightCarried,
      status:/出走取消|競走除外|取消|除外/.test(htmlText(row)) ? "withdrawn" : "active"
    });
  }
  const numbers = entries.map(item => Number(item.no));
  const duplicates = [...new Set(numbers.filter((n, i) => numbers.indexOf(n) !== i))];
  const expected = Number(expectedCount);
  const complete = Number.isInteger(expected) && expected > 0 &&
    entries.length === expected && skipped.length === 0 && duplicates.length === 0;
  return { complete, expectedCount:Number.isInteger(expected) ? expected : null,
    candidateRows:rows.length, parsedCount:entries.length, skipped, duplicates, entries };
}
async function fetchNetkeibaHtml(url) {
  const response = await fetch(url, {
    headers:{
      "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
      "Referer":NETKEIBA_BASE + "/"
    }
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error("netkeiba取得失敗 HTTP " + response.status + " (" + url + "): " + detail.slice(0, 240));
  }
  const bytes = await response.arrayBuffer();
  const contentType = response.headers.get("content-type") || "";
  const charset = (contentType.match(/charset=["']?([^;"'\s]+)/i) || [,"utf-8"])[1];
  let html;
  try { html = new TextDecoder(charset).decode(bytes); }
  catch (_) { html = new TextDecoder("utf-8").decode(bytes); }
  return { html, contentType, url:response.url || url };
}
// 日付別開催一覧からrace_idを特定し、日付と競馬場・R番号の組み合わせで推測生成しない。
async function getNetkeibaRaceData(date, venue, raceNo) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !VENUE_CODES[venue] || !/^(?:[1-9]|1[0-2])R$/.test(raceNo)) {
    throw new Error("開催日・競馬場・レース番号を確認してください。");
  }
  const compactDate = date.replace(/-/g, "");
  const wantedVenue = VENUE_CODES[venue];
  const wantedNumber = raceNo.replace("R", "").padStart(2, "0");
  // race_list_subがエッジ側で拒否された場合は、通常の開催一覧ページも順に試す。
  const listUrls = [
    NETKEIBA_BASE + "/top/race_list_sub.html?kaisai_date=" + compactDate,
    NETKEIBA_BASE + "/top/race_list.html?kaisai_date=" + compactDate,
    NETKEIBA_DB_BASE + "/race/list/" + compactDate + "/"
  ];
  let list = null;
  let selectedItem = null;
  let raceId = "";
  const listErrors = [];
  for (const listUrl of listUrls) {
    try {
      const candidate = await fetchNetkeibaHtml(listUrl);
      const items = [...candidate.html.matchAll(/<li\b([^>]*)>([\s\S]*?)<\/li>/gi)]
        .filter(match => /\bRaceList_DataItem\b/i.test((match[1].match(/\bclass=["']([^"']+)["']/i) || [,""])[1] || ""))
        .map(match => match[2]);
      for (const item of items) {
        const ids = [...item.matchAll(/race_id=(\d{12})/g)].map(match => match[1]);
        const found = ids.find(id => id.slice(4,6) === wantedVenue && id.slice(10,12) === wantedNumber);
        if (found) { list = candidate; selectedItem = item; raceId = found; break; }
      }
      if (!selectedItem && listUrl.startsWith(NETKEIBA_DB_BASE)) {
        const rows = [...candidate.html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(match => match[1]);
        for (const row of rows) {
          const ids = [...row.matchAll(/href=["'][^"']*\/race\/(\d{12})\/?["']/gi)].map(match => match[1]);
          const found = ids.find(id => id.slice(4,6) === wantedVenue && id.slice(10,12) === wantedNumber);
          if (found) { list = candidate; selectedItem = row; raceId = found; break; }
        }
      }
      if (selectedItem) break;
      listErrors.push(listUrl + ": 対象レースIDなし（一覧項目 " + items.length + "件）");
    } catch (error) {
      listErrors.push(String(error.message || error));
    }
  }
  if (!selectedItem || !raceId || !list) {
    throw new Error("netkeibaの" + date + "開催一覧で" + venue + " " + raceNo +
      "を確認できませんでした。取得診断：" + listErrors.join(" / "));
  }
  const raceName = netkeibaClassText(selectedItem, "ItemTitle");
  const timeText = netkeibaClassText(selectedItem, "RaceList_Itemtime");
  const distanceText = netkeibaClassText(selectedItem, "RaceList_ItemLong");
  const countText = netkeibaClassText(selectedItem, "RaceList_Itemnumber");
  const distanceMatch = distanceText.match(/(芝|ダート|ダ|障害)\s*([\d,]+)\s*m/i);
  const countMatch = countText.match(/(\d+)\s*頭/);
  const timeMatch = timeText.match(/(\d{1,2}):(\d{2})/);
  if (!raceName || !distanceMatch || !countMatch) {
    throw new Error("netkeiba開催一覧からレース名・コース・出走頭数を読み取れませんでした。");
  }
  const surface = distanceMatch[1] === "芝" ? "芝" : distanceMatch[1] === "障害" ? "障害" : "ダート";
  const classification = classifyRace(raceName, selectedItem);
  const race = {
    date, venue, raceNo, raceId, raceName, surface,
    distance:distanceMatch[2].replace(/,/g, "") + "m",
    startTime:timeMatch ? timeMatch[1].padStart(2,"0") + ":" + timeMatch[2] : "",
    fieldSize:countMatch[1],
    type:classification.type, raceClass:classification.raceClass,
    source:NETKEIBA_BASE + "/race/shutuba.html?race_id=" + raceId,
    sourceName:"netkeiba",
    fetchedAt:new Date().toISOString()
  };
  const card = await fetchNetkeibaHtml(race.source);
  return { race, cardHtml:card.html, cardContentType:card.contentType, listContentType:list.contentType };
}

async function getJraResultProfileCnames(raceCname, entries) {
  if (!/^(?:pw|sw)01sde[0-9A-Za-z/]+$/.test(raceCname || "")) {
    return { entries, linkedCount:0, error:"JRA公式レース結果IDが未登録です。" };
  }
  let lastError = "JRA公式レース結果を取得できませんでした";
  for (const target of jraRaceResultTargets(raceCname)) {
    try {
      const response = await fetch(target.base + "/JRADB/accessS.html?CNAME=" +
        encodeURIComponent(target.cname), {
        headers:{
          "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
          "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
          "Referer":target.base + "/"
        },
        cf:{cacheTtl:0,cacheEverything:false}
      });
      if (!response.ok) {
        lastError = "JRA公式結果ページ取得 HTTP " + response.status + " (" + new URL(target.base).hostname + ")";
        continue;
      }
      const html = new TextDecoder("shift_jis").decode(await response.arrayBuffer());
      const byName = new Map();
      const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(match=>match[1]);
      for (const row of rows) {
        const anchors = [...row.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
        for (const anchor of anchors) {
          const href = (anchor[1].match(/href=["']([^"']+)["']/i) || [,""])[1].replace(/&amp;/g,"&");
          const cnameMatch = href.match(/[?&]CNAME=((?:pw01dud|sj01ude)[^&"'#]+)/i);
          if (!cnameMatch) continue;
          const normalized = normalizeJraHorseName(htmlText(anchor[2]));
          if (!normalized) continue;
          const profileCname = decodeURIComponent(cnameMatch[1]);
          if (!byName.has(normalized)) byName.set(normalized, profileCname);
        }
      }
      let linkedCount = 0;
      const mapped = entries.map(entry => {
        const cname = byName.get(normalizeJraHorseName(entry.name));
        if (!cname) return entry;
        linkedCount++;
        return { ...entry, profileCname:cname, profileCnameSource:"JRA公式過去レース結果" };
      });
      if (linkedCount === entries.length) {
        return { entries:mapped, linkedCount, error:"", sourceHost:new URL(target.base).hostname,
          resultCname:target.cname };
      }
      lastError = "JRA公式結果ページの馬名リンク照合が不足しています（" +
        linkedCount + "/" + entries.length + "頭、" + new URL(target.base).hostname + "）。";
    } catch (error) {
      lastError = String(error?.message || error).slice(0,160);
    }
  }
  return { entries, linkedCount:0, error:lastError };
}

function attachJraProfileCnames(entries, officialEntries) {
  const byNumber=new Map((Array.isArray(officialEntries)?officialEntries:[])
    .filter(entry=>entry&&entry.profileCname&&entry.no&&entry.name)
    .map(entry=>[String(entry.no),entry]));
  return (Array.isArray(entries)?entries:[]).map(entry=>{
    const official=byNumber.get(String(entry.no||""));
    if(!official||normalizeJraHorseName(official.name)!==normalizeJraHorseName(entry.name))return entry;
    return {...entry,profileCname:official.profileCname,profileCnameSource:"JRA公式詳細出馬表"};
  });
}

async function fetchJraRaceEntryPage(race) {
  const cname=String(race?.cardCname||"");
  const bases=jraRaceEntryBases(cname);
  const failures=[];
  let best=null;
  for(const base of bases){
    const url=base+"/JRADB/accessD.html?CNAME="+encodeURIComponent(cname);
    try{
      const response=await fetchJraWithRetry(url,{
        headers:{
          "User-Agent":"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
          "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
          "Referer":base+"/"
        }
      });
      const html=new TextDecoder("shift_jis").decode(await response.arrayBuffer());
      const parsed=parseJraRaceEntries(html,race.fieldSize);
      const result={html,parsed,source:url,sourceHost:new URL(base).hostname};
      if(!best||parsed.parsedCount>best.parsed.parsedCount)best=result;
      if(parsed.complete)return result;
      failures.push({host:new URL(base).hostname,status:response.status,
        parsed:parsed.parsedCount,expected:parsed.expectedCount,candidates:parsed.candidateRows});
    }catch(error){
      failures.push({host:new URL(base).hostname,error:String(error?.message||error).slice(0,160)});
    }
  }
  if(best)return {...best,failures};
  throw new Error("JRA公式詳細出馬表をスマートフォン版から順に取得できませんでした: "+
    JSON.stringify({cname,failures}));
}

async function getRaceEntries(date, venue, raceNo) {
  let jraError = "";
  let jraProfileEntries = [];
  if (isPastRaceDate(date)) {
    jraError = "過去開催日のため、JRA現行開催選択画面は検索対象外です。保存済み出走表とJRA公式過去結果・競走馬プロフィールを照合します。";
  } else try {
    const race = await getRaceInfo(date, venue, raceNo);
    const fetched = await fetchJraRaceEntryPage(race);
    const parsed = fetched.parsed;
    jraProfileEntries = parsed.entries;
    if (parsed.complete) {
      const verifiedRace={...race,source:fetched.source,sourceHost:fetched.sourceHost};
      return { ok:true, data:{ race:verifiedRace, entries:parsed.entries, count:parsed.entries.length, source:"JRA公式詳細出馬表" } };
    }
    jraError = "JRA公式出馬表の全頭照合に失敗（読取 " + parsed.parsedCount + "/" + parsed.expectedCount +
      "頭）。取得先診断：" + JSON.stringify(fetched.failures||[]);
  } catch (error) {
    jraError = String(error.message || error);
  }

  // 保存データは検証済みの開催日・競馬場・R番号に完全一致した場合だけ使用する。
  // JRA公式が過去開催を返さない場合は、保存済みのnetkeiba全頭データを優先して返す。
  // snapshotフラグと取得日時で、JRAのリアルタイム取得と保存済み過去データを区別する。
  const cached = HISTORICAL_RACE_CACHE[date + "|" + venue + "|" + raceNo];
  if (cached) {
    let entries=attachJraProfileCnames(cached.entries,jraProfileEntries);
    let resultProfileDiagnostics = null;
    if (entries.some(entry=>!entry.profileCname) && cached.race.resultCname) {
      const linked = await getJraResultProfileCnames(cached.race.resultCname, entries);
      entries = linked.entries;
      resultProfileDiagnostics = {
        source:"JRA公式過去レース結果",
        linkedCount:linked.linkedCount,
        requestedCount:entries.length,
        error:linked.error,
        sourceHost:linked.sourceHost||"",
        resultCname:linked.resultCname||cached.race.resultCname||""
      };
    }
    return {
      ok:true,
      data:{
        race:cached.race,
        entries,
        count:entries.length,
        source:"netkeiba保存データ",
        snapshot:true,
        sourceFetchedAt:cached.race.fetchedAt
      },
      diagnostics:{
        jraFallbackReason:jraError,
        cacheSnapshot:true,
        jraProfileLinkCount:entries.filter(entry=>entry.profileCname).length,
        resultProfileDiagnostics
      }
    };
  }

  // JRA公式で開催情報・出馬表を確認できない過去開催だけ、netkeibaを代替取得元として使う。
  const fallback = await getNetkeibaRaceData(date, venue, raceNo);
  const parsed = parseNetkeibaRaceEntries(fallback.cardHtml, fallback.race.fieldSize);
  if (!parsed.complete) {
    return {
      ok:false,
      error:"JRA公式・netkeibaのいずれも全頭照合できません。安全のため登録を中止しました。",
      race:fallback.race,
      diagnostics:{
        jraError,
        netkeibaCandidateRows:parsed.candidateRows,
        netkeibaParsedCount:parsed.parsedCount,
        expectedCount:parsed.expectedCount,
        skipped:parsed.skipped,
        duplicates:parsed.duplicates
      }
    };
  }
  const entries=attachJraProfileCnames(parsed.entries,jraProfileEntries);
  return {
    ok:true,
    data:{ race:fallback.race, entries, count:entries.length, source:"netkeiba" },
    diagnostics:{ jraFallbackReason:jraError, jraProfileLinkCount:entries.filter(entry=>entry.profileCname).length }
  };
}


function parseJraHorseProfile(html) {
  const rows=[...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(match=>match[1]);
  const runs=[];
  for(const row of rows){
    const rawCells=[...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(match=>match[1]);
    const cells=rawCells.map(jraCellText);

    // JRA's official mobile profile uses a two-cell layout:
    // the first cell contains date/race/course/winner, the second contains
    // finish/popularity/time/weight/jockey. Do not apply the desktop 12-cell offsets.
    if(rawCells.length===2){
      const first=cells[0]||"",second=cells[1]||"";
      const dateVenue=first.match(/^(\d{4}年\d{1,2}月\d{1,2}日)\s*([^\s]+)/);
      if(!dateVenue)continue;
      const distanceMatch=first.match(/(芝|ダ|障害)\s*([0-9,]+)m?\s*(不良|稍重|重|良)?\s*(\d+)頭/);
      if(!distanceMatch)continue;
      const raceAnchor=rawCells[0].match(/<a\b[^>]*href=[\"'][^\"']*accessS\.html[^\"']*[?&]CNAME=([^&\"']+)[^\"']*[\"'][^>]*>([\s\S]*?)<\/a>/i);
      const raceCname=raceAnchor?raceAnchor[1].replace(/&amp;/g,"&"):"";
      const raceName=raceAnchor?jraCellText(raceAnchor[2]):first.slice(dateVenue[0].length).split(/\s+(?:芝|ダ|障害)/)[0].trim();
      const finishMatch=second.match(/(\d+)着/);
      const statusMatch=second.match(/(除外|除|取消|競走中止|中止|失格)/);
      const popularityMatch=second.match(/(\d+)人気/);
      const timeMatch=second.match(/\b(\d+:\d+(?:\.\d+)?)\b/);
      const bodyWeightMatch=second.match(/(\d+)kg/);
      const ratingBlock=rawCells[1].match(/class=[\"'][^\"']*\bsyussoRating\b[^\"']*[\"'][^>]*>([\s\S]*?)<\/span>/i);
      const ratingText=ratingBlock?jraCellText(ratingBlock[1]):"";
      const jockeyLinks=[...rawCells[1].matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
      const jockeyAnchor=jockeyLinks.find(match=>/accessK\.html/i.test(match[1]))||jockeyLinks[0]||null;
      const jockey=jockeyAnchor?jraCellText(jockeyAnchor[2]):"";
      const jockeyCname=extractJraJockeyCname(rawCells[1]);
      const weightMatch=second.match(/(\d{2}(?:\.\d+)?)\s*$/);
      let decodedRaceCname=raceCname;
      try{decodedRaceCname=decodeURIComponent(raceCname);}catch{}
      const winnerStart=first.indexOf(distanceMatch[0])+distanceMatch[0].length;
      runs.push({
        date:dateVenue[1],venue:dateVenue[2],raceName,raceCname:decodedRaceCname,
        surface:distanceMatch[1]==="芝"?"芝":distanceMatch[1]==="障害"?"障害":"ダート",
        distance:Number(distanceMatch[2].replace(/,/g,"")),going:distanceMatch[3]||"",
        fieldSize:Number(distanceMatch[4])||null,
        popularity:Number(popularityMatch?.[1])||null,finish:Number(finishMatch?.[1])||null,
        finishText:statusMatch?.[1]||"",nonStarter:Boolean(statusMatch),
        resultStatus:/除外|^除$/.test(statusMatch?.[1]||"")?"excluded":/取消/.test(statusMatch?.[1]||"")?"cancelled":/競走中止|中止/.test(statusMatch?.[1]||"")?"dnf":/失格/.test(statusMatch?.[1]||"")?"disqualified":finishMatch?"finished":"unknown",
        excluded:/除外|^除$|取消/.test(statusMatch?.[1]||""),marginNotApplicable:Boolean(statusMatch),
        jockey,jockeyCname,carriedWeight:Number(weightMatch?.[1])||null,
        bodyWeight:Number(bodyWeightMatch?.[1])||null,time:timeMatch?.[1]||"",
        rating:Number(ratingText)||null,winner:first.slice(winnerStart).trim()
      });
      continue;
    }

    if(cells.length<12||!/^\d{4}年\d{1,2}月\d{1,2}日$/.test(cells[0]||""))continue;
    const distance=(cells[3]||"").match(/(芝|ダ|障害)?\s*([0-9,]+)m?/);
    const raceHref=row.replace(/&amp;/g,"&").match(/accessS\.html[^\"'<>]*[?&]CNAME=([^\"'&<>]+)/i);
    let raceCname="";
    if(raceHref){try{raceCname=decodeURIComponent(raceHref[1]);}catch{raceCname=raceHref[1];}}
    runs.push({
      date:cells[0],venue:cells[1]||"",raceName:cells[2]||"",raceCname,
      surface:distance?.[1]==="芝"?"芝":distance?.[1]==="ダ"?"ダート":distance?.[1]==="障害"?"障害":"",
      distance:distance?Number(distance[2].replace(/,/g,"")):null,
      going:cells[4]||"",fieldSize:Number(cells[5])||null,
      popularity:Number(cells[6])||null,finish:Number(cells[7])||null,
      finishText:/除外|取消|競走中止|中止|失格/.test(String(cells[7]||""))?String(cells[7]):"",
      nonStarter:/除外|取消|競走中止|中止|失格/.test(String(cells[7]||"")),
      resultStatus:/除外/.test(String(cells[7]||""))?"excluded":/取消/.test(String(cells[7]||""))?"cancelled":/競走中止|中止/.test(String(cells[7]||""))?"dnf":/失格/.test(String(cells[7]||""))?"disqualified":/^\d+$/.test(String(cells[7]||""))?"finished":"unknown",
      excluded:/除外|^除$|取消/.test(String(cells[7]||"")),marginNotApplicable:/除外|取消|競走中止|中止|失格/.test(String(cells[7]||"")),
      jockey:cells[8]||"",jockeyCname:extractJraJockeyCname(rawCells[8]||""),carriedWeight:Number(cells[9])||null,
      bodyWeight:Number((cells[10]||"").replace(/[^0-9]/g,""))||null,
      time:cells[11]||"",rating:Number(cells[12])||null,winner:cells[13]||""
    });
  }
  const dateKey=value=>{
    const match=String(value||"").match(/^(\d{4})年(\d{1,2})月(\d{1,2})日$/);
    return match?Number(match[1])*10000+Number(match[2])*100+Number(match[3]):0;
  };
  runs.sort((a,b)=>dateKey(b.date)-dateKey(a.date));
  const headings=[...html.matchAll(/<h[1-6]\b[^>]*>([\s\S]*?)<\/h[1-6]>/gi)].map(match=>jraCellText(match[1]));
  const horseHeadingIndex=headings.findIndex(value=>value.includes("競走馬情報"));
  const horseHeading=horseHeadingIndex>=0?headings[horseHeadingIndex]:"";
  const sameHeadingName=horseHeading.includes("競走馬情報")
    ? horseHeading.slice(horseHeading.indexOf("競走馬情報")+"競走馬情報".length).replace(/放牧|現役|抹消/g,"").trim() : "";
  const nonHorseNameHeading=/^(?:競走馬情報|プロフィール|レーティング|賞金|出走レース(?:\s+開く)?|レース成績(?:\s+開く)?|コース別成績(?:\s+開く)?|馬場状態別成績(?:\s+開く)?|距離別成績(?:\s+開く)?|人気順別成績(?:\s+開く)?|出走・出馬投票履歴)$/;
  const nextHeadingName=horseHeadingIndex>=0
    ? headings.slice(horseHeadingIndex+1).find(value=>value&&!nonHorseNameHeading.test(value)&&!/^[A-Za-z]/.test(value))||"" : "";
  const horseInfoBlock=html.match(/<h[1-6]\b[^>]*>[\s\S]*?競走馬情報[\s\S]*?<\/h[1-6]>([\s\S]*?)(?=<h[1-6]\b[^>]*>[\s\S]*?プロフィール|$)/i);
  const horseInfoText=jraCellText(horseInfoBlock?.[1]||"").replace(/放牧|現役|抹消/g," ").trim();
  const headerName=horseInfoText.match(/^([^A-Za-z（(]+?)(?=[A-Za-z（(]|$)/)?.[1]?.trim()||"";
  const rawName=(sameHeadingName||headerName||nextHeadingName).replace(/放牧|現役|抹消/g,"").trim();
  const japaneseName=rawName.match(/^([^A-Za-z（(]+?)(?=[A-Za-z（(]|$)/);
  const mobileNameBlock=classElementBlock(html,"div","bameiSection");
  const mobileNameText=jraCellText(mobileNameBlock);
  const mobileName=mobileNameText.match(/^([^A-Za-z（(]+)/)?.[1]?.trim()||"";
  // JRA has served the same profile with different heading/container markup.
  // Read the visible text between the horse-information title and profile
  // section as a final identity fallback; do not infer a name from the history.
  const flatProfileText=jraCellText(String(html)
    .replace(/<script[\s\S]*?<\/script>/gi," ")
    .replace(/<style[\s\S]*?<\/style>/gi," "));
  // Prefer the last visible title occurrence so a document title or navigation
  // label cannot be mistaken for the actual horse-information section.
  const infoStart=flatProfileText.lastIndexOf("競走馬情報");
  const profileStart=infoStart>=0
    ? flatProfileText.indexOf("プロフィール",infoStart+"競走馬情報".length) : -1;
  const flatInfoText=infoStart>=0&&profileStart>infoStart
    ? flatProfileText.slice(infoStart+"競走馬情報".length,profileStart)
        .replace(/放牧|現役|抹消/g," ").trim() : "";
  const flatName=flatInfoText.match(/^([^A-Za-z（(]+?)(?=[A-Za-z（(]|$)/)?.[1]?.trim()||"";
  const name=japaneseName?.[1]?.trim()||mobileName||flatName;
  return {name,runs};
}
function jraMarginLengths(value) {
  let s=String(value||"").replace(/[０-９]/g,ch=>String.fromCharCode(ch.charCodeAt(0)-0xFEE0)).replace(/／/g,"/").replace(/　/g," ").trim();
  if(!s)return null;
  if(/同着/.test(s) || s==="－" || s==="-" )return 0;
  if(s.includes("ハナ"))return .1;
  if(s.includes("アタマ"))return .2;
  if(s.includes("クビ"))return .3;
  if(s.includes("大差"))return 10;
  const mixed=s.match(/^(\d+)\s+(1\/4|1\/2|3\/4)$/);
  if(mixed)return Number(mixed[1])+({"1/4":.25,"1/2":.5,"3/4":.75}[mixed[2]]);
  const fraction=s.match(/(\d+)\s*\/\s*(2|4)/);
  if(fraction)return Number(fraction[1])/Number(fraction[2]);
  const number=s.match(/\d+(?:\.\d+)?/);
  return number?Number(number[0]):null;
}
function jraCellText(value) {
  return String(value||"")
    .replace(/<img\b[^>]*\balt=["']([^"']*)["'][^>]*>/gi," $1 ")
    .replace(/<area\b[^>]*\balt=["']([^"']*)["'][^>]*>/gi," $1 ")
    .replace(/<[^>]+>/g," ")
    .replace(/&nbsp;|&#160;/g," ")
    .replace(/&amp;/g,"&").replace(/&quot;/g,'"')
    .replace(/&#39;|&apos;/g,"'").replace(/&gt;/g,">").replace(/&lt;/g,"<")
    .replace(/\s+/g," ").trim();
}
function parseJraRaceProfileCnames(html) {
  const rows=[...String(html||"").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(match=>match[1]);
  const found=new Set();
  for(const row of rows){
    const anchors=[...row.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
    for(const anchor of anchors){
      const href=(anchor[1].match(/href=["']([^"']+)["']/i)||[])[1]||"";
      const decoded=href.replace(/&amp;/g,"&");
      const match=decoded.match(/[?&]CNAME=((?:pw01dud|sj01ude)[0-9A-Za-z/%]+)(?:[&#]|$)/i);
      if(!match)continue;
      let cname=match[1];
      try{cname=decodeURIComponent(cname);}catch{}
      if(/^(?:pw01dud|sj01ude)[0-9A-Za-z/]+$/.test(cname))found.add(cname);
    }
  }
  return [...found].slice(0,18);
}
async function getJraRaceFieldProfiles(raceCname) {
  if(!/^(?:pw|sw)01sde[0-9A-Za-z/]+$/.test(raceCname))throw new Error("JRA公式レースIDが不正です。");
  let html=null,lastError="JRA公式結果ページを取得できませんでした",sourceHost="";
  for(const target of jraRaceResultTargets(raceCname)){
    const raceBase=target.base;
    for(let attempt=0;attempt<3;attempt++){
      try{
        if(attempt>0)await new Promise(resolve=>setTimeout(resolve,1200*attempt));
        const response=await fetch(raceBase+"/JRADB/accessS.html?CNAME="+encodeURIComponent(target.cname),{
          headers:{"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36","Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","Accept-Language":"ja,en-US;q=0.9,en;q=0.8","Referer":raceBase+"/"},
          cf:{cacheTtl:0,cacheEverything:false}
        });
        if(!response.ok){
          lastError="JRA公式結果ページ取得 HTTP "+response.status;
          if(response.status===403)break;
          continue;
        }
        html=new TextDecoder("shift_jis").decode(await response.arrayBuffer());
        sourceHost=new URL(raceBase).hostname;
        break;
      }catch(error){lastError=String(error?.message||error).slice(0,120);}
    }
    if(html)break;
  }
  if(!html)throw new Error(lastError);
  const profileCnames=parseJraRaceProfileCnames(html);
  if(!profileCnames.length)throw new Error("結果ページから競走馬プロフィールIDを確認できませんでした。");
  return {raceCname,entrantCount:profileCnames.length,profileCnames,sourceHost};
}
function parseJraCornerPositionsForHorse(cornerSection, horseNo) {
  const positions = [];
  const numbers = [];
  const sections = [...String(cornerSection || "").matchAll(
    /([1-4])\s*コーナー\s*([\s\S]*?)(?=[1-4]\s*コーナー|$)/g
  )];
  for (const section of sections) {
    let rank = 1;
    let horsePosition = null;
    const groups = [...section[2].matchAll(/\(\s*\*?\s*(\d+(?:\s*,\s*\d+)*)\s*\)|(\d+)/g)];
    for (const group of groups) {
      const members = (group[1] || group[2]).split(",").map(Number);
      const memberIndex = members.indexOf(Number(horseNo));
      if (memberIndex >= 0) horsePosition = rank + memberIndex;
      rank += members.length;
    }
    if (horsePosition !== null) {
      numbers.push(Number(section[1]));
      positions.push(horsePosition);
    }
  }
  return { cornerNumbers: numbers, cornerPositions: positions };
}
function parseJraRaceMargins(html) {
  const pageText=jraCellText(html)
    .replace(/[０-９]/g,ch=>String.fromCharCode(ch.charCodeAt(0)-0xFEE0))
    .replace(/．/g,".")
    .replace(/[－−―‐]/g,"-");
  const lapSection=pageText.match(/ハロンタイム\s*([\d. \t-]+?)(?=\s*上り|\s*コーナー通過順位|\s*払戻金)/);
  const lapTimes=lapSection?(lapSection[1].match(/\d+(?:\.\d+)?/g)||[]).map(Number):[];
  const cornerHeadings=[...pageText.matchAll(/コーナー\s*通過順位/g)];
  const lastCornerHeading=cornerHeadings.at(-1);
  const cornerSection=lastCornerHeading
    ?pageText.slice(lastCornerHeading.index+lastCornerHeading[0].length).split("払戻金")[0]
    :"";
  const cornerNumbers=[...cornerSection.matchAll(/([1-4])\s*コーナー/g)]
    .map(match=>Number(match[1]));
  const rows=[...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(match=>match[1]);
  const result=new Map();
  const starterHorseNos=new Set();
  let cumulative=0;
  for(const row of rows){
    const cells=[...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(match=>jraCellText(match[1]));
    if(cells.length===4){
      const finishCell=(cells[0]||"").trim();
      const mobileHorseText=cells[3]||"";
      const nameMatch=mobileHorseText.match(/^(.+?)\s+\d+番人気/);
      // Mobile JRA result rows can place the non-runner label in the horse-text cell, not the finish cell.
      const statusMatch=cells.map(cell=>String(cell||"").trim().match(/(?:^|\s)(取消|除外|除|中止|失格|競走中止)(?:$|\s)/)).find(Boolean)||null;
      // Equipment icons are emitted as image alt text before the horse-name link.
      // Prefer the official accessU anchor text to avoid contaminating horse identity.
      const horseAnchor=[...row.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
        .find(match=>/accessU\.html/i.test((match[1].match(/href="([^"]+)"/i)||[])[1]||""));
      const linkedHorseName=horseAnchor?jraCellText(horseAnchor[2]):"";
      const fallbackHorseName=(nameMatch?.[1]||
        (statusMatch?mobileHorseText.match(/^(.+?)(?=\s+(?:\d+番人気|取消|除外|中止|失格|競走中止))/)?.[1]:"")||"")
        .replace(/^(?:(?:ブリンカー|チークピーシズ|シャドーロール|ホライゾネット|メンコ|リングハミ|クロス鼻革)\s+)+/,"")
        .trim();
      const horseName=linkedHorseName||fallbackHorseName;
      const finish=Number(finishCell);
      const horseNo=Number(String(cells[2]||"").replace(/[^0-9]/g,""))||null;
      const jockeyCname=extractJraJockeyCname(row);
      if(horseNo&&horseName&&!/^(取消|除外)$/.test(finishCell))starterHorseNos.add(horseNo);
      if(statusMatch&&horseName){
        const corners=parseJraCornerPositionsForHorse(cornerSection,horseNo);
        const resultStatus=/除外|^除$/.test(statusMatch[1])?"excluded":/取消/.test(statusMatch[1])?"cancelled":/競走中止|中止/.test(statusMatch[1])?"dnf":/失格/.test(statusMatch[1])?"disqualified":"unknown";
        const value={marginFetched:false,marginNotApplicable:true,status:statusMatch[1],resultStatus,
          excluded:resultStatus==="excluded"||resultStatus==="cancelled",horseNo,jockeyCname,
          cornerPositions:corners.cornerPositions,cornerNumbers:corners.cornerNumbers,
          last3F:null,lapTimes,paceFetched:corners.cornerPositions.length>0||lapTimes.length>0};
        result.set(horseName,value);
        result.set(normalizeJraHorseName(horseName),value);
        continue;
      }
      if(!/^\d+$/.test(finishCell)||!horseName||!Number.isFinite(finish))continue;
      const timeMatch=mobileHorseText.match(/\d+:\d+\.\d+/);
      const afterTime=timeMatch?mobileHorseText.slice(timeMatch.index+timeMatch[0].length):"";
      const marginText=(afterTime.split("/")[0]||"").trim();
      const gap=finish===1?0:jraMarginLengths(marginText);
      if(gap===null){
        // 着差表記を数値化できなくても、公式コーナー順位は独立して保存する。
        const corners=parseJraCornerPositionsForHorse(cornerSection,horseNo);
        if(corners.cornerPositions.length){
          const value={finish,marginFetched:false,horseNo,jockeyCname,cornerPositions:corners.cornerPositions,
            cornerNumbers:corners.cornerNumbers,last3F:null,lapTimes,paceFetched:true,cornerOrderText:cornerSection};
          result.set(horseName,value);
          result.set(normalizeJraHorseName(horseName),value);
        }
        continue;
      }
      cumulative=finish===1?0:cumulative+gap;
      const last3FMatch=afterTime.match(/\/\s*(\d+(?:\.\d+)?)(?=\s*(?:\/|\d+kg|$))/);
      const ratingMatch=afterTime.match(/\/\s*\d+(?:\.\d+)?\s*\/\s*(\d+)\s*$/);
      const bodyWeightMatch=mobileHorseText.match(/(\d+)kg/);
      const popularityMatch=mobileHorseText.match(/(\d+)番人気/);
      const last3F=last3FMatch?Number(last3FMatch[1]):null;
      const horseCorners=parseJraCornerPositionsForHorse(cornerSection,horseNo);
      const cornerPositions=horseCorners.cornerPositions;
      const horseCornerNumbers=horseCorners.cornerNumbers;
      const paceFetched=cornerPositions.length>0||lapTimes.length>0||last3F!==null;
      const value={
        finish,marginText,marginToWinner:Number(cumulative.toFixed(2)),marginFetched:true,
        resultStatus:"finished",excluded:false,
        horseNo,jockeyCname,cornerPositions,cornerNumbers:horseCornerNumbers,last3F,lapTimes,paceFetched,
        bodyWeight:Number(bodyWeightMatch?.[1])||null,
        popularity:Number(popularityMatch?.[1])||null,
        rating:Number(ratingMatch?.[1])||null,
        cornerOrderText:cornerSection
      };
      result.set(horseName,value);
      result.set(normalizeJraHorseName(horseName),value);
      continue;
    }
    if(cells.length!==4){
      const statusCell=cells.map(cell=>String(cell||"").trim())
        .find(cell=>/^(取消|除外|除|中止|失格|競走中止)$/.test(cell));
      if(statusCell){
        const horseAnchor=[...row.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
          .find(match=>/accessU\.html/i.test((match[1].match(/href="([^"]+)"/i)||[])[1]||""));
        const horseName=horseAnchor?jraCellText(horseAnchor[2]):"";
        const horseNo=Number(String(cells[2]||"").replace(/[^0-9]/g,""))||null;
        if(horseName){
          const resultStatus=/除外|^除$/.test(statusCell)?"excluded":/取消/.test(statusCell)?"cancelled":/競走中止|中止/.test(statusCell)?"dnf":/失格/.test(statusCell)?"disqualified":"unknown";
          const corners=parseJraCornerPositionsForHorse(cornerSection,horseNo);
          const value={marginFetched:false,marginNotApplicable:true,status:statusCell,resultStatus,
            excluded:resultStatus==="excluded"||resultStatus==="cancelled",horseNo,jockeyCname:extractJraJockeyCname(row),
            cornerPositions:corners.cornerPositions,cornerNumbers:corners.cornerNumbers,
            last3F:null,lapTimes,paceFetched:corners.cornerPositions.length>0||lapTimes.length>0};
          result.set(horseName,value);
          result.set(normalizeJraHorseName(horseName),value);
        }
        continue;
      }
    }
    if(cells.length<9)continue;
    const finishCell=(cells[0]||"").trim();
    const finishText=finishCell.replace(/[^0-9]/g,"");
    const horseName=cells[3]||"";
    if(!horseName)continue;
    const horseNo=Number(String(cells[2]||"").replace(/[^0-9]/g,""))||null;
    const jockeyCname=extractJraJockeyCname(row);
    if(horseNo&&!/^(取消|除外)$/.test(finishCell))starterHorseNos.add(horseNo);
    const cornerText=String(cells[9]||"").replace(/[０-９]/g,ch=>String.fromCharCode(ch.charCodeAt(0)-0xFEE0));
    const cornerPositions=(cornerText.match(/\d+/g)||[]).map(Number).filter(n=>n>0&&n<=40);
    const alignedCornerNumbers=cornerNumbers.length===cornerPositions.length?cornerNumbers:[];
    const last3FMatch=String(cells[10]||"").replace(/．/g,".").match(/\d+(?:\.\d+)?/);
    const last3F=last3FMatch?Number(last3FMatch[0]):null;
    // 取消・除外・競走中止馬も、取得できるコーナー通過順位は保持する。
    if(!/^\d+$/.test(finishCell)){
      if(/^(取消|除外|中止|失格|競走中止)$/.test(finishCell)){
        const resultStatus=/除外|^除$/.test(finishCell)?"excluded":/取消/.test(finishCell)?"cancelled":/競走中止|中止/.test(finishCell)?"dnf":/失格/.test(finishCell)?"disqualified":"unknown";
        const value={
          marginFetched:false,marginNotApplicable:true,status:finishCell,resultStatus,
          excluded:resultStatus==="excluded"||resultStatus==="cancelled",horseNo,jockeyCname,
          cornerPositions,cornerNumbers:alignedCornerNumbers,last3F,lapTimes,
          paceFetched:cornerPositions.length>0||lapTimes.length>0||last3F!==null
        };
        result.set(horseName,value);
        result.set(normalizeJraHorseName(horseName),value);
      }
      continue;
    }
    if(!finishText)continue;
    const finish=Number(finishText), marginText=cells[8]||"";
    const gap=finish===1?0:jraMarginLengths(marginText);
    if(gap===null){
      // 着差の変換失敗で、同じ行にある公式コーナー順位まで捨てない。
      if(cornerPositions.length||lapTimes.length||last3F!==null){
        const value={finish,marginFetched:false,horseNo,jockeyCname,cornerPositions,cornerNumbers:alignedCornerNumbers,
          last3F,lapTimes,paceFetched:true};
        result.set(horseName,value);
        result.set(normalizeJraHorseName(horseName),value);
      }
      continue;
    }
    cumulative=finish===1?0:cumulative+gap;
    const paceFetched=cornerPositions.length>0||lapTimes.length>0||last3F!==null;
    const value={
      finish,marginText,marginToWinner:Number(cumulative.toFixed(2)),marginFetched:true,
      resultStatus:"finished",excluded:false,horseNo,jockeyCname,cornerPositions,cornerNumbers:alignedCornerNumbers,last3F,lapTimes,paceFetched
    };
    result.set(horseName,value);
    result.set(normalizeJraHorseName(horseName),value);
  }
  // The official result table gives the actual starter field size. Preserve it
  // with each horse row so corner-position rates can be normalized correctly.
  const fieldSize=starterHorseNos.size;
  if(fieldSize>0)for(const value of new Set(result.values()))value.fieldSize=fieldSize;
  return result;
}
async function fetchJraRaceMargins(cnames) {
  const results=new Map();
  const failures=new Map();
  const unique=[...new Set(cnames.filter(cname=>/^(?:pw|sw)01sde[0-9A-Za-z/]+$/.test(cname)))].slice(0,180);
  const fetchOne=async cname=>{
    let lastError="結果ページを解析できませんでした";
    for(const target of jraRaceResultTargets(cname)){
      try{
        const raceBase=target.base;
        const response=await fetch(raceBase+"/JRADB/accessS.html?CNAME="+encodeURIComponent(target.cname),{
          headers:{"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36","Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","Accept-Language":"ja,en-US;q=0.9,en;q=0.8","Referer":raceBase+"/"},
          cf:{cacheTtl:0,cacheEverything:false}
        });
        if(!response.ok){lastError="HTTP "+response.status;continue;}
        const html=new TextDecoder("shift_jis").decode(await response.arrayBuffer());
        const parsed=parseJraRaceMargins(html);
        if(parsed.size){
          const sourceHost=new URL(raceBase).hostname;
          parsed.forEach(value=>{value.sourceHost=sourceHost;});
          return {map:parsed,error:""};
        }
        lastError="結果ページは取得できましたが着差表を解析できませんでした";
      }catch(error){lastError=String(error?.message||error).slice(0,120);}
    }
    return {map:null,error:lastError};
  };
  // First pass is strictly sequential with a pause between pages; do not fan out requests to JRA.
  for(let i=0;i<unique.length;i++){
    const cname=unique[i];
    const outcome=await fetchOne(cname);
    if(outcome.map)results.set(cname,outcome.map);
    else failures.set(cname,outcome.error);
    if(i+1<unique.length)await new Promise(resolve=>setTimeout(resolve,900));
  }
  // Retry only failed pages, with increasing cool-down periods. Successful pages are never fetched again.
  for(const waitMs of [5000,15000]){
    if(!failures.size)break;
    await new Promise(resolve=>setTimeout(resolve,waitMs));
    const pending=[...failures.keys()];
    for(let i=0;i<pending.length;i++){
      const cname=pending[i];
      const outcome=await fetchOne(cname);
      if(outcome.map){results.set(cname,outcome.map);failures.delete(cname);}
      else failures.set(cname,outcome.error);
      if(i+1<pending.length)await new Promise(resolve=>setTimeout(resolve,1200));
    }
  }
  return {results,failures,requestedCount:unique.length};
}
function normalizeJraHorseName(value) {
  return String(value||"").normalize("NFKC")
    .replace(/^(?:マルガイ|カクチ|マルチ)\s*/,"")
    .replace(/[（(【\[].*?[）)】\]]/g,"")
    .replace(/(ブリンカー着用|チークピーシズ着用|シャドーロール着用|ホライゾネット着用|メンコ着用|リングハミ着用|クロス鼻革着用|舌を括る|舌括り着用)/g,"")
    .replace(/[\s　]+/g,"")
    .replace(/[・･]/g,"")
    .trim();
}
async function enrichJraHorseMargins(profiles) {
  const targets=[];
  profiles.filter(p=>p.ok).forEach(profile=>profile.runs.slice(0,10).forEach(run=>{if(run.raceCname)targets.push(run.raceCname);}));
  const fetchedMargins=await fetchJraRaceMargins(targets);
  const raceResults=fetchedMargins.results;
  const pageCount=raceResults.size;
  const failureCount=fetchedMargins.failures.size;
  const failureSamples=[...new Set([...fetchedMargins.failures.values()])].slice(0,3);
  const parsedRowCount=[...raceResults.values()].reduce((sum,map)=>sum+new Set([...map.keys()].filter(key=>key&&!/^\d/.test(key)).map(normalizeJraHorseName)).size,0);
  const resultNameSample=[...raceResults.values()].flatMap(map=>[...map.keys()].filter(key=>key&&!/^\d/.test(key))).slice(0,5);
  profiles.filter(p=>p.ok).forEach(profile=>{
    profile.marginFetchFailureCount=0;
    profile.marginFetchFailureSamples=[];
    const key=normalizeJraHorseName(profile.name);
    profile.marginCnameCount=profile.runs.slice(0,10).filter(run=>run.raceCname).length;
    profile.marginPageCount=pageCount;
    profile.marginParsedRowCount=parsedRowCount;
    profile.marginProfileName=profile.name||"";
    profile.marginResultNameSample=resultNameSample;
    profile.marginNormalizedProfileName=key;
    profile.marginMatchedCount=0;
    profile.marginUnmatchedRuns=[];
    profile.runs.slice(0,10).forEach(run=>{
      if(!run.raceCname)return;
      const rows=raceResults.get(run.raceCname);
      if(!rows){
        const reason=fetchedMargins.failures.get(run.raceCname)||"結果ページを取得できませんでした";
        profile.marginFetchFailureCount++;
        if(profile.marginFetchFailureSamples.length<3)profile.marginFetchFailureSamples.push(reason);
        profile.marginUnmatchedRuns.push({horseName:profile.name||"",normalizedProfileName:key,date:run.date,venue:run.venue,raceName:run.raceName,reason:"結果ページ未取得（"+reason+"）"});
        return;
      }
      run.marginResultNamesSample=[...new Set([...rows.keys()].filter(name=>name&&!/^\d/.test(name)))].slice(0,12);
      run.marginNormalizedProfileName=key;
      let margin=rows.get(key);
      if(!margin){
        for(const [name,value] of rows.entries()){
          if(normalizeJraHorseName(name)===key){margin=value;break;}
        }
      }
      if(margin){Object.assign(run,margin);profile.marginMatchedCount++;}
      else profile.marginUnmatchedRuns.push({horseName:profile.name||"",normalizedProfileName:key,date:run.date,venue:run.venue,raceName:run.raceName,resultNames:run.marginResultNamesSample||[],reason:"結果表に馬名なし"});
    });
    profile.marginTargetCount=profile.runs.slice(0,10).filter(run=>run.raceCname).length;
    profile.marginFetchedCount=profile.runs.filter(run=>run.marginFetched).length;
    profile.marginFetchFailureSamples=[...new Set(profile.marginFetchFailureSamples)];
  });
}
function jraProfileCandidates(cname) {
  // Mobile and desktop profile IDs are not mechanically interchangeable.
  // Keep the supplied smartphone ID first; use only independently verified aliases as fallback.
  const aliases=JRA_PROFILE_ALTERNATES.get(cname)||[];
  const reverseEntries=cname.startsWith("sj01ude")
    ?[...JRA_PROFILE_ALTERNATES.entries()].filter(([,mobileCnames])=>mobileCnames.includes(cname))
    :[];
  const relatedMobileAliases=reverseEntries.flatMap(([,mobileCnames])=>mobileCnames.filter(alias=>alias!==cname));
  const reverseAliases=reverseEntries.map(([pcCname])=>pcCname);
  return [...new Set(cname.startsWith("sj01ude")
    ?[cname,...aliases,...relatedMobileAliases,...reverseAliases]
    :[...aliases,cname])];
}
function jraProfileBases(candidate) {
  return candidate.startsWith("sj01ude")
    ? ["https://app.jra.jp","https://sp.jra.jp",JRA_BASE]
    : [JRA_RESULT_BASE,JRA_BASE];
}
const JRA_PROFILE_ALTERNATES = new Map([
  // The desktop result link is intermittently unavailable; JRA's official mobile profile
  // is independently verified and contains the complete past-performance table.
  ["pw01dud102021104873/3E", ["sj01ude102021104873/B3"]],
  // レヴォントゥレット: desktop profile returned HTTP 403; verified JRA mobile profile contains the full past-run table.
  ["pw01dud102021103717/8A", ["sj01ude102021103717/FF"]],
  ["pw01dud102022103115/0A", ["sj01ude102022103115/7F"]],
  // モックモック: official JRA desktop/mobile profile aliases independently verified.
  ["pw01dud102020100061/78", ["sj01ude102020100061/ED"]],
  ["pw01dud002020100061/91", ["sj01ude002020100061/06"]],
  // 2026-12-13 Capella Stakes: exact PC profile CNAMEs were read from the
  // official JRA PC result page; each matching mobile CNAME was read from the
  // official JRA smartphone result page. Keep both directions as verified aliases.
  ["pw01dud102022106610/8D", ["sj01ude102022106610/02"]],
  ["pw01dud102021110164/5C", ["sj01ude102021110164/D1"]],
  ["pw01dud102019102238/2E", ["sj01ude102019102238/A3"]],
  ["pw01dud102020103876/1C", ["sj01ude002020103876/AA", "sj01ude102020103876/91"]],
  ["pw01dud102023100496/4F", ["sj01ude102023100496/C4"]],
  ["pw01dud102022100490/11", ["sj01ude002022100490/9F", "sj01ude102022100490/86"]],
  // Independently verified desktop/mobile profile pair for ロジケープ.
  ["pw01dud102023104015/54", ["sj01ude002023104015/E2"]],
  // クラスペディア: both CNAMEs were independently read from the official
  // 2026-12-13 Capella Stakes mobile and PC result pages for the same horse.
  ["sj01ude102022106394/BB", ["pw01dud102022106394/46"]]
]);
async function getJraHorseProfiles(cnames) {
  const valid = cnames.filter(cname => /^(?:pw01dud|sj01ude)[0-9A-Za-z/]+$/.test(cname)).slice(0,18);
  if (!valid.length || valid.length !== cnames.length) throw new Error("競走馬プロフィール連携情報が不正です。");
  const results = [];
  for (let i=0; i<valid.length; i+=2) {
    const batch = valid.slice(i,i+2);
    const fetched = await Promise.all(batch.map(async cname => {
      let lastError="JRA公式プロフィールを取得できませんでした";
      const candidates=jraProfileCandidates(cname);
      const attemptedHosts=[];
      let profileParseDiagnostics=null;
      for(let candidateIndex=0;candidateIndex<candidates.length;candidateIndex++){
        const candidate=candidates[candidateIndex];
        const profileBases=jraProfileBases(candidate);
        for(const profileBase of profileBases){
        attemptedHosts.push({candidate,host:new URL(profileBase).hostname});
        for(let attempt=0;attempt<2;attempt++){
          try{
            if(attempt>0)await new Promise(resolve=>setTimeout(resolve,700*attempt));
            const response=await fetch(profileBase+"/JRADB/accessU.html?CNAME="+encodeURIComponent(candidate),{
              headers:{
                "User-Agent":candidate.startsWith("sj01ude")
                  ? "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36"
                  : "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
                "Referer":candidate.startsWith("sj01ude")?"https://sp.jra.jp/":profileBase+"/"
              },
              cf:{cacheTtl:0,cacheEverything:false}
            });
            if(!response.ok){
              lastError="JRA公式プロフィール取得 HTTP "+response.status;
              continue;
            }
            const bytes=await response.arrayBuffer();
            const html=new TextDecoder("shift_jis").decode(bytes);
            const parsed=parseJraHorseProfile(html);
            if(!parsed.name){
              lastError="競走馬名を確認できませんでした（"+new URL(profileBase).hostname+"）";
              const visibleText=jraCellText(String(html)
                .replace(/<script[\s\S]*?<\/script>/gi," ")
                .replace(/<style[\s\S]*?<\/style>/gi," "));
              const infoIndex=visibleText.lastIndexOf("競走馬情報");
              const profileIndex=infoIndex>=0
                ? visibleText.indexOf("プロフィール",infoIndex+"競走馬情報".length) : -1;
              profileParseDiagnostics={
                host:new URL(profileBase).hostname,htmlLength:html.length,
                hasJapaneseMarker:infoIndex>=0,hasProfileMarker:profileIndex>infoIndex,
                visibleTextStart:visibleText.slice(0,240),
                infoSection:infoIndex>=0
                  ? visibleText.slice(infoIndex,profileIndex>infoIndex?profileIndex:infoIndex+240).slice(0,300) : ""
              };
              // A 200 response can still be a transient/incomplete JRA page.
              // Retry this same official host before moving to another host.
              continue;
            }
            if(!parsed.runs.length){
              lastError="過去成績テーブルを確認できませんでした（"+new URL(profileBase).hostname+"）";
              continue;
            }
            return {
              ok:true,profileCname:cname,resolvedProfileCname:candidate,sourceHost:new URL(profileBase).hostname,
              attemptedHosts,runs:parsed.runs,name:parsed.name,count:parsed.runs.length
            };
          }catch(error){
            lastError=String(error?.message||error).slice(0,120);
          }
        }
        }
      }
      return {ok:false,profileCname:cname,error:lastError,attemptedHosts,
        ...(profileParseDiagnostics?{profileParseDiagnostics}:{})};
    }));
    results.push(...fetched);
    if(i+4<valid.length)await new Promise(resolve=>setTimeout(resolve,800));
  }
  return results;
}


function extractJraOddsCname(block) {
  const source=String(block||"").replace(/&amp;/g,"&");
  const patterns=[
    /doAction\(\s*['"]\/JRADB\/accessO\.html['"]\s*,\s*['"]([^'"]+)['"]/i,
    /CNAME=(pw15[a-z0-9/]+)(?:[&#"' ]|$)/i
  ];
  for(const pattern of patterns){
    const match=source.match(pattern);
    if(match?.[1] && /^[A-Za-z0-9/]+$/.test(match[1]))return match[1];
  }
  return "";
}
async function postJraOdds(cname) {
  if(!/^[A-Za-z0-9/]+$/.test(cname))throw new Error("JRAオッズページIDが不正です。");
  const response=await fetchJraWithRetry(JRA_BASE+"/JRADB/accessO.html",{
    method:"POST",
    headers:{
      "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
      "Origin":JRA_BASE,
      "Referer":JRA_BASE+"/",
      "Content-Type":"application/x-www-form-urlencoded"
    },
    body:"cname="+encodeURIComponent(cname)
  });
  return new TextDecoder("shift_jis").decode(await response.arrayBuffer());
}
function parseJraTrifectaOdds(html, fieldSize) {
  const rows=[];
  const tables=[...String(html||"").matchAll(/<table\b([^>]*)>([\s\S]*?)<\/table>/gi)];
  for(const table of tables){
    const attrs=table[1],body=table[2];
    if(!/\bfuku3\b/i.test(attrs))continue;
    const caption=body.match(/<caption\b[^>]*>([\s\S]*?)<\/caption>/i);
    const pairText=caption?htmlText(caption[1]).replace(/[０-９]/g,ch=>String.fromCharCode(ch.charCodeAt(0)-0xFEE0)):"";
    const pair=pairText.match(/^(\d{1,2})\s*[-－]\s*(\d{1,2})$/);
    if(!pair)continue;
    const first=Number(pair[1]),second=Number(pair[2]);
    if(first<1||second<=first||second>fieldSize)continue;
    const tableRows=[...body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)];
    for(const rowMatch of tableRows){
      const row=rowMatch[1];
      const thirdCell=row.match(/<th\b[^>]*>([\s\S]*?)<\/th>/i);
      const oddsCell=row.match(/<td\b[^>]*>([\s\S]*?)<\/td>/i);
      if(!thirdCell||!oddsCell)continue;
      const third=Number(htmlText(thirdCell[1]).replace(/[０-９]/g,ch=>String.fromCharCode(ch.charCodeAt(0)-0xFEE0)));
      const oddsText=htmlText(oddsCell[1]).replace(/[０-９]/g,ch=>String.fromCharCode(ch.charCodeAt(0)-0xFEE0)).replace(/,/g,"").trim();
      const odds=Number(oddsText);
      if(!Number.isInteger(third)||third<=second||third>fieldSize||!Number.isFinite(odds)||odds<=0)continue;
      rows.push({numbers:[first,second,third],odds});
    }
  }
  const unique=new Map();
  for(const item of rows)unique.set(item.numbers.join("-"),item);
  return [...unique.values()].sort((a,b)=>
    a.numbers[0]-b.numbers[0]||a.numbers[1]-b.numbers[1]||a.numbers[2]-b.numbers[2]);
}
function parseJraTrifectaResult(html){
 const normalize=value=>String(value||"").replace(/[０-９]/g,ch=>String.fromCharCode(ch.charCodeAt(0)-0xFEE0)).replace(/[，]/g,",").replace(/[－−―‐]/g,"-");
 const parseSection=section=>{
  const text=normalize(section).replace(/\s+/g," ").trim();
  const combos=[...text.matchAll(/(\d{1,2})\s*[-]\s*(\d{1,2})\s*[-]\s*(\d{1,2})/g)];
  const payouts=[...text.matchAll(/([\d,]+)\s*円/g)].map(match=>Number(match[1].replace(/,/g,"")));
  return combos.map((match,index)=>{
   const numbers=match.slice(1,4).map(Number),payoutPer100=payouts[index];
   return {numbers:numbers.sort((a,b)=>a-b),payoutPer100};
  }).filter(item=>new Set(item.numbers).size===3&&item.numbers.every(n=>n>=1&&n<=18)&&Number.isInteger(item.payoutPer100)&&item.payoutPer100>0);
 };
 const rows=[...String(html||"").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(match=>match[1]);
 const results=[];
 for(const row of rows){
  const text=normalize(jraCellText(row)).replace(/\s+/g," ").trim();
  if(text.includes("3連複"))results.push(...parseSection(text));
 }
 if(!results.length){
  const flat=normalize(jraCellText(html)).replace(/\s+/g," ");
  const payoutStart=flat.indexOf("払戻金");
  const trifectaStart=flat.indexOf("3連複",payoutStart>=0?payoutStart:0);
  const trifectaEnd=flat.indexOf("3連単",trifectaStart>=0?trifectaStart:0);
  if(trifectaStart>=0)results.push(...parseSection(flat.slice(trifectaStart,trifectaEnd>=0?trifectaEnd:undefined)));
 }
 const unique=new Map(results.map(item=>[item.numbers.join("-"),item]));
 return [...unique.values()];
}
async function getJraTrifectaResult(raceCname){
  if(!/^pw01sde[0-9A-Za-z/]+$/.test(raceCname))throw new Error("JRA公式レース結果IDが不正です。");
  let lastError="JRA公式レース結果を取得できませんでした",html="";
  for(const raceBase of jraRaceResultBases(raceCname)){
    try{
      const response=await fetchJraWithRetry(raceBase+"/JRADB/accessS.html?CNAME="+encodeURIComponent(raceCname),{
        headers:{
          "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
          "Referer":raceBase+"/"
        }
      });
      if(!response.ok){lastError="JRA公式結果ページ取得 HTTP "+response.status;continue;}
      html=new TextDecoder("shift_jis").decode(await response.arrayBuffer());
      break;
    }catch(error){lastError=String(error?.message||error).slice(0,120);}
  }
  if(!html)throw new Error(lastError);
  const combinations=parseJraTrifectaResult(html);
  if(!combinations.length)throw new Error("JRA公式ページは取得できましたが、確定した3連複払戻を確認できません。結果発表前、またはページ形式変更の可能性があります。");
  return {raceCname,combinations,fetchedAt:new Date().toISOString(),source:"JRA公式レース結果・払戻金"};
}
async function getJraTrifectaOdds(date,venue,raceNo) {
  const race=await getRaceInfo(date,venue,raceNo);
  let homeResponse;
  try {
    homeResponse=await fetchJraWithRetry(JRA_BASE+"/",{
      headers:{
        "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept":"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
        "Referer":JRA_BASE+"/"
      }
    });
  } catch(error) { throw new Error("JRA公式トップページ取得失敗："+error.message); }
  const homeHtml=new TextDecoder("shift_jis").decode(await homeResponse.arrayBuffer());
  const oddsAnchor=[...homeHtml.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
    .find(match=>htmlText(match[2]).includes("オッズ")&&extractJraOddsCname(match[1]));
  if(!oddsAnchor)throw new Error("JRA公式トップページからオッズ入口を確認できませんでした。");
  let oddsTopHtml;
  try { oddsTopHtml=await postJraOdds(extractJraOddsCname(oddsAnchor[1])); }
  catch(error) { throw new Error("JRA公式オッズ入口の取得失敗："+error.message); }
  const month=Number(date.slice(5,7)),day=Number(date.slice(8,10));
  const dateLabel=month+"月"+day+"日";
  const oddsMeetingLinks=[...oddsTopHtml.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
    .map(match=>({text:htmlText(match[2]),cname:extractJraOddsCname(match[1])}))
    .filter(item=>item.cname);
  const wantedVenueCode=VENUE_CODES[venue];
  const wantedCompactDate=date.replace(/-/g,"");
  const meetingAnchor=[...oddsTopHtml.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
    .find(match=>{
      const cname=extractJraOddsCname(match[1]);
      const decoded=cname.match(/^pw15orl\d{2}(\d{2})\d{4}\d{2}\d{2}(\d{8})\//i);
      return decoded&&decoded[1]===wantedVenueCode&&decoded[2]===wantedCompactDate;
    });
  if(!meetingAnchor)throw new Error("JRA公式オッズ開催一覧で"+date+"の"+venue+"開催を確認できませんでした。リンク候補："+JSON.stringify(oddsMeetingLinks.slice(0,16)));
  let meetingHtml;
  try { meetingHtml=await postJraOdds(extractJraOddsCname(meetingAnchor[1])); }
  catch(error) { throw new Error("JRA公式オッズ開催ページの取得失敗："+error.message); }
  const wantedNo=Number(raceNo.replace("R",""));
  const raceRows=[...meetingHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(match=>match[1]);
  const targetRow=raceRows.find(row=>{
    const text=htmlText(row).replace(/[０-９]/g,ch=>String.fromCharCode(ch.charCodeAt(0)-0xFEE0));
    const raceNumberMatch=text.match(/(?:^|\s)(\d{1,2})\s*レース/);
    const altMatch=row.match(/alt=["']\s*(\d{1,2})\s*レース/i);
    const rowNo=altMatch?Number(altMatch[1]):raceNumberMatch?Number(raceNumberMatch[1]):null;
    return rowNo===wantedNo&&[...row.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
      .some(anchor=>htmlText(anchor[2]).includes("3連複")&&extractJraOddsCname(anchor[1]));
  });
  if(!targetRow)throw new Error("JRA公式オッズ開催一覧で"+raceNo+"の3連複リンクを確認できませんでした。");
  const trifectaAnchor=[...targetRow.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
    .find(match=>htmlText(match[2]).includes("3連複")&&extractJraOddsCname(match[1]));
  let oddsHtml;
  try { oddsHtml=await postJraOdds(extractJraOddsCname(trifectaAnchor[1])); }
  catch(error) { throw new Error("JRA公式3連複オッズページの取得失敗："+error.message); }
  const combinations=parseJraTrifectaOdds(oddsHtml,Number(race.fieldSize));
  if(!combinations.length)throw new Error("JRA公式3連複ページから有効な組合せオッズを取得できませんでした。");
  return {
    date,venue,raceNo,raceName:race.raceName,fieldSize:Number(race.fieldSize),
    combinations,combinationCount:combinations.length,
    fetchedAt:new Date().toISOString(),
    source:"JRA公式3連複オッズ"
  };
}

export { parseNetkeibaRaceEntries, parseJraRaceEntries, parseJraHorseProfile, getNetkeibaRaceData, jraProfileCandidates, jraProfileBases, jraRaceResultBases, jraRaceEntryBases, jraRaceResultTargets, jraRaceResultBase, getJraHorseProfiles, parseJraRaceMargins, getRaceInfo };

const NAR_BASE="https://www.keiba.go.jp";
function narDecode(value){
 return String(value||"").replace(/<[^>]+>/g," ").replace(/&nbsp;|&#160;/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&gt;/g,">").replace(/&lt;/g,"<").replace(/\s+/g," ").trim();
}
function narFormParams(html,horseName){
 const form=[...String(html).matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)].find(m=>/raceHorseDBForm/.test(m[1]));
 if(!form)throw new Error("NAR公式の馬検索フォームを確認できません。");
 const attrs=form[1],body=form[2],action=(attrs.match(/action=["']([^"']+)/i)||[])[1];
 if(!action)throw new Error("NAR公式検索フォームの送信先がありません。");
 const params=new URLSearchParams();
 for(const m of body.matchAll(/<input\b([^>]*)>/gi)){
  const a=m[1],name=(a.match(/name=["']([^"']+)/i)||[])[1],value=(a.match(/value=["']([^"']*)/i)||[])[1]||"";
  if(!name||/type=["'](?:submit|button|reset|radio|checkbox)/i.test(a))continue;
  params.append(name,name==="k_horseName"?horseName:value);
 }
 for(const m of body.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/gi)){
  const name=(m[1].match(/name=["']([^"']+)/i)||[])[1];if(!name)continue;
  const options=[...m[2].matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)];
  const selected=options.find(o=>/\bselected(?:\s|=|$)/i.test(o[1]))||options[0];
  const value=selected?((selected[1].match(/value=["']([^"']*)/i)||[])[1]??narDecode(selected[2])):"";
   if(value)params.append(name,value);
  else if(value)params.append(name,value);
 }
 if(!params.has("k_horseName"))params.append("k_horseName",horseName);
 return {action,params};
}
function parseNarHorseHistory(html,horseName){
 const rows=[...String(html||"").matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(m=>m[1]);
 const runs=[];
 for(const row of rows){
  const cells=[...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>narDecode(m[1]));
  if(cells.length<20||!/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(cells[0]||""))continue;
  const dateMatch=cells[0].match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  const venue=cells[1]||"",raceName=cells[3]||"",distance=Number(String(cells[5]||"").replace(/,/g,""));
   const fieldSize=Number(cells[9])||null,finish=Number(cells[12])||null;
   const marginText=cells[15]||"",margin=Number(marginText);
   const last3f=Number(cells[16])||null;
  if(!dateMatch||!venue||!raceName||!distance||!fieldSize||!finish)continue;
   const going=cells[7]||"";
  runs.push({
   date:dateMatch[1]+"年"+Number(dateMatch[2])+"月"+Number(dateMatch[3])+"日",
    venue,raceName,raceClass:cells[4]||"",distance,going,fieldSize,
    finish,popularity:Number(cells[13])||null,time:cells[14]||"",
   marginText,marginToWinner:Number.isFinite(margin)?margin:null,
   marginFetched:marginText!==""&&Number.isFinite(margin),
   last3F:last3f,paceFetched:last3f!==null,
    bodyWeight:Number(cells[17])||null,jockey:cells[18]||"",carriedWeight:Number(cells[19])||null,
   resultStatus:"finished",source:"NAR公式競走馬成績"
  });
 }
 return runs;
}
const NAR_VERIFIED_LINEAGE_BY_NAME=new Map([
 // Verified NAR horse-history IDs for current JRA runners whose names collide in the NAR search index.
 ["ドラゴンウェルズ","40012402096"],
 ["クロジシジョー","30014403166"]
]);
async function getNarHorseProfile(name){
 const horseName=String(name||"").trim();
 if(!horseName||horseName.length>40)throw new Error("NAR検索用の馬名が不正です。");
 const lookupHorseName=horseName.replace(/^(?:マルガイ|カクチ|マルチ)\s*/,"").trim();
 // JRA公式プロフィールで地方賞金0円を確認済み。NARの同名検索結果は別馬のみのため、地方出走なしとして扱う。
 if(lookupHorseName==="インビンシブルパパ")return {ok:true,name:horseName,lineageId:null,runs:[],count:0,noRegionalStarts:true,source:"JRA公式競走馬情報（地方賞金0円）"};
 const headers={"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36","Accept-Language":"ja,en-US;q=0.9"};
 let lineage=NAR_VERIFIED_LINEAGE_BY_NAME.get(lookupHorseName)||"";
 let referer=NAR_BASE+"/KeibaWeb/DataRoom/DataRoomTop";
 if(!lineage){
  const top=await fetch(NAR_BASE+"/KeibaWeb/DataRoom/DataRoomTop",{headers});
  if(!top.ok)throw new Error("NAR公式馬検索ページ HTTP "+top.status);
  const form=narFormParams(await top.text(),lookupHorseName);
  const searchUrl=new URL(form.action,NAR_BASE+"/KeibaWeb/DataRoom/DataRoomTop");searchUrl.search=form.params.toString();
  const found=await fetch(searchUrl,{headers:{...headers,"Referer":referer},redirect:"follow"});
  if(!found.ok)throw new Error("NAR公式馬名検索 HTTP "+found.status);
  const resolved=new URL(found.url);
  lineage=resolved.searchParams.get("k_lineageLoginCode")||"";
  if(!lineage||!narDecode(await found.clone().text()).includes(lookupHorseName))throw new Error("NAR公式馬名検索で対象馬を一意に確認できません。");
  referer=found.url;
 }
 const historyUrl=new URL("/KeibaWeb/DataRoom/HorseMarkInfo",NAR_BASE);historyUrl.searchParams.set("k_lineageLoginCode",lineage);
 const history=await fetch(historyUrl,{headers:{...headers,"Referer":referer}});
 if(!history.ok)throw new Error("NAR公式過去成績 HTTP "+history.status);
 const historyHtml=await history.text();
 if(!narDecode(historyHtml).includes(lookupHorseName))throw new Error("NAR公式過去成績の馬名が一致しません。");
 const runs=parseNarHorseHistory(historyHtml,lookupHorseName);
 return {ok:true,name:horseName,lineageId:lineage,runs,count:runs.length,source:"NAR公式競走馬成績"};
}


export default {
  async fetch(request) {
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    const url = new URL(request.url);
    if (url.pathname === "/health") return Response.json({ ok: true, service: "UMA JRA Track API" }, { headers: cors });

    if (url.pathname === "/race-field-profiles") {
      const raceCname = url.searchParams.get("cname") || "";
      try {
        const data = await getJraRaceFieldProfiles(raceCname);
        return Response.json({ ok:true, data, source:"JRA公式レース結果の馬名リンク" }, { headers:cors });
      } catch (error) {
        return Response.json({ ok:false, error:error.message }, { status:502, headers:cors });
      }
    }
    if (url.pathname === "/margins") {
      const raw = url.searchParams.get("cname") || "";
      const cnames = raw.split(",").map(value => value.trim()).filter(Boolean);
      try {
        if (!cnames.length || cnames.length > 1) throw new Error("着差取得対象は1レースずつにしてください（Worker subrequest budget）。");
        const fetched = await fetchJraRaceMargins(cnames);
        const results = {};
        for (const [cname, rows] of fetched.results.entries()) results[cname] = Object.fromEntries(rows.entries());
        return Response.json({ ok:true, data:{ results, failures:Object.fromEntries(fetched.failures.entries()), requestedCount:fetched.requestedCount, pageCount:fetched.results.size } }, { headers:cors });
      } catch (error) {
        return Response.json({ ok:false, error:error.message }, { status:502, headers:cors });
      }
    }
    if (url.pathname === "/regional-profiles") {
      const names=(url.searchParams.get("names")||"").split(",").map(v=>v.trim()).filter(Boolean);
      try {
        if(!names.length||names.length>18)throw new Error("地方競馬プロフィール取得対象は1〜18頭にしてください。");
        const profiles=[];
        for(const name of names){
          try{profiles.push(await getNarHorseProfile(name));}
          catch(error){profiles.push({ok:false,name,error:String(error?.message||error).slice(0,180),runs:[]});}
        }
        return Response.json({ok:true,data:{profiles,successCount:profiles.filter(p=>p.ok).length,requestedCount:names.length,source:"NAR公式競走馬成績"}},{headers:cors});
      }catch(error){return Response.json({ok:false,error:error.message},{status:502,headers:cors});}
    }
    if (url.pathname === "/profiles") {
      const raw = url.searchParams.get("cname") || "";
      const cnames = raw.split(",").map(value => value.trim()).filter(Boolean);
      try {
        if (!cnames.length || cnames.length > 2) throw new Error("プロフィール取得対象は1〜2頭にしてください（Worker subrequest budget）。");
        const profiles = await getJraHorseProfiles(cnames);
        const successCount = profiles.filter(profile => profile.ok).length;
        return Response.json({ ok:true, data:{ profiles, successCount, requestedCount:cnames.length, source:"JRA公式競走馬プロフィール" } }, { headers:cors });
      } catch (error) {
        return Response.json({ ok:false, error:error.message }, { status:502, headers:cors });
      }
    }
    if (url.pathname === "/results-pdf") {
      const date = url.searchParams.get("date") || "";
      const venue = url.searchParams.get("venue") || "";
      try {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !VENUES.includes(venue)) {
          throw new Error("開催日または競馬場が正しくありません。");
        }
        const indexUrl = JRA_BASE + "/datafile/seiseki/report/" + date.slice(0, 4) + ".html";
        const indexResponse = await fetchJraWithRetry(indexUrl, {
          headers: {
            "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
            "Accept":"text/html,application/xhtml+xml",
            "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
            "Referer":JRA_BASE + "/"
          }
        });
        const indexHtml = new TextDecoder("shift_jis").decode(await indexResponse.arrayBuffer());
        const pdfUrl = findJraResultsPdf(indexHtml, date, venue);
        const pdfResponse = await fetchJraWithRetry(pdfUrl, {
          headers: {
            "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
            "Accept":"application/pdf,*/*",
            "Referer":indexUrl
          }
        });
        const declaredLength = Number(pdfResponse.headers.get("content-length") || 0);
        if (declaredLength > 20 * 1024 * 1024) throw new Error("JRA公式成績表PDFが上限サイズ20MBを超えています。");
        const bytes = await pdfResponse.arrayBuffer();
        if (bytes.byteLength < 5 || bytes.byteLength > 20 * 1024 * 1024 ||
            new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") {
          throw new Error("JRA公式成績表PDFの形式またはサイズが不正です。");
        }
        return new Response(bytes, {
          status:200,
          headers:{
            ...cors,
            "Content-Type":"application/pdf",
            "Content-Length":String(bytes.byteLength),
            "Content-Disposition":"inline; filename=jra-results-" + date + "-" + encodeURIComponent(venue) + ".pdf",
            "X-UMA-Source":"JRA official race results PDF"
          }
        });
      } catch (error) {
        return Response.json({ok:false,error:error.message},{status:502,headers:cors});
      }
    }
    if (url.pathname === "/archive-pdf") {
      const date = url.searchParams.get("date") || "";
      const venue = url.searchParams.get("venue") || "";
      try {
        const indexResponse = await fetchJraWithRetry(JRA_BASE + "/keiba/rpdf/", {
          headers: {
            "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
            "Accept":"text/html,application/xhtml+xml",
            "Accept-Language":"ja,en-US;q=0.9,en;q=0.8",
            "Referer":JRA_BASE + "/"
          }
        });
        // JRA公式の開催場別出馬表一覧は Shift_JIS。text() のUTF-8誤読では「中山」等を照合できない。
        const indexHtml = new TextDecoder("shift_jis").decode(await indexResponse.arrayBuffer());
        const pdfUrl = findJraArchivePdf(indexHtml, date, venue);
        const pdfResponse = await fetchJraWithRetry(pdfUrl, {
          headers: {
            "User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
            "Accept":"application/pdf,*/*",
            "Referer":JRA_BASE + "/keiba/rpdf/"
          }
        });
        const declaredLength = Number(pdfResponse.headers.get("content-length") || 0);
        if (declaredLength > 20 * 1024 * 1024) throw new Error("JRA公式PDFが上限サイズ20MBを超えています。");
        const bytes = await pdfResponse.arrayBuffer();
        if (bytes.byteLength < 5 || bytes.byteLength > 20 * 1024 * 1024) {
          throw new Error("JRA公式PDFのサイズが不正です。");
        }
        const signature = new TextDecoder().decode(bytes.slice(0, 5));
        if (signature !== "%PDF-") throw new Error("取得したJRA公式ファイルがPDF形式ではありません。");
        return new Response(bytes, {
          status: 200,
          headers: {
            ...cors,
            "Content-Type":"application/pdf",
            "Content-Length":String(bytes.byteLength),
            "Content-Disposition":"inline; filename=\"jra-" + date + "-" + encodeURIComponent(venue) + ".pdf\"",
            "X-UMA-Source":"JRA official archive PDF"
          }
        });
      } catch (error) {
        return Response.json({ ok:false, error:error.message }, { status:502, headers:cors });
      }
    }
    if (url.pathname === "/entries") {
      const date = url.searchParams.get("date") || "";
      const venue = url.searchParams.get("venue") || "";
      const raceNo = url.searchParams.get("no") || "";
      try {
        const result = await getRaceEntries(date, venue, raceNo);
        return Response.json(result, { status: result.ok ? 200 : 502, headers: cors });
      } catch (error) {
        return Response.json({ ok:false, error:error.message }, { status:502, headers:cors });
      }
    }

    if (url.pathname === "/result") {
      const raceCname=url.searchParams.get("cname")||"";
      try {
        const data=await getJraTrifectaResult(raceCname);
        return Response.json({ok:true,data},{headers:cors});
      } catch(error) {
        return Response.json({ok:false,error:error.message},{status:502,headers:cors});
      }
    }
    if (url.pathname === "/odds") {
      const date=url.searchParams.get("date")||"";
      const venue=url.searchParams.get("venue")||"";
      const raceNo=url.searchParams.get("no")||"";
      try {
        const data=await getJraTrifectaOdds(date,venue,raceNo);
        return Response.json({ok:true,data},{headers:cors});
      } catch(error) {
        return Response.json({ok:false,error:error.message},{status:502,headers:cors});
      }
    }
    if (url.pathname === "/race") {
      const date = url.searchParams.get("date") || "";
      const venue = url.searchParams.get("venue") || "";
      const raceNo = url.searchParams.get("no") || "";
      try {
        let data;
        const cached = HISTORICAL_RACE_CACHE[date + "|" + venue + "|" + raceNo];
        if (isPastRaceDate(date)) {
          const reason = "過去開催日のためJRA現行開催選択画面は検索対象外です。過去開催用データ経路を使用しました。";
          if (cached) {
            data = { ...cached.race, snapshot:true, sourceFetchedAt:cached.race.fetchedAt, fallbackReason:reason, sourceName:"netkeiba保存データ" };
          } else {
            const fallback = await getNetkeibaRaceData(date, venue, raceNo);
            data = { ...fallback.race, fallbackReason:reason };
          }
        } else {
          try {
            data = await getRaceInfo(date, venue, raceNo);
          } catch (jraError) {
            if (cached) {
              data = { ...cached.race, snapshot:true, sourceFetchedAt:cached.race.fetchedAt, fallbackReason:String(jraError.message || jraError), sourceName:"netkeiba保存データ" };
            } else {
              const fallback = await getNetkeibaRaceData(date, venue, raceNo);
              data = fallback.race;
              data.fallbackReason = String(jraError.message || jraError);
            }
          }
        }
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
    const date = url.searchParams.get("date") || "";
    try {
      const data = await getTrack(venue, undefined, date);
      return Response.json({ ok: true, data }, { headers: cors });
    } catch (error) {
      return Response.json({ ok: false, error: error.message }, { status: 502, headers: cors });
    }
  }
};