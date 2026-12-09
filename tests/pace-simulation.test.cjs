const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("app.js", "utf8");
const helperStart = source.indexOf("function inferredRunningStyle(h){");
const helperEnd = source.indexOf("function currentTrackData()", helperStart);
const impactStart = source.indexOf("function paceImpact(style,scenario){");
const impactEnd = source.indexOf("function impactText", impactStart);
assert(helperStart >= 0 && helperEnd > helperStart, "pace helper block exists");
assert(impactStart >= 0 && impactEnd > impactStart, "pace impact function exists");

const context = vm.createContext({ horses: [], Math, Number });
vm.runInContext(
  source.slice(helperStart, helperEnd) + "\n" +
  source.slice(impactStart, impactEnd),
  context
);

const history = positions => positions.map(position => ({
  paceFetched: true,
  cornerPositions: [position, position],
  fieldSize: 16
}));
const inferred = positions => context.inferredRunningStyle({
  runningStyle: "unknown",
  jraPastRuns: history(positions)
});

assert.equal(inferred([1, 2, 1]), "escape");
assert.equal(inferred([4, 5, 6]), "front");
assert.equal(inferred([9, 10, 11]), "stalker");
assert.equal(inferred([13, 14, 15]), "closer");
assert.equal(inferred([1, 2]), null, "fewer than three usable runs must remain unknown");

const manual = { runningStyle: "closer", jraPastRuns: history([1, 1, 1]) };
assert.equal(context.effectiveRunningStyle(manual), "closer", "manual style must take priority");

context.horses = [
  { runningStyle: "escape" },
  { runningStyle: "escape" },
  { runningStyle: "front" },
  { runningStyle: "front" },
  { runningStyle: "front" },
  { runningStyle: "unknown" }
];
assert.equal(context.currentScenario(), "high");
assert.equal(context.paceAdjustment(context.horses[0]), -1);
assert.equal(context.effectivePace({ pace: 5, runningStyle: "escape" }), 4);
assert.equal(context.effectivePace({ runningStyle: "unknown" }), 5, "missing base score uses neutral 5");

context.horses = [
  { runningStyle: "escape" },
  { runningStyle: "front" },
  { runningStyle: "unknown" },
  { runningStyle: "unknown" },
  { runningStyle: "unknown" }
];
assert.equal(context.currentScenario(), "average", "low coverage must not force slow/high");
assert.equal(context.paceAdjustment(context.horses[0]), 0, "low coverage must suppress score adjustment");

console.log("PASS: four style classes, three-run minimum, manual override, high/low coverage and score adjustments.");
