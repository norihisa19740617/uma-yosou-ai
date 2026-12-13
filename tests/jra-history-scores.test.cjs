const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("app.js", "utf8");
const helperStart = source.indexOf("const NAR_VENUES=");
const scoreStart = source.indexOf("function jraHistoryScores(h){");
const scoreEnd = source.indexOf("function jraGoingHistory(h){", scoreStart);
assert(helperStart >= 0 && scoreStart > helperStart && scoreEnd > scoreStart,
  "JRA performance and history score helpers exist");

const dom = {
  raceSurface: { value: "芝" },
  raceDistance: { value: "1800m" }
};
const context = vm.createContext({ Math, Number, Object, String, Array, $: id => dom[id] });
vm.runInContext(source.slice(helperStart, scoreEnd), context);

const run = (surface, distance, finish = 2) => ({
  surface, distance, finish, fieldSize: 12, popularity: 3,
  going: "良", raceName: "3勝クラス"
});

const dirtOnly = {
  jraPastRuns: [run("ダート", 1800), run("ダート", 1800), run("ダート", 1700)]
};
const dirtOnlyScores = context.jraHistoryScores(dirtOnly);
assert.equal(dirtOnlyScores.course, null,
  "dirt-only history must not be used as turf course aptitude");
assert.equal(dirtOnlyScores.courseCount, 0,
  "opposite-surface runs must not enter the turf course sample");

const turfAndDirt = {
  jraPastRuns: [run("芝", 1800), run("ダート", 1800), run("芝", 2000)]
};
const turfScores = context.jraHistoryScores(turfAndDirt);
assert.notEqual(turfScores.course, null,
  "same-surface history should still produce a course score");
assert.equal(turfScores.courseCount, 2,
  "only matching turf runs should enter the course score");

dom.raceSurface.value = "ダート";
const dirtScores = context.jraHistoryScores(turfAndDirt);
assert.notEqual(dirtScores.course, null,
  "switching the target surface should use matching dirt history");
assert.equal(dirtScores.courseCount, 1,
  "turf runs must not enter the dirt course sample");


const marginRuns = [run("芝", 1800, 2), run("芝", 1800, 3), run("芝", 1800, 4)].map(item => ({
  ...item, marginFetched: true, marginToWinner: 0.1
}));
const marginScores = context.jraHistoryScores({ jraPastRuns: marginRuns });
const expectedRecent = context.weightedRunAverage(marginRuns.slice(0, 3), true);
const expectedAbilityAverage = context.weightedRunAverage(marginRuns.slice(0, 10), true);
const expectedBestAverage = marginRuns.slice(0, 3)
  .map(item => context.jraRunPerformance(item, true))
  .reduce((sum, value) => sum + value, 0) / 3;
const expectedAbility = 15 * (expectedAbilityAverage * 0.8 + expectedBestAverage * 0.2);
assert.ok(Math.abs(marginScores.ability - expectedAbility) < 1e-10,
  "all three recent runs must use margin-aware performance consistently");
assert.ok(expectedRecent > context.weightedRunAverage(marginRuns, false),
  "verified margins should contribute to the historical performance index");

console.log("PASS: JRA course aptitude uses matching surface only; opposite-surface history is excluded.");
