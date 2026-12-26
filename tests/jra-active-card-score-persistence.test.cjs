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
const dom = { raceSurface:{value:"芝"}, raceDistance:{value:"1800m"}, raceDate:{value:"2026-12-06"}, raceType:{value:"平場"}, raceClass:{value:"1勝クラス"} };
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
  effectiveDraw:h=>Math.max(0,Math.min(10,Number(h.draw)||0)),
  effectivePace:h=>Math.max(0,Math.min(10,Number(h.pace)||0)),
  localStorage:{
    setItem:(key,value)=>storage.set(key,String(value)),
    getItem:key=>storage.has(key)?storage.get(key):null,
    removeItem:key=>storage.delete(key)
  },
  render:()=>{}
});
context.horses[0].id="horse-1";context.horses[0].no=1;
for(let offset=1;offset<6;offset++){
  const runs=horse.jraPastRuns.map(run=>({...run,finish:Math.min(12,Number(run.finish)+offset),cornerPositions:run.cornerPositions.map(position=>Math.min(12,position+offset))}));
  context.horses.push({...horse,id:"horse-"+(offset+1),no:offset+1,name:"保存採点テスト馬"+(offset+1),jraPastRuns:runs});
}
vm.runInContext(source.slice(classStart,helperStart)+source.slice(helperStart,jockeyStart),context);
const effectiveStart = source.indexOf("function effectiveHistoryField(h,key){");
const effectiveEnd = source.indexOf("function firstRecordedCornerRate(run){", effectiveStart);
assert.ok(effectiveStart >= 0 && effectiveEnd > effectiveStart, "actual effective history field resolver exists");
vm.runInContext(source.slice(effectiveStart,effectiveEnd),context);
const styleStart = source.indexOf("function firstRecordedCornerRate(run){");
const styleEnd = source.indexOf("function inferredRunningStyle(h){", styleStart);
assert.ok(styleStart >= 0 && styleEnd > styleStart, "actual historical style resolver exists");
vm.runInContext(source.slice(styleStart,styleEnd),context);
const rawAbilityStart=source.indexOf("function rawAbility(h){");
const rawAbilityEnd=source.indexOf("\\n",rawAbilityStart);
assert.ok(rawAbilityStart>=0&&rawAbilityEnd>rawAbilityStart,"actual rawAbility scoring function exists");
vm.runInContext(source.slice(rawAbilityStart,rawAbilityEnd),context);
const rawScoreStart=source.indexOf("function rawScore(h){");
const styleLabelStart=source.indexOf("function styleLabel(h){",rawScoreStart);
assert.ok(rawScoreStart>=0&&styleLabelStart>rawScoreStart,"actual total score and JRA rating functions exist");
vm.runInContext(source.slice(rawScoreStart,styleLabelStart),context);
const combosStart=source.indexOf("function combos(arr){");
const combosEnd=source.indexOf("\\n",combosStart);
assert.ok(combosStart>=0&&combosEnd>combosStart,"actual trifecta combination generator exists");
vm.runInContext(source.slice(combosStart,combosEnd),context);
vm.runInContext(source.slice(persistStart,persistEnd),context);
context.persist();

const saved = storage.get("uma_horses");
assert.ok(saved, "the actual app persist() must write the active horse list");
const reloadedHorses = JSON.parse(saved);
assert.equal(reloadedHorses.length,6);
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

// Exercise the same score ordering and 1-axis/5-opponent combination path used by makeTicket.
assert.equal(context.ratingScoringEnabled(),false,"JRA ratings must remain excluded unless every registered horse has a rating");
for(const item of reloadedHorses){
  assert.ok(Number.isFinite(context.rawScore(item))&&Number.isFinite(context.score(item)),
    "every reloaded horse must receive a finite UMA score");
  assert.equal(context.score(item),context.rawScore(item),
    "unrated race must use UMA score only");
}
reloadedHorses[0].ratingSource="JRA公式プレレーティング";
reloadedHorses[0].rating=100;
context.horses=reloadedHorses;
assert.ok(context.ratingPoints(reloadedHorses[0])>0,"partial official rating is detected as reference data");
assert.equal(context.ratingScoringEnabled(),false,"one rated horse must not activate rating points for a partially rated field");
assert.equal(context.score(reloadedHorses[0]),context.rawScore(reloadedHorses[0]),
  "partial JRA rating must not change any horse score");
reloadedHorses.forEach((item,index)=>{item.ratingSource="JRA公式プレレーティング";item.rating=90+index;});
assert.equal(context.ratingScoringEnabled(),true,"rating scoring activates only when all horses have official ratings");
for(const item of reloadedHorses){
  assert.equal(context.score(item),context.rawScore(item)+context.ratingPoints(item),
    "all-horse official ratings must add the verified rating points");
}
const sorted=[...reloadedHorses].sort((a,b)=>context.score(b)-context.score(a));
const axis=sorted[0];
const opponents=sorted.filter(item=>item.id!==axis.id).slice(0,5);
const combinations=context.combos(opponents);
assert.equal(opponents.length,5,"trifecta ticket must select five opponents");
assert.equal(combinations.length,10,"five opponents must produce ten 2-horse combinations");
const ticket=combinations.map(pair=>[axis,...pair].map(item=>Number(item.no)).sort((a,b)=>a-b));
assert.equal(ticket.length,10);
assert.ok(ticket.every(numbers=>numbers.length===3&&new Set(numbers).size===3),
  "every generated trifecta ticket must contain three distinct horse numbers");
console.log("PASS persist -> reload -> JRA/UMA score -> ranking -> 1-axis trifecta combinations, including all-horse rating gate.");
