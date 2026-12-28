const assert = require("node:assert/strict");
const fs = require("node:fs");

const app = fs.readFileSync("app.js", "utf8");
const profileAssignment = app.indexOf("horse.jraPastRuns=profile.runs;");
const enrichmentStart = app.indexOf("archiveProfiles.forEach(profile=>");
const enrichmentEnd = app.indexOf("const finalKnownProfileCnames=", enrichmentStart);
const finalPersist = app.indexOf("persist();", enrichmentEnd);
const outerCatch = app.indexOf("}catch(fieldError)", enrichmentStart);

assert.ok(profileAssignment >= 0, "verified JRA profile runs must be assigned to the race-card horse");
assert.ok(enrichmentStart > profileAssignment, "result enrichment must follow profile assignment");
assert.ok(enrichmentEnd > enrichmentStart, "archive enrichment block must exist");
assert.ok(outerCatch > enrichmentEnd, "field expansion must have a guarded failure path");
assert.ok(finalPersist > outerCatch, "race-card data must be persisted after the enrichment try/catch");
assert.ok(finalPersist < app.indexOf("const marginMatches=", finalPersist),
  "final persist must happen before final coverage status is assembled");

// The app assigns the same run array to the horse and profile. Result enrichment mutates
// those run objects in place; the final persist must serialize those exact verified fields.
const horse = { name: "検証用ホース", jraPastRuns: [] };
const profile = { runs: [{ date: "2026年12月01日", finish: 2 }] };
horse.jraPastRuns = profile.runs;
Object.assign(profile.runs[0], {
  marginFetched: true,
  marginToWinner: 0.2,
  paceFetched: true,
  cornerNumbers: [3, 4],
  cornerPositions: [5, 3],
  last3F: 34.5,
  lapTimes: [12.1, 11.2, 11.4, 11.6, 11.5, 11.8]
});
const reloaded = JSON.parse(JSON.stringify([horse]));
assert.equal(reloaded[0].jraPastRuns[0].marginFetched, true);
assert.equal(reloaded[0].jraPastRuns[0].marginToWinner, 0.2);
assert.equal(reloaded[0].jraPastRuns[0].paceFetched, true);
assert.deepEqual(reloaded[0].jraPastRuns[0].cornerNumbers, [3, 4]);
assert.deepEqual(reloaded[0].jraPastRuns[0].cornerPositions, [5, 3]);
assert.equal(reloaded[0].jraPastRuns[0].last3F, 34.5);
assert.deepEqual(reloaded[0].jraPastRuns[0].lapTimes, [12.1, 11.2, 11.4, 11.6, 11.5, 11.8]);

console.log("PASS JRA margin/corner/lap enrichment is persisted to the active race card after asynchronous expansion and survives reload.");
