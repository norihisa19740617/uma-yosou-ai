const assert = require("node:assert/strict");
const fs = require("node:fs");

const source = fs.readFileSync("cloudflare-worker/src/index.js", "utf8");

// Current JRA race-card links use sw01dde; older pw01dde links remain supported.
const currentRaceCname = "sw01dde0106202605041120261213/46";
const legacyRaceCname = "pw01dde0106202605041120261213/46";
const racePattern = /^(?:sw|pw)01dde\d{2}\d{2}\d{4}\d{2}\d{2}(\d{2})\d{8}\//;

assert.equal(currentRaceCname.match(racePattern)?.[1], "11");
assert.equal(legacyRaceCname.match(racePattern)?.[1], "11");
assert.match(source, /\["sw01dli00\/F3",\s*"pw01dli00\/F3"\]/);
assert.match(source, /\^\(\?:sw\|pw\)01drl/);
assert.match(source, /CNAME=\(\?:sw\|pw\)01dde/i);

console.log("JRA current and legacy race CNAME formats: OK");
