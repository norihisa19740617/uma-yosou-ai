const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("app.js", "utf8");
const persistStart = source.indexOf("function persist(){");
const persistEnd = source.indexOf("function esc(s)", persistStart);
assert.ok(persistStart >= 0 && persistEnd > persistStart, "real app persist() implementation exists");
const classStart = source.indexOf("function normalizeClassName(value){");
const helperStart = source.indexOf("const NAR_VENUES=");
const jockeyStart = source.indexOf("function jraJockeyCompatibility(h){");
assert.ok(classStart >= 0 && helperStart > classStart && jockeyStart > helperStart,
  "real JRA history scoring helpers exist");

const storage = new Map();
const dom = { raceSurface:{value:"芝"}, raceDistance:{value:"1800m"}, raceType:{value:"平場"}, raceClass:{value:"1勝クラス"} };
const horse = {
  name:"保存採点テスト馬", ability:8, course:5, form:5, manualScoreOverrides:{},
  jraPastRuns:[1,2,3].map((finish,index)=>({
    date:"2026年12月"+String(5-index).padStart(2,"0")+"日",
    surface:"芝", distance:1800, finish, fieldSize:12, popularity:3,
    raceName:"1勝クラス", going:"良", jockey:"テスト騎手",
    marginFetched:true, marginToWinner:0.2,
    paceFetched:true, cornerNumbers:[3,4], cornerPositions:[5+index,4+index],
    last3F:34.5+index/10, lapTimes:[12.1,11.2,11.4,11.6,11.5,11.8]
  }))
};
const context = vm.createContext({
  Math, Number, Object, String, Array, JSON,
  adjustments:{g1_good:2,g23_good:1,graded_exp:.5,graded_first:0,class_up:-1,unknown:0,
    same_win:2,same_good:1,same_exp:.5,class_up_first:0,class_up_struggle:-1,class_down:1},
  defaultFieldValues:{ability:8,course:5,form:5,pace:5,condition:5,jockeyScore:2,draw:5,bias:7},
  $:id=>dom[id],
  horses:[horse],
  localStorage:{
    setItem:(key,value)=>storage.set(key,String(value)),
    getItem:key=>storage.has(key)?storage.get(key):null,
    removeItem:key=>storage.delete(key)
  },
  render:()=>{}
});
vm.runInContext(source.slice(classStart,helperStart)+source.slice(helperStart,jockeyStart),context);
const effectiveStart = source.indexOf("function effectiveHistoryField(h,key){");
const effectiveEnd = source.indexOf("function firstRecordedCornerRate(run){", effectiveStart);
assert.ok(effectiveStart >= 0 && effectiveEnd > effectiveStart, "actual effective history field resolver exists");
vm.runInContext(source.slice(effectiveStart,effectiveEnd),context);
const styleStart = source.indexOf("function firstRecordedCornerRate(run){");
const styleEnd = source.indexOf("function inferredRunningStyle(h){", styleStart);
assert.ok(styleStart >= 0 && styleEnd > styleStart, "actual historical style resolver exists");
vm.runInContext(source.slice(styleStart,styleEnd),context);
vm.runInContext(source.slice(persistStart,persistEnd),context);
context.persist();

const saved = storage.get("uma_horses");
assert.ok(saved, "the actual app persist() must write the active horse list");
const reloadedHorses = JSON.parse(saved);
assert.equal(reloadedHorses.length,1);
const reloadedHorse = reloadedHorses[0];
assert.equal(reloadedHorse.jraPastRuns.length,3);
assert.equal(reloadedHorse.jraPastRuns[0].marginFetched,true);
assert.equal(reloadedHorse.jraPastRuns[0].paceFetched,true);
assert.deepEqual(reloadedHorse.jraPastRuns[0].cornerNumbers,[3,4]);
assert.deepEqual(reloadedHorse.jraPastRuns[0].cornerPositions,[5,4]);
assert.ok(Array.isArray(reloadedHorse.jraPastRuns[0].lapTimes));

const scores = context.jraHistoryScores(reloadedHorse);
assert.ok(scores && Number.isFinite(scores.ability) && Number.isFinite(scores.form),
  "reloaded JRA history must produce valid app ability/form scores");
assert.equal(context.effectiveHistoryField(reloadedHorse,"ability"),scores.ability,
  "reloaded JRA history ability must reach the actual app scoring field");
assert.equal(context.effectiveHistoryField(reloadedHorse,"form"),scores.form,
  "reloaded JRA history form must reach the actual app scoring field");
assert.equal(context.historicalStyleProfile(reloadedHorse).source,"JRA過去走",
  "reloaded official corner data must reach historical running-style analysis");

console.log("PASS actual persist() -> localStorage JSON -> reload -> JRA ability/form/style scoring.");
