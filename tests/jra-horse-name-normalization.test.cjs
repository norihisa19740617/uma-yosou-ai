const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("app.js", "utf8");
for (const name of ["normalizeHorseName", "normalizeArchiveHorseName"]) {
  const match = source.match(new RegExp("^\\s*const " + name + "=.*;$", "m"));
  assert.ok(match, name + " helper must exist in app.js");
  const expression = match[0].replace(new RegExp("^\\s*const " + name + "="), "").replace(/;$/, "");
  const normalize = vm.runInNewContext("(" + expression + ")");
  assert.equal(normalize("カクチ ガビーズシスター"), "ガビーズシスター", name + " strips JRA regional prefix");
  assert.equal(normalize("マルガイ ドラゴンウェルズ"), "ドラゴンウェルズ", name + " strips JRA overseas prefix");
  assert.equal(normalize("マルチ ユキマル"), "ユキマル", name + " strips JRA multi-owner prefix");
  assert.equal(normalize("レッドエヴァンス（ブリンカー着用）"), "レッドエヴァンス", name + " strips equipment annotation");
  assert.equal(normalize("ロードフォアエース"), "ロードフォアエース", name + " preserves ordinary names");
}
console.log("PASS JRA app horse-name normalization: prefixes, whitespace and equipment annotations");
