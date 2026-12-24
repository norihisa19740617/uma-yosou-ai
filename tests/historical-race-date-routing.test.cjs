const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("cloudflare-worker/src/index.js", "utf8");
const start = source.indexOf("function jstDateKey(");
const end = source.indexOf("\nasync function getRaceInfo(", start);
assert.ok(start >= 0 && end > start, "JST historical-date helpers must exist");

const context = {};
vm.createContext(context);
vm.runInContext(source.slice(start, end) +
  "\nthis.jstDateKey = jstDateKey; this.isPastRaceDate = isPastRaceDate;", context);

assert.equal(context.jstDateKey(new Date("2026-12-23T15:30:00.000Z")), "2026-12-24",
  "JST date must be used rather than UTC date");
assert.equal(context.isPastRaceDate("2026-12-13", new Date("2026-12-24T03:00:00.000Z")), true);
assert.equal(context.isPastRaceDate("2026-12-24", new Date("2026-12-24T03:00:00.000Z")), false);
assert.equal(context.isPastRaceDate("2026-12-26", new Date("2026-12-24T03:00:00.000Z")), false);
assert.equal(context.isPastRaceDate("invalid", new Date("2026-12-24T03:00:00.000Z")), false);

// Historical requests must not call the current/upcoming JRA meeting selector.
const entriesStart = source.indexOf("async function getRaceEntries(");
const entriesEnd = source.indexOf("\nfunction ", entriesStart);
const entriesBlock = source.slice(entriesStart, entriesEnd);
assert.ok(entriesBlock.indexOf("if (isPastRaceDate(date))") <
  entriesBlock.indexOf("const race = await getRaceInfo(date, venue, raceNo)"),
  "historical entry requests must bypass current JRA selector");

const raceRoute = source.slice(source.indexOf('if (url.pathname === "/race")'));
assert.ok(raceRoute.indexOf("if (isPastRaceDate(date))") <
  raceRoute.indexOf("data = await getRaceInfo(date, venue, raceNo)"),
  "historical race metadata requests must bypass current JRA selector");

console.log("PASS: historical race requests use JST date routing and skip the current JRA selector.");
