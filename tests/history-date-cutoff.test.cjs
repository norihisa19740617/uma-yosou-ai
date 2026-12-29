const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("app.js", "utf8");
const start = source.indexOf("function isPriorRaceDate(value,targetDateKey){");
const end = source.indexOf("\n\nasync function fetchJraHorseProfiles()", start);
assert.ok(start >= 0 && end > start, "shared pre-race history date guard exists");
const context = vm.createContext({ Number, String });
vm.runInContext(source.slice(start, end), context);

const cutoff = 20261213;
assert.equal(context.isPriorRaceDate("2026年12月12日", cutoff), true,
  "a verified date before the target race is eligible");
assert.equal(context.isPriorRaceDate("2026年12月13日", cutoff), false,
  "the target race date must not enter pre-race history");
assert.equal(context.isPriorRaceDate("2026年12月14日", cutoff), false,
  "future history must not enter pre-race history");
assert.equal(context.isPriorRaceDate("", cutoff), false,
  "an unknown run date must not enter pre-race history");
assert.equal(context.isPriorRaceDate("2026年12月12日", 0), false,
  "a missing target date must fail closed");
assert.equal(context.isPriorRaceDate("invalid", cutoff), false,
  "an unparseable run date must fail closed");

console.log("PASS: JRA and NAR history date guard excludes target-day, future, invalid and unknown-date rows.");
