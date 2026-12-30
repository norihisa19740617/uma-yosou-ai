const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const app = fs.readFileSync("app.js", "utf8");
const start = app.indexOf("function applyJraOfficialResultStatus(run, margin){");
const end = app.indexOf("\n\nasync function fetchJraHorseProfiles()", start);
assert.ok(start >= 0 && end > start, "official result status mapper exists");
const context = vm.createContext({ String });
vm.runInContext(app.slice(start, end), context);

for (const [source, expected, excluded] of [
  ["除外", "excluded", true],
  ["取消", "cancelled", true],
  ["中止", "dnf", false],
  ["競走中止", "dnf", false],
  ["失格", "disqualified", false]
]) {
  const run = { finish: 9, marginFetched: true };
  context.applyJraOfficialResultStatus(run, { status: source, marginNotApplicable: true });
  assert.equal(run.resultStatus, expected, source + " status");
  assert.equal(run.excluded, excluded, source + " excluded flag");
  assert.equal(run.marginNotApplicable, true, source + " margin applicability");
  assert.equal(run.marginFetched, false, source + " margin fetch flag");
  assert.equal(run.finish, null, source + " finish must not be treated as a numeric placing");
}
const worker = fs.readFileSync("cloudflare-worker/src/index.js", "utf8");
assert.match(worker, /resultStatus:.*statusMatch/, "JRA profile rows carry normalized result status");
assert.match(worker, /resultStatus,\s*excluded:resultStatus===\"excluded\"\|\|resultStatus===\"cancelled\"/,
  "JRA official result rows carry excluded/cancelled status");
console.log("PASS: JRA official excluded, cancelled, DNF and disqualified statuses are normalized and propagated.");
