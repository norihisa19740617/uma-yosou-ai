const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("app.js", "utf8");
const scoreStart = source.indexOf("function rawScore(h){");
const scoreEnd = source.indexOf("function styleLabel(h){", scoreStart);
const helperStart = source.indexOf("function firstRecordedCornerRate(run){");
const helperEnd = source.indexOf("function markFor(i){", helperStart);
const impactStart = source.indexOf("function paceImpact(style,scenario){");
const impactEnd = source.indexOf("function impactText", impactStart);
assert(scoreStart >= 0 && scoreEnd > scoreStart, "score helper block exists");
assert(helperStart >= 0 && helperEnd > helperStart, "pace helper block exists");
assert(impactStart >= 0 && impactEnd > impactStart, "pace impact function exists");

const dom = {
  raceSurface: { value: "ダート" },
  raceDistance: { value: "1800m" }
};
const context = vm.createContext({ horses: [], Math, Number, $: id => dom[id] });
vm.runInContext(
  source.slice(scoreStart, scoreEnd) + "\n" +
  source.slice(helperStart, helperEnd) + "\n" +
  source.slice(impactStart, impactEnd),
  context
);

const actualEffectivePace = context.effectivePace;

const history = (positions, cornerNumbers = [1, 2]) => positions.map(position => ({
  paceFetched: true,
  cornerPositions: cornerNumbers.map((_, index) => position + index),
  cornerNumbers,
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
const mixedProfile = context.historicalStyleProfile({
  runningStyle: "unknown",
  jraPastRuns: history([1, 4, 9, 13, 4])
});
assert.equal(mixedProfile.count, 5);
assert.equal(mixedProfile.rates.escape, 0.2);
assert.equal(mixedProfile.rates.front, 0.4);
assert.equal(mixedProfile.rates.stalker, 0.2);
assert.equal(mixedProfile.rates.closer, 0.2);
assert.match(context.styleLabel({
  runningStyle: "unknown",
  jraPastRuns: history([1, 4, 9, 13, 4])
}), /過去の脚質傾向/);
assert.match(context.styleLabel({
  runningStyle: "unknown",
  jraPastRuns: history([1, 4])
}), /データ不足/);
const sprint1200 = context.inferredRunningStyle({
  runningStyle: "unknown",
  jraPastRuns: history([1, 2, 1], [3,4])
});
assert.equal(sprint1200, "escape", "1200m records beginning at 3C/4C must use 3C as the first recorded corner");
const unordered1200 = context.inferredRunningStyle({
  runningStyle: "unknown",
  jraPastRuns: [1,2,1].map(position => ({
    paceFetched:true, cornerNumbers:[4,3], cornerPositions:[position+5,position], fieldSize:16
  }))
});
assert.equal(unordered1200, "escape", "corner arrays must be ordered by JRA corner number, not array position");
const mile1600 = context.inferredRunningStyle({
  runningStyle: "unknown",
  jraPastRuns: history([4, 5, 6], [2,3,4])
});
assert.equal(mile1600, "front", "1600m records beginning at 2C must use 2C as the first recorded corner");
const middle1800 = context.inferredRunningStyle({
  runningStyle: "unknown",
  jraPastRuns: history([9, 10, 11], [1,2,3,4])
});
assert.equal(middle1800, "stalker", "1800m+ records use 1C when present");
assert.equal(inferred([1, 2]), null, "fewer than three usable runs must remain unknown");

const manual = { runningStyle: "closer", jraPastRuns: history([1, 1, 1]) };
assert.equal(context.effectiveRunningStyle(manual), "closer", "manual style must take priority");

const paceRuns = [
  { paceFetched:true, cornerPositions:[2,3,5,6], cornerNumbers:[1,2,3,4], fieldSize:16, last3F:35.5, lapTimes:[11,12,12,12,12,12,12,12,12], surface:"ダート", distance:1800 },
  { paceFetched:true, cornerPositions:[3,4,6,8], cornerNumbers:[1,2,3,4], fieldSize:16, last3F:36.0, lapTimes:[12,11,12,12,12,12,12,12,12], surface:"ダート", distance:1800 },
  { paceFetched:true, cornerPositions:[1,2,2,3], cornerNumbers:[1,2,3,4], fieldSize:16, last3F:35.0, lapTimes:[11,12,12,12,12,12,12,12,12], surface:"ダート", distance:1800 },
  { paceFetched:true, cornerPositions:[1,1,1,1], cornerNumbers:[1,2,3,4], fieldSize:16, last3F:30.0, lapTimes:[10,10,10,10,10,10], surface:"芝", distance:1800 }
];
const paceProfile = context.jraPaceHistory({ jraPastRuns: paceRuns });
assert.equal(paceProfile.count, 3, "same-surface, similar-distance runs are selected");
assert.equal(paceProfile.comparisonLabel, "同馬場・近距離");
assert.ok(Math.abs(paceProfile.positionShift - (11/48)) < 0.0001);
assert.equal(paceProfile.closingDelta, -0.5);
assert.equal(paceProfile.paceShape, -1);
assert.match(context.paceHistoryText({ jraPastRuns: paceRuns }), /採点未反映/);
assert.equal(context.jraPaceHistory({ jraPastRuns: paceRuns.slice(0,1) }), null);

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

// UMA独自85点にJRA公式レーティング換算点（最大15点）を加算する。
context.rawAbility = () => 37;
context.effectiveHistoryField = () => 0;
context.effectiveDraw = () => 0;
context.effectivePace = () => 0;
const unratedScore = context.score({ rating: "" });
const unverifiedScore = context.score({ rating: "109" });
context.horses = [{ rating: "109", ratingSource: "JRA公式プレレーティング" }];
const ratedScore = context.score({ rating: "109", ratingSource: "JRA公式プレレーティング" });
assert.equal(unratedScore, 37, "missing rating must retain the independent 85-point provisional score");
assert.equal(unverifiedScore, 37, "a numeric rating without verified JRA source must not affect score");
assert.ok(Math.abs(ratedScore - (37 + 10.875)) < 0.0001, "verified JRA rating must add its converted points");
assert.equal(context.ratingPoints({ rating: "109", ratingSource: "JRA公式プレレーティング" }), 10.875, "rating conversion uses the agreed 15-point scale");
assert.equal(context.ratingPoints({ rating: "109", ratingSource: "手入力" }), null, "manual ratings must not be treated as verified JRA ratings");
assert.equal(context.ratingPoints({ rating: "" }), null, "missing rating must remain unconfirmed");
assert.equal(context.score({ rating: "80", ratingSource: "JRA公式プレレーティング" }), 37, "rating 80 contributes zero points");
assert.equal(context.score({ rating: "120", ratingSource: "JRA公式プレレーティング" }), 52, "rating conversion is capped at 15 points");


context.horses = [
  { runningStyle: "escape" },
  { runningStyle: "front" },
  { runningStyle: "unknown" },
  { runningStyle: "unknown" },
  { runningStyle: "unknown" }
];
assert.equal(context.currentScenario(), "average", "low coverage must not force slow/high");
assert.equal(context.paceAdjustment(context.horses[0]), 0, "low coverage must suppress score adjustment");


// End-to-end factor check: three separately identified past races per horse
// must create a JRA-history style profile and change the actual UMA score.
const makeThreePastRuns = (firstPosition, horseNo) => [0, 1, 2].map(index => ({
  date: "2026年10月" + (25 - index * 7) + "日",
  raceCname: "pw01sdefixture" + horseNo + index,
  surface: "ダート",
  distance: 1800,
  fieldSize: 16,
  finish: 4 + index,
  paceFetched: true,
  cornerNumbers: [1, 2, 3, 4],
  cornerPositions: [firstPosition, firstPosition + 1, firstPosition + 2, firstPosition + 2]
}));
const historyDrivenHorses = [
  ...[1, 2, 3].map((horseNo, index) => ({
    no: String(horseNo), name: "逃げ傾向馬" + horseNo, pace: 5,
    condition: 0, jockeyScore: 0, bias: 0, draw: 0, runningStyle: "unknown",
    jraPastRuns: makeThreePastRuns(1 + Math.min(index, 1), horseNo)
  })),
  ...[4, 5, 6].map((horseNo, index) => ({
    no: String(horseNo), name: "追込傾向馬" + horseNo, pace: 5,
    condition: 0, jockeyScore: 0, bias: 0, draw: 0, runningStyle: "unknown",
    jraPastRuns: makeThreePastRuns(13 + index, horseNo)
  }))
];
context.horses = historyDrivenHorses;
assert.equal(context.paceCoverage().known, 6,
  "six horses with three usable past races each must be counted as history-backed");
assert.equal(context.currentScenario(), "high",
  "three historical escape tendencies must influence the field pace scenario");
const historyEscape = historyDrivenHorses[0];
const historyCloser = historyDrivenHorses[3];
assert.equal(context.historicalStyleProfile(historyEscape).source, "JRA過去走");
assert.equal(context.historicalStyleProfile(historyEscape).count, 3);
context.effectivePace = actualEffectivePace;
context.rawAbility = () => 10;
context.effectiveHistoryField = () => 0;
context.effectiveDraw = () => 0;
assert.equal(context.paceAdjustment(historyEscape), -1,
  "history-derived escape tendency must receive the high-pace score adjustment");
assert.equal(context.paceAdjustment(historyCloser), 1,
  "history-derived closer tendency must receive the high-pace score adjustment");
assert.equal(context.score(historyEscape), 14,
  "the history-derived pace factor must reach the final UMA score");
assert.equal(context.score(historyCloser), 16,
  "the opposite history-derived style must change the final UMA score in the opposite direction");
console.log("PASS end-to-end JRA past-run history -> style profile -> pace scenario -> UMA score (6 horses, 3 runs each)");

console.log("PASS: four style classes, three-run minimum, manual override, high/low coverage and score adjustments.");
