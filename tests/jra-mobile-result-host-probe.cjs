// Live diagnostic: use independently verified JRA smartphone result CNAMEs.
// Do not derive sw CNAMEs from pw IDs; their check digits differ.
(async () => {
const races = [
  { date: "2026-12-13", name: "カペラステークス", cname: "sw01sde0106202605041120261213/02" },
  { date: "2026-12-06", name: "ラピスラズリS", cname: "sw01sde1006202605021120261206/D8" }
];
const hosts = ["https://app.jra.jp", "https://sp.jra.jp", "https://jra.jp", "https://www.jra.go.jp"];
const headers = {
  "User-Agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "ja,en-US;q=0.9,en;q=0.8"
};
for (const race of races) {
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
      const desktopLinks = links.filter(item => item.cname.startsWith("pw01dud"));
      const horseRows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)]
        .filter(match => /accessU\.html/i.test(match[1])).length;
      const hasRace = html.includes(race.name);
      console.log("JRA_MOBILE_RESULT_HOST_PROBE " + JSON.stringify({
        date: race.date, raceName: race.name, raceCname: race.cname,
        requestedHost: host, finalUrl: response.url, status: response.status,
        bytes: bytes.byteLength,
        title: (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]?.replace(/<[^>]+>/g, "").trim() || "",
        mobileProfileLinkCount: mobileLinks.length, desktopProfileLinkCount: desktopLinks.length,
        horseProfileRows: horseRows,
        mobileProfileLinks: mobileLinks.slice(0, 5), desktopProfileLinks: desktopLinks.slice(0, 5),
        containsRaceName: hasRace,
        containsExpectedDate: html.includes(race.date.replace(/-/g, "年").replace(/(\d{4})年(\d{2})年(\d{2})$/, "$1年$2月$3日"))
      }));
    } catch (error) {
      console.log("JRA_MOBILE_RESULT_HOST_PROBE " + JSON.stringify({
        date: race.date, raceCname: race.cname, requestedHost: host,
        error: String(error?.message || error).slice(0, 180)
      }));
    }
  }
}
})().catch(error => { console.error(error); process.exitCode = 1; });
