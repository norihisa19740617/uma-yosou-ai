const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("cloudflare-worker/src/index.js", "utf8");

// Official JRA pages show ddd event-selection CNAMEs and dde race-card CNAMEs.
const eventSelectionCname = "sw01ddd1006202605041120261213/5F";
const legacyEventSelectionCname = "pw01ddd1006202605041120261213/5F";
const eventPattern = /^(?:sw|pw)01ddd\d{2}(\d{2})\d{4}\d{2}\d{2}\d{2}(\d{8})\//;
const currentRaceCname = "sw01dde0106202605041120261213/46";
const legacyRaceCname = "pw01dde0106202605041120261213/46";
const racePattern = /^(?:sw|pw)01dde\d{2}\d{2}\d{4}\d{2}\d{2}(\d{2})\d{8}\//;

for (const cname of [eventSelectionCname, legacyEventSelectionCname]) {
  const match = cname.match(eventPattern);
  assert.equal(match?.[1], "06");
  assert.equal(match?.[2], "20261213");
}
assert.equal(currentRaceCname.match(racePattern)?.[1], "11");
assert.equal(legacyRaceCname.match(racePattern)?.[1], "11");
assert.match(source, /\["sw01dli00\/F3",\s*"pw01dli00\/F3"\]/);
const implementationPatternSource = source.match(/cname\.match\((\/\^.*?\/)\)/)?.[1];
assert.ok(implementationPatternSource, "開催CNAMEの実装パターンが見つかること");
const implementationPattern = new RegExp(implementationPatternSource.slice(1, -1));
for (const cname of [eventSelectionCname, legacyEventSelectionCname]) {
  const implementationMatch = cname.match(implementationPattern);
  assert.equal(implementationMatch?.[1], "06");
  assert.equal(implementationMatch?.[2], "20261213");
}
assert.match(source, /CNAME=\(\?:sw\|pw\)01dde/i);
assert.doesNotMatch(source, /01drl/);

console.log("JRA event-selection and race-card CNAME formats: OK");
