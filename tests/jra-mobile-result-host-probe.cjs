// Live integration diagnostic using exact JRA smartphone CNAMEs from official pages.
// Try both official smartphone hosts; an HTTP 403 on one host is not proof that the
// mobile data is unavailable and must not prevent trying the documented fallback.
(async () => {
const { parseJraRaceMargins, getJraHorseProfiles } = await import("../cloudflare-worker/src/index.js");
const races = [
  { date: "2026-12-13", name: "カペラステークス", cname: "sw01sde0106202605041120261213/02", expectedMarginRows: 15 },
  { date: "2026-12-06", name: "ラピスラズリS", cname: "sw01sde1006202605021120261206/D8", expectedMarginRows: 16 }
];
const hosts = ["https://app.jra.jp", "https://sp.jra.jp"];
const headers = {
  "User-Agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "ja,en-US;q=0.9,en;q=0.8"
};
for (const race of races) {
  let mobilePageVerified = false;
  const hostFailures = [];
  for (const host of hosts) {
    const url = host + "/JRADB/accessS.html?CNAME=" + encodeURIComponent(race.cname);
    try {
      const response = await fetch(url, { headers, redirect: "follow", signal: AbortSignal.timeout(45000) });
      const bytes = await response.arrayBuffer();
      const html = new TextDecoder("shift_jis").decode(bytes);
      const links = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map(match => {
        const href = (match[1].match(/href=["']([^"']+)["']/i) || [])[1] || "";
        const text = match[2].replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim();
        const decoded = href.replace(/&amp;/g, "&");
        const cname = (decoded.match(/[?&]CNAME=((?:sj01ude|pw01dud)[0-9A-Za-z/%]+)/i) || [])[1] || "";
        return { text, cname: decodeURIComponent(cname || "") };
      }).filter(item => item.cname);
      const mobileLinks = links.filter(item => item.cname.startsWith("sj01ude"));
      const horseRows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
        .filter(match => /accessU\.html/i.test(match[1])).length;
      const hasRace = html.includes(race.name);
      const dateMatch = race.date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const expectedDateText = dateMatch
        ? Number(dateMatch[1]) + "年" + Number(dateMatch[2]) + "月" + Number(dateMatch[3]) + "日"
        : "";
      const containsExpectedDate = Boolean(expectedDateText && html.includes(expectedDateText));
      console.log("JRA_MOBILE_RESULT_HOST_PROBE " + JSON.stringify({
        date: race.date, raceName: race.name, raceCname: race.cname,
        requestedHost: host, finalUrl: response.url, status: response.status,
        bytes: bytes.byteLength,
        title: (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]?.replace(/<[^>]+>/g, "").trim() || "",
        mobileProfileLinkCount: mobileLinks.length, horseProfileRows: horseRows,
        mobileProfileLinks: mobileLinks.slice(0, 5),
        containsRaceName: hasRace, containsExpectedDate
      }));
      if (response.status !== 200 || !hasRace || !containsExpectedDate || mobileLinks.length !== 16 || horseRows !== 16) {
        hostFailures.push({host,status:response.status,hasRace,containsExpectedDate,mobileLinks:mobileLinks.length,horseRows});
        continue;
      }
      const parsed = parseJraRaceMargins(html);
      const normalizeName = value => String(value || "").normalize("NFKC")
        .replace(/^(?:マルガイ|カクチ|マルチ)\s*/, "").replace(/[\s　]+/g, "");
      const uniqueRows = new Map();
      for (const [key, value] of parsed.entries()) {
        if (key && !/^\d/.test(key)) uniqueRows.set(normalizeName(key), value);
      }
      const resultNames = [...uniqueRows.keys()];
      const marginRows = [...uniqueRows.values()].filter(value => value?.marginFetched).length;
      const paceRows = [...uniqueRows.values()].filter(value => value?.paceFetched).length;
      const expectedFieldSize=[...uniqueRows.values()].filter(value=>!["取消","除外"].includes(value?.status)).length;
      const fieldSizes=[...new Set([...uniqueRows.values()].map(value=>value?.fieldSize).filter(Number.isFinite))];
      const jockeyIdentityRows=[...uniqueRows.values()].filter(value=>Boolean(value?.jockeyCname)).length;
      if (resultNames.length !== 16 || marginRows < race.expectedMarginRows || paceRows !== 16 ||
          fieldSizes.length!==1 || fieldSizes[0]!==expectedFieldSize) {
        throw new Error(race.date + " live smartphone result parser mismatch: " +
          JSON.stringify({
            sourceHost:host,resultNames:resultNames.length,marginRows,paceRows,expectedMarginRows:race.expectedMarginRows,
            expectedFieldSize,fieldSizes,jockeyIdentityRows,
            parsedRows:[...uniqueRows.entries()].map(([name,value])=>({name,horseNo:value?.horseNo,finish:value?.finish,status:value?.status,fieldSize:value?.fieldSize,jockeyCname:value?.jockeyCname||""}))
          }));
      }
      const profiles = await getJraHorseProfiles(mobileLinks.map(item => item.cname));
      const profileFailures = profiles.filter((profile,index) =>
        !profile.ok || !profile.name || !profile.runs?.length ||
        normalizeName(profile.name) !== normalizeName(mobileLinks[index].text)
      );
      if (profiles.length !== 16 || profileFailures.length) {
        throw new Error(race.date + " live mobile profiles did not match all 16 runners: " +
          JSON.stringify(profileFailures.map(profile => ({cname:profile.profileCname,name:profile.name,error:profile.error,sourceHost:profile.sourceHost}))));
      }
      const profileHosts = profiles.reduce((counts,profile) => {
        counts[profile.sourceHost] = (counts[profile.sourceHost] || 0) + 1;
        return counts;
      }, {});
      console.log("JRA_MOBILE_RESULT_FULL_CHECK " + JSON.stringify({
        date:race.date, sourceHost:host, resultRows:resultNames.length, marginRows, paceRows,fieldSize:fieldSizes[0],jockeyIdentityRows,
        mobileProfileLinks:mobileLinks.length, mobileProfiles:profiles.length,
        profilesWithHistory:profiles.filter(profile=>profile.runs.length>0).length,
        profileHosts
      }));
      mobilePageVerified = true;
      break;
    } catch (error) {
      hostFailures.push({host,error:String(error?.message||error).slice(0,300)});
      console.log("JRA_MOBILE_RESULT_HOST_PROBE_ERROR " + JSON.stringify({
        date:race.date, raceCname:race.cname, requestedHost:host,
        error:String(error?.message||error).slice(0,300)
      }));
    }
  }
  if (!mobilePageVerified) {
    if(hostFailures.length===2&&hostFailures.every(item=>item.status===403)){
      console.log("SKIP live JRA result page " + race.date +
        ": both official smartphone hosts returned HTTP 403. This is an upstream access restriction, not missing race/result data.");
      continue;
    }
    throw new Error(race.date + " official JRA smartphone result page could not be verified on app.jra.jp or sp.jra.jp: " +
      JSON.stringify(hostFailures));
  }
}
})().catch(error => { console.error(error); process.exitCode = 1; });
