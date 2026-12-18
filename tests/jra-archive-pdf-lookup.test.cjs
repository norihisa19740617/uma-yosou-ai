const assert = require("node:assert/strict");
const { findJraArchivePdf } = require("../cloudflare-worker/src/jra-archive.js");

const indexHtml = `
<h3>12月13日（日曜）</h3>
<a href="/keiba/rpdf/pdf/20261213-05nakayama04.pdf">5回 中山競馬場4日（PDF：2.7MB）</a>
<a href="/keiba/rpdf/pdf/20261213-09hanshin04.pdf">5回 阪神競馬場4日（PDF：2.5MB）</a>
<a href="/keiba/rpdf/pdf/20261213-07chukyo04.pdf">4回 中京競馬場4日（PDF：2.7MB）</a>
<h3>12月6日（日曜）</h3>
<a href="/keiba/rpdf/pdf/20261206-05nakayama02.pdf">5回 中山競馬場2日（PDF：2.1MB）</a>
`;

assert.equal(
  findJraArchivePdf(indexHtml, "2026-12-13", "中山"),
  "https://www.jra.go.jp/keiba/rpdf/pdf/20261213-05nakayama04.pdf"
);
assert.equal(
  findJraArchivePdf(indexHtml, "2026-12-13", "阪神"),
  "https://www.jra.go.jp/keiba/rpdf/pdf/20261213-09hanshin04.pdf"
);
assert.equal(
  findJraArchivePdf(indexHtml, "2026-12-06", "中山"),
  "https://www.jra.go.jp/keiba/rpdf/pdf/20261206-05nakayama02.pdf"
);
assert.throws(() => findJraArchivePdf(indexHtml, "2026-12-13", "東京"), /確認できません/);
assert.throws(() => findJraArchivePdf(indexHtml, "2026-12-13", "中山競馬場"), /正しくありません/);
assert.throws(() => findJraArchivePdf(
  '<a href="https://example.com/20261213.pdf">中山</a>',
  "2026-12-13",
  "中山"
), /確認できません/);
assert.throws(() => findJraArchivePdf(
  '<a href="/keiba/rpdf/pdf/20261213-a.pdf">中山</a><a href="/keiba/rpdf/pdf/20261213-b.pdf">中山</a>',
  "2026-12-13",
  "中山"
), /複数/);

console.log("JRA 8-week archive PDF lookup: OK");
