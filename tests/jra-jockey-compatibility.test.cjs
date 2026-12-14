const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("app.js", "utf8");
const start = source.indexOf("const NAR_VENUES=");
const end = source.indexOf("function firstRecordedCornerRate(run){", start);
assert.ok(start >= 0 && end > start, "JRA history helpers are present");
const context = vm.createContext({
  Math, Number, Object, String, Array,
  defaultFieldValues: { ability:8, course:5, form:5, pace:5, condition:5, jockeyScore:2, draw:5, bias:7 },
  $: () => ({ value: "芝" })
});
vm.runInContext(source.slice(start, end), context);

const run = (jockey, finish) => ({
  jockey, finish, fieldSize:10, surface:"芝", distance:1800,
  raceName:"3勝クラス", popularity:finish
});
const horse = {
  jockey:"騎手A",
  jraPastRuns:[
    run("騎手A",1), run("騎手B",8), run("騎手A",2),
    run("騎手C",9), run("騎手B",7), run("騎手A",1)
  ]
};
const result = context.jraJockeyCompatibility(horse);
assert.equal(result.matchedCount,3);
assert.equal(result.comparisonCount,3);
assert.ok(result.delta > 0, "same-jockey historical performance should compare better in the controlled sample");
assert.equal(context.jraJockeyCompatibility({...horse,jockey:""}),null,
  "no current jockey must not produce a compatibility estimate");
const insufficient = context.jraJockeyCompatibility({
  jockey:"騎手A", jraPastRuns:[run("騎手A",1),run("騎手B",8),run("騎手A",2)]
});
assert.equal(insufficient.delta,null,
  "one comparison ride is insufficient; do not manufacture a compatibility result");
console.log("PASS: jockey compatibility requires exact current-rider match and at least two runs for both comparison groups; it remains informational only.");
