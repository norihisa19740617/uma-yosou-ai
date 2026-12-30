const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("app.js", "utf8");
const match = source.match(/function compactMarginArchive\(items\)\s*\{[\s\S]*?\n\}/);
assert.ok(match, "compactMarginArchive must exist");
const compactMarginArchive = vm.runInNewContext("(" + match[0] + ")");
const input = [{
  profileCname: "test/horse",
  name: "テストホース",
  jraPastRuns: [
    { date: "2026年12月13日", resultStatus: "excluded", excluded: true, marginNotApplicable: true, marginFetched: false },
    { date: "2026年12月06日", resultStatus: "cancelled", excluded: true, marginNotApplicable: true, marginFetched: false },
    { date: "2026年11月29日", resultStatus: "finished", excluded: false, finish: 3, marginFetched: true, marginToWinner: 0.4 }
  ]
}];
const output = compactMarginArchive(input);
assert.equal(output.length, 1);
assert.equal(output[0].jraPastRuns[0].resultStatus, "excluded");
assert.equal(output[0].jraPastRuns[0].excluded, true);
assert.equal(output[0].jraPastRuns[0].marginNotApplicable, true);
assert.equal(output[0].jraPastRuns[1].resultStatus, "cancelled");
assert.equal(output[0].jraPastRuns[1].excluded, true);
assert.equal(output[0].jraPastRuns[2].resultStatus, "finished");
assert.equal(output[0].jraPastRuns[2].excluded, false);
assert.equal(output[0].jraPastRuns[2].marginToWinner, 0.4);
console.log("PASS compact margin archive preserves excluded/cancelled status and ordinary margin fields");
