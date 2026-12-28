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

const run = (jockeyCname, finish) => ({
  jockey:"表示名は照合に使わない", jockeyCname, finish, fieldSize:10,
  surface:"芝", distance:1800, raceName:"3勝クラス", popularity:finish
});
const horse = {
  jockey:"短縮表示名",
  jockeyCname:"JRA-JOCKEY-A",
  jraPastRuns:[
    run("JRA-JOCKEY-A",1), run("JRA-JOCKEY-B",8), run("JRA-JOCKEY-A",2),
    run("JRA-JOCKEY-C",9), run("JRA-JOCKEY-B",7), run("JRA-JOCKEY-A",1)
  ]
};
const result = context.jraJockeyCompatibility(horse);
assert.equal(result.identityVerified,true);
assert.equal(result.matchedCount,3);
assert.equal(result.comparisonCount,3);
assert.ok(result.delta > 0, "same official jockey identity should compare better in the controlled sample");

const noCurrentIdentity = context.jraJockeyCompatibility({...horse,jockeyCname:""});
assert.equal(noCurrentIdentity.identityVerified,false,
  "a display name alone must not be used as a substitute for the official jockey identity");
assert.equal(noCurrentIdentity.matchedCount,0);
assert.equal(noCurrentIdentity.delta,null);

const sameDisplayDifferentIdentity = context.jraJockeyCompatibility({
  jockey:"騎手A", jockeyCname:"JRA-JOCKEY-X",
  jraPastRuns:[run("JRA-JOCKEY-A",1),run("JRA-JOCKEY-B",8),run("JRA-JOCKEY-A",2),run("JRA-JOCKEY-C",9)]
});
assert.equal(sameDisplayDifferentIdentity.matchedCount,0,
  "similar or identical display names must not match when official CNAMEs differ");

const insufficient = context.jraJockeyCompatibility({
  jockey:"短縮表示名", jockeyCname:"JRA-JOCKEY-A",
  jraPastRuns:[run("JRA-JOCKEY-A",1),run("JRA-JOCKEY-B",8),run("JRA-JOCKEY-A",2)]
});
assert.equal(insufficient.delta,null,
  "one comparison ride is insufficient; do not manufacture a compatibility result");
console.log("PASS: jockey compatibility uses exact JRA jockey CNAMEs only; missing IDs and display-name-only matches remain unverified; compatibility remains informational only.");
