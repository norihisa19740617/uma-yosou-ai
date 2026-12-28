const assert = require("node:assert/strict");

(async () => {
  const { default: worker } = await import("../cloudflare-worker/src/index.js");
  const originalFetch = global.fetch;
  const requestedUrls = [];
  const pdfUrl = "https://www.jra.go.jp/keiba/rpdf/pdf/20261213-05nakayama04.pdf";
  const indexHtml = Buffer.concat([
    Buffer.from('<a href="pdf/20261213-05nakayama04.pdf">'),
    Buffer.from([0x92, 0x86, 0x8e, 0x52]), // 中山 in Shift_JIS
    Buffer.from("</a>")
  ]);
  const pdfBytes = Buffer.from("%PDF-1.7\nUMA archive test\n");

  global.fetch = async (input) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url === "https://www.jra.go.jp/keiba/rpdf/") {
      return new Response(indexHtml, {
        status: 200,
        headers: { "content-type": "text/html; charset=Shift_JIS" }
      });
    }
    if (url === pdfUrl) {
      return new Response(pdfBytes, {
        status: 200,
        headers: { "content-type": "application/pdf", "content-length": String(pdfBytes.length) }
      });
    }
    throw new Error("Unexpected upstream URL: " + url);
  };

  try {
    const request = new Request("https://uma-test.example/archive-pdf?date=2026-12-13&venue=%E4%B8%AD%E5%B1%B1");
    const response = await worker.fetch(request);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type") || "", /application\/pdf/i);
    assert.equal(requestedUrls[0], "https://www.jra.go.jp/keiba/rpdf/");
    assert.equal(requestedUrls[1], pdfUrl);
    const body = new Uint8Array(await response.arrayBuffer());
    assert.equal(Buffer.from(body).toString("ascii", 0, 5), "%PDF-");
    assert.equal(body.length, pdfBytes.length);
    console.log("JRA archive PDF route: Shift_JIS index, relative PDF URL, binary response OK");
  } finally {
    global.fetch = originalFetch;
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
