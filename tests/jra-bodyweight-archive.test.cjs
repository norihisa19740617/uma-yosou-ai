const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("app.js", "utf8");
const helperStart = source.indexOf("function jraBodyWeightHistory(h){");
const helperEnd = source.indexOf("function jraGoingHistory(h){", helperStart);
const compactStart = source.indexOf("function compactMarginArchive(items){");
const compactEnd = source.indexOf("function saveMarginArchive(items){", compactStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, "bodyweight history helper exists");
assert.ok(compactStart >= 0 && compactEnd > compactStart, "archive compactor exists");
const context = vm.createContext({Array, Number, String});
vm.runInContext(source.slice(helperStart, helperEnd), context);
vm.runInContext(source.slice(compactStart, compactEnd), context);
const horse = {jraPastRuns:[
  {date:"2026/12/01",bodyWeight:502,carriedWeight:57},
  {date:"2026/11/01",bodyWeight:498,carriedWeight:57},
  {date:"2026/10/01",bodyWeight:null,carriedWeight:56}
]};
const history = context.jraBodyWeightHistory(horse);
assert.equal(history.latest,502);
assert.equal(history.previous,498);
assert.equal(history.delta,4);
assert.equal(history.count,2);
const compact = context.compactMarginArchive([{profileCname:"test",name:"馬",jraPastRuns:horse.jraPastRuns}]);
assert.equal(compact[0].jraPastRuns[0].bodyWeight,502, "archive compaction must retain official body weight");
assert.equal(compact[0].jraPastRuns[0].carriedWeight,57, "archive compaction must retain carried weight");
assert.equal(context.jraBodyWeightHistory({jraPastRuns:[{bodyWeight:null}]}),null,
  "missing body weight must remain unconfirmed");
console.log("PASS: official historical body weights and carried weights survive archive compaction; trend display uses only available runs.");
