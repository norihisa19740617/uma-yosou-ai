const assert = require("node:assert/strict");

async function main() {
  const { findJraResultsPdf } = await import("../cloudflare-worker/src/jra-results-pdf.js");
  const html = [
    '<h3>12月13日（日曜）</h3>',
    '<a href="/datafile/seiseki/report/2026/2026-5nakayama4.pdf">5回 中山4日（PDF：2,014KB）</a>',
    '<a href="/datafile/seiseki/report/2026/2026-5hanshin4.pdf">5回 阪神4日（PDF：1,930KB）</a>',
    '<a href="/datafile/seiseki/report/2026/2026-4chukyo4.pdf">4回 中京4日（PDF：2,004KB）</a>',
    '<h3>12月6日（日曜）</h3>',
    '<a href="/datafile/seiseki/report/2026/2026-5nakayama2.pdf">5回 中山2日（PDF：686KB）</a>',
    '<a href="/datafile/seiseki/report/2026/2026-5hanshin2.pdf">5回 阪神2日（PDF：641KB）</a>',
    '<a href="/datafile/seiseki/report/2026/2026-4chukyo2.pdf">4回 中京2日（PDF：691KB）</a>'
  ].join("");

  assert.equal(findJraResultsPdf(html, "2026-12-13", "中山"),
    "https://www.jra.go.jp/datafile/seiseki/report/2026/2026-5nakayama4.pdf");
  assert.equal(findJraResultsPdf(html, "2026-12-06", "中山"),
    "https://www.jra.go.jp/datafile/seiseki/report/2026/2026-5nakayama2.pdf");
  assert.throws(() => findJraResultsPdf(html, "2026-12-13", "東京"), /確認できません/);
  assert.throws(() => findJraResultsPdf(html, "bad-date", "中山"), /開催日または競馬場/);
  const olderYearHtml = '<h3>12月6日（土曜）</h3><a href="/datafile/seiseki/report/2025/2025-5nakayama1.pdf">5回 中山1日（PDF：729KB）</a>';
  assert.equal(findJraResultsPdf(olderYearHtml, "2025-12-06", "中山"),
    "https://www.jra.go.jp/datafile/seiseki/report/2025/2025-5nakayama1.pdf");
  console.log("JRA official results PDF lookup: date, venue and year scoped links OK");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
