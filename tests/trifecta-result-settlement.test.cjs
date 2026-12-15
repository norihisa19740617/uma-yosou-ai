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
 {fieldSize:16,combinations:[{numbers:[3,7,9],odds:15.2}],ticket:{combinations:[[3,7,9],[1,2,3]],unit:100}},
 {fieldSize:16,combinations:[{numbers:[3,7,9],odds:18.4}],ticket:{combinations:[[1,2,3]],unit:200}}
]};
const result=context.applyTrifectaRaceResult(race,[9,3,7],7580,"2026-12-15T00:00:00Z");
assert.deepEqual(JSON.parse(JSON.stringify(result)),{winningNumbers:[3,7,9],payoutPer100:7580,snapshotCount:2});
assert.equal(race.result.source,"JRA公式結果を確認して手入力");
assert.equal(race.snapshots[0].resultEvaluation.ticketHit,true);
assert.equal(race.snapshots[0].resultEvaluation.stake,200);
assert.equal(race.snapshots[0].resultEvaluation.payout,7580);
assert.equal(race.snapshots[0].resultEvaluation.returnRate,3790);
assert.equal(race.snapshots[1].resultEvaluation.ticketHit,false);
assert.equal(race.snapshots[1].resultEvaluation.payout,0);
assert.throws(()=>context.applyTrifectaRaceResult(race,[1,1,3],100),"duplicate numbers rejected");
assert.throws(()=>context.applyTrifectaRaceResult(race,[1,2,17],100),"out-of-field numbers rejected");
assert.throws(()=>context.applyTrifectaRaceResult(race,[1,2,3],0),"invalid payout rejected");

const panelStart=source.indexOf("function renderTrifectaArchiveSettlementPanel()");
const panelEnd=source.indexOf("function wireTrifectaArchiveSettlementPanel()",panelStart);
assert.ok(panelStart>=0&&panelEnd>panelStart,"archived-race result panel exists");
const panelContext=vm.createContext({
 Array,Number,Set,Error,Date,
 readTrifectaOddsArchive:()=>({races:[{key:"2026-12-14|中山|11R",date:"2026-12-14",venue:"中山",raceNo:"11R",result:{winningNumbers:[3,7,9],payoutPer100:7580},snapshots:[{fieldSize:16,combinations:[],horseScores:[],resultEvaluation:{winningOdds:15.2,ticketHit:true,stake:200,payout:7580,returnRate:3790}}]}]}),
 currentOddsRaceKey:()=>"2026-12-15|中山|11R",
 esc:value=>String(value)
});
vm.runInContext(source.slice(panelStart,panelEnd),panelContext);
const panel=panelContext.renderTrifectaArchiveSettlementPanel();
assert.match(panel,/trifectaArchiveRace/);
assert.match(panel,/2026-12-14/);
assert.match(panel,/3-7-9/);
assert.match(panel,/7580/);\nassert.match(panel,/回収率/);\nassert.match(panel,/3,790/);
assert.match(panel,/exportTrifectaOddsArchive/);

console.log("PASS: trifecta result settlement validates official-result input and evaluates each archived ticket snapshot.");
