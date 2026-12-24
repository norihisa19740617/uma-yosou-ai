const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("app.js", "utf8");
const helperStart = source.indexOf("const NAR_VENUES=");
const scoreStart = source.indexOf("function jraHistoryScores(h){");
const scoreEnd = source.indexOf("function firstRecordedCornerRate(run){", scoreStart);
const goingStart = source.indexOf("function currentTrackData(){");
const goingEnd = source.indexOf("function effectiveDraw(h){", goingStart);
const classStart = source.indexOf("function normalizeClassName(value){");
const classEnd = source.indexOf("const NAR_VENUES=");
assert(classStart >= 0 && classEnd > classStart && helperStart >= 0 && scoreStart > helperStart && scoreEnd > scoreStart && goingStart > scoreEnd && goingEnd > goingStart,
  "JRA performance and history score helpers exist");

const dom = {
  raceSurface: { value: "芝" },
  raceDistance: { value: "1800m" },
  raceType: { value: "平場" },
  raceClass: { value: "1勝クラス" },
  raceDate: { value: "2026-12-06" }
};
const context = vm.createContext({ Math, Number, Object, String, Array, adjustments: {g1_good:2,g23_good:1,graded_exp:.5,graded_first:0,class_up:-1,unknown:0,same_win:2,same_good:1,same_exp:.5,class_up_first:0,class_up_struggle:-1,class_down:1}, defaultFieldValues: { ability: 8, course: 5, form: 5, pace: 5, condition: 5, jockeyScore: 2, draw: 5, bias: 7 }, $: id => dom[id] });
vm.runInContext(source.slice(classStart, classEnd) + source.slice(helperStart, scoreEnd) + source.slice(goingStart, goingEnd), context);

const ratingStart = source.indexOf("function jraRatingAssessment(h){");
const ratingEnd = source.indexOf("function styleLabel(h){", ratingStart);
assert.ok(ratingStart >= 0 && ratingEnd > ratingStart, "JRA rating score helpers exist");
vm.runInContext(source.slice(ratingStart, ratingEnd), context);

const cutoffStart = source.indexOf("function jraDateKey(value){");
const cutoffEnd = source.indexOf("async function fetchJraHorseProfiles()", cutoffStart);
assert.ok(cutoffStart >= 0 && cutoffEnd > cutoffStart, "historical race date cutoff helper exists");
vm.runInContext(source.slice(cutoffStart, cutoffEnd), context);
const cutoffRuns = context.jraRunsBeforeRaceDate([
  {date:"2026年12月05日"}, {date:"2026年12月06日"},
  {date:"2026年12月13日"}, {date:"invalid"}
], "2026-12-06");
assert.deepEqual(Array.from(cutoffRuns, run => run.date), ["2026年12月05日"],
  "same-day and future horse results must never enter a historical race score");
assert.equal(context.jraRunsBeforeRaceDate([{date:"2026年12月05日"}], "").length, 0,
  "missing target date must fail closed rather than admit unbounded history");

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


dom.raceSurface.value = "芝";
const autoHorse = {
  ability: 8, course: 5, form: 5, manualScoreOverrides: {},
  jraPastRuns: [run("芝", 1800, 2), run("芝", 1800, 3), run("芝", 2000, 4)]
};
const autoScores = context.jraHistoryScores(autoHorse);
assert.equal(context.effectiveHistoryField(autoHorse, "ability"), autoScores.ability,
  "default placeholder ability must yield to verified JRA history");
assert.equal(context.effectiveHistoryField(autoHorse, "form"), autoScores.form,
  "default placeholder form must yield to verified JRA history");
assert.equal(context.effectiveHistoryField(autoHorse, "course"), autoScores.course,
  "default placeholder course score must yield to same-surface JRA history");

const manuallySetHorse = {
  ...autoHorse, ability: 12, course: 0,
  manualScoreOverrides: { ability: true, course: true }
};
assert.equal(context.effectiveHistoryField(manuallySetHorse, "ability"), 12,
  "explicit manual ability override must take priority");
assert.equal(context.effectiveHistoryField(manuallySetHorse, "course"), 0,
  "explicit manual zero must remain a valid override");

const legacyManualHorse = { ...autoHorse, ability: 11, manualScoreOverrides: undefined };
assert.equal(context.effectiveHistoryField(legacyManualHorse, "ability"), 11,
  "legacy non-default manual scores must be preserved");
const legacyDefaultHorse = { ...autoHorse, ability: 8, manualScoreOverrides: undefined };
assert.equal(context.effectiveHistoryField(legacyDefaultHorse, "ability"), autoScores.ability,
  "legacy default placeholders must yield to verified JRA history");

const noTurfCourseHorse = {
  ability: 8, course: 5, form: 5, manualScoreOverrides: {},
  jraPastRuns: [run("ダート", 1800), run("ダート", 1700), run("ダート", 1900)]
};
assert.equal(context.effectiveHistoryField(noTurfCourseHorse, "course"), 5,
  "when same-surface history is unavailable, retain the neutral manual placeholder rather than cross-surface scoring");


const legacyImportedHorse = {
  ability: 0, course: 0, form: 0,
  jraPastRuns: [run("芝", 1800, 2), run("芝", 1800, 3), run("芝", 2000, 4)]
};
const legacyImportedScores = context.jraHistoryScores(legacyImportedHorse);
assert.equal(context.effectiveHistoryField(legacyImportedHorse, "ability"), legacyImportedScores.ability,
  "legacy bulk-import zero placeholders must yield to verified JRA ability");
assert.equal(context.effectiveHistoryField(legacyImportedHorse, "form"), legacyImportedScores.form,
  "legacy bulk-import zero placeholders must yield to verified JRA form");
assert.equal(context.effectiveHistoryField(legacyImportedHorse, "course"), legacyImportedScores.course,
  "legacy bulk-import zero placeholders must yield to same-surface JRA course history");


const classRun = (raceName, finish) => ({...run("芝",1800,finish),raceName});
const inferredClassHorse = {jraPastRuns:[classRun("1勝クラス",4),classRun("1勝クラス",1),classRun("未勝利",1)]};
assert.equal(context.autoClassRecord(inferredClassHorse).key,"same_win",
  "officially parsed same-class win should infer the same-class-win record");
assert.equal(context.classAdjustment(inferredClassHorse),2,
  "automatically inferred class record should enter the existing ability bucket");
assert.equal(context.classAdjustment({...inferredClassHorse,classRecord:"same_good"}),1,
  "manual class record must override automatic inference");
assert.equal(context.autoClassRecord({jraPastRuns:[classRun("未勝利",1)]}).key,"class_up_first",
  "lower-class history should identify a first attempt at the selected higher class");
assert.equal(context.autoClassRecord({jraPastRuns:[classRun("特別競走",2)]}),null,
  "unclassifiable race names must remain unconfirmed rather than guessed");

dom.raceType.value="重賞";
dom.raceClass.value="G1";
const gradedHorse={jraPastRuns:[classRun("GⅠ競走",2),classRun("GⅡ競走",4)]};
assert.equal(context.autoClassRecord(gradedHorse).key,"g1_good",
  "explicit G1 history should infer G1 performance");
dom.raceType.value="平場";
dom.raceClass.value="1勝クラス";

const goingRuns=[
 {...run("芝",1800,1),going:"良"},
 {...run("芝",1800,1),going:"良"},
 {...run("芝",1800,2),going:"良"},
 {...run("芝",1800,10),going:"重"},
 {...run("芝",1800,11),going:"重"}
];
const goingHorse={jraPastRuns:goingRuns};
const wetAssessment=context.autoGoingFitAssessment(goingHorse,"芝","重");
assert.ok(wetAssessment&&wetAssessment.value<0,
  "two or more poor same-surface wet runs should produce a bounded negative going adjustment");
assert.equal(wetAssessment.count,2,"automatic going assessment should report its sample count");
assert.equal(context.autoGoingFitAssessment({jraPastRuns:goingRuns.slice(0,4)},"芝","重"),null,
  "one matching-going run must remain unconfirmed");
context.currentTrackData=()=>({turf:"重",dirt:"重"});
dom.raceSurface.value="芝";
assert.equal(context.goingFitAdjustment({...goingHorse,goingFit:"firm"}),-0.5,
  "manual going preference must override automatic history assessment");
assert.equal(context.goingFitAdjustment({...goingHorse,goingFit:"unknown"}),wetAssessment.value,
  "unknown manual setting should fall back to automatic JRA going history");


const ratedHistoryHorse = {
  jraPastRuns: [
    {date:"2026年12月05日",rating:105,raceName:"ステイヤーズS"},
    {date:"2026年12月06日",rating:120,raceName:"対象当日レース"},
    {date:"2026年12月13日",rating:125,raceName:"未来のレース"},
    {date:"日付不明",rating:130,raceName:"日付不明"}
  ]
};
const historicalRating = context.jraRatingAssessment(ratedHistoryHorse);
assert.equal(historicalRating.rating,105,
  "historical JRA rating must use the best verified rating strictly before the target date");
assert.equal(historicalRating.source,"JRA公式過去走Rt");
assert.equal(context.ratingPoints(ratedHistoryHorse),9.375,
  "historical official rating must enter the existing 15-point conversion");
assert.equal(context.jraRatingAssessment({...ratedHistoryHorse,rating:108,ratingSource:"JRA公式プレレーティング"}).rating,108,
  "a confirmed race-week JRA pre-rating must take precedence over historical run ratings");
dom.raceDate.value="";
assert.equal(context.jraRatingAssessment(ratedHistoryHorse),null,
  "missing target race date must fail closed and not use historical ratings");
dom.raceDate.value="2026-12-06";

console.log("PASS: JRA history and rating scoring, automatic going suitability, class inference, and manual overrides.");
