(async () => {
const { parseJraHorseProfile } = await import("../cloudflare-worker/src/index.js");

const cname = "sj01ude102022105495/70";
const hosts = ["https://app.jra.jp", "https://sp.jra.jp", "https://www.jra.go.jp"];
for (const base of hosts) {
  try {
    const response = await fetch(base + "/JRADB/accessU.html?CNAME=" + encodeURIComponent(cname), {
      headers: {
        "User-Agent": "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
        "Referer": "https://sp.jra.jp/"
      }
    });
    const bytes = await response.arrayBuffer();
    const html = new TextDecoder("shift_jis").decode(bytes);
    const parsed = parseJraHorseProfile(html);
    const visible = html.replace(/<script[\\s\\S]*?<\\/script>/gi, " ")
      .replace(/<style[\\s\\S]*?<\\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ")
      .replace(/&amp;/g, "&").replace(/\\s+/g, " ").trim();
    const marker = visible.lastIndexOf("競走馬情報");
    const profile = marker >= 0 ? visible.indexOf("プロフィール", marker + 5) : -1;
    console.log("JRA_PROFILE_LIVE_PARSER_PROBE " + JSON.stringify({
      host: new URL(base).hostname, status: response.status, bytes: bytes.byteLength,
      title: (html.match(/<title[^>]*>([\\s\\S]*?)<\\/title>/i) || [])[1] || "",
      parsedName: parsed.name, runCount: parsed.runs.length,
      infoText: marker >= 0 ? visible.slice(marker, profile > marker ? profile : marker + 240).slice(0, 300) : "",
      containsExpectedName: visible.includes("マーゴットゲイン")
    }));
  } catch (error) {
    console.log("JRA_PROFILE_LIVE_PARSER_PROBE " + JSON.stringify({host:base,status:"error",error:String(error?.message||error)}));
  }
}
})().catch(error => { console.error(error); process.exitCode = 1; });
