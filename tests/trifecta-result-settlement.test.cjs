const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const source=fs.readFileSync("app.js","utf8");
const start=source.indexOf("function applyTrifectaRaceResult(");
const end=source.indexOf("function trifectaPayoutEstimate(",start);
assert.ok(start>=0&&end>start,"result settlement helper exists");
const context=vm.createContext({Array,Number,Set,Error,Date});
vm.runInContext(source.slice(start,end),context);
const race={snapshots:[
 {fieldSize:16,combinations:[{numbers:[3,7,9],odds:15.2},{numbers:[3,7,10],odds:22.4}],ticket:{combinations:[[3,7,9],[3,7,10],[1,2,3]],unit:100}},
 {fieldSize:16,combinations:[{numbers:[3,7,9],odds:18.4},{numbers:[3,7,10],odds:25.1}],ticket:{combinations:[[1,2,3]],unit:200}}
]};
const result=context.applyTrifectaRaceResult(race,[{numbers:[9,3,7],payoutPer100:7580},{numbers:[10,3,7],payoutPer100:12400}],"2026-12-15T00:00:00Z");
assert.equal(result.winningCombinations.length,2);
assert.deepEqual(JSON.parse(JSON.stringify(race.result.winningNumbers)),[3,7,9]);
assert.equal(race.snapshots[0].resultEvaluation.ticketHit,true);
assert.equal(race.snapshots[0].resultEvaluation.stake,300);
assert.equal(race.snapshots[0].resultEvaluation.payout,19980);
assert.equal(race.snapshots[0].resultEvaluation.returnRate,6660);
assert.equal(race.snapshots[1].resultEvaluation.ticketHit,false);
assert.equal(race.snapshots[1].resultEvaluation.payout,0);
assert.throws(()=>context.applyTrifectaRaceResult(race,[{numbers:[1,1,3],payoutPer100:100}]),"duplicate numbers rejected");
assert.throws(()=>context.applyTrifectaRaceResult(race,[{numbers:[1,2,17],payoutPer100:100}]),"out-of-field numbers rejected");
assert.throws(()=>context.applyTrifectaRaceResult(race,[{numbers:[1,2,3],payoutPer100:0}]),"invalid payout rejected");
assert.throws(()=>context.applyTrifectaRaceResult(race,[{numbers:[1,2,3],payoutPer100:100},{numbers:[3,2,1],payoutPer100:200}]),"duplicate winning combination rejected");

const panelStart=source.indexOf("function renderTrifectaArchiveSettlementPanel()");
const panelEnd=source.indexOf("function wireTrifectaArchiveSettlementPanel()",panelStart);
assert.ok(panelStart>=0&&panelEnd>panelStart,"archived-race result panel exists");
const panelContext=vm.createContext({
 Array,Number,Set,Error,Date,
 readTrifectaOddsArchive:()=>({races:[{key:"2026-12-14|中山|11R",date:"2026-12-14",venue:"中山",raceNo:"11R",result:{winningCombinations:[{numbers:[3,7,9],payoutPer100:7580},{numbers:[3,7,10],payoutPer100:12400}]},snapshots:[{fieldSize:16,combinations:[],horseScores:[],resultEvaluation:{winningOdds:[{numbers:[3,7,9],odds:15.2}],ticketHit:true,stake:200,payout:7580,returnRate:3790}}]}]}),
 currentOddsRaceKey:()=>"2026-12-15|中山|11R",
 esc:value=>String(value)
});
vm.runInContext(source.slice(panelStart,panelEnd),panelContext);
const panel=panelContext.renderTrifectaArchiveSettlementPanel();
assert.match(panel,/trifectaArchiveRace/);
assert.match(panel,/2026-12-14/);
assert.match(panel,/fetchJraTrifectaResult/);
assert.match(panel,/回収率/);
assert.match(panel,/3,790/);
assert.match(panel,/exportTrifectaOddsArchive/);
assert.match(source,/async function fetchJraOfficialTrifectaResult/);
assert.match(source,/JRA公式自動取得/);
assert.doesNotMatch(source,/trifectaWinningCombinations/);
console.log("PASS: trifecta result settlement validates multiple winning combinations and evaluates dead-heat ticket returns.");
