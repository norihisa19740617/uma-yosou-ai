const assert = require("node:assert/strict");

(async () => {
  const { default: worker } = await import("../cloudflare-worker/src/index.js");
  const originalFetch = global.fetch;
  const requestedUrls = [];
  const indexUrl = "https://www.jra.go.jp/datafile/seiseki/report/2025.html";
  const pdfUrl = "https://www.jra.go.jp/datafile/seiseki/report/2025/2025-5nakayama1.pdf";
  const indexHtml = Buffer.concat([
    Buffer.from("<h3>12"),
    Buffer.from([0x8c, 0x8e]), // 月 in Shift_JIS
    Buffer.from("6"),
    Buffer.from([0x93, 0xfa]), // 日 in Shift_JIS
    Buffer.from('</h3><a href="/datafile/seiseki/report/2025/2025-5nakayama1.pdf">5回 '),
    Buffer.from([0x92, 0x86, 0x8e, 0x52]), // 中山 in Shift_JIS
    Buffer.from('1日（PDF：729KB）</a>')
  ]);
  const pdfBytes = Buffer.from("%PDF-1.7\nJRA results PDF route test\n");

  global.fetch = async input => {
    const url = String(input);
    requestedUrls.push(url);
    if (url === indexUrl) {
      return new Response(indexHtml, {status:200,headers:{"content-type":"text/html; charset=Shift_JIS"}});
    }
    if (url === pdfUrl) {
      return new Response(pdfBytes, {status:200,headers:{"content-type":"application/pdf","content-length":String(pdfBytes.length)}});
    }
    throw new Error("Unexpected upstream URL: " + url);
  };

  try {
    const request = new Request("https://uma-test.example/results-pdf?date=2025-12-06&venue=%E4%B8%AD%E5%B1%B1");
    const response = await worker.fetch(request);
    if (response.status !== 200) throw new Error("results PDF route returned " + response.status + ": " + await response.text());
    assert.match(response.headers.get("content-type") || "", /application\/pdf/i);
    assert.equal(response.headers.get("X-UMA-Source"), "JRA official race results PDF");
    assert.deepEqual(requestedUrls, [indexUrl, pdfUrl]);
    const body = new Uint8Array(await response.arrayBuffer());
    assert.equal(Buffer.from(body).toString("ascii", 0, 5), "%PDF-");
    assert.equal(body.length, pdfBytes.length);
    console.log("JRA results PDF route: year-specific index, Shift_JIS venue match and binary response OK");
  } finally {
    global.fetch = originalFetch;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
