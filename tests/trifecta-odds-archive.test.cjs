const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("app.js", "utf8");
const start = source.indexOf("const TRIFECTA_ODDS_ARCHIVE_KEY=");
const end = source.indexOf("function trifectaPayoutEstimate(", start);
assert.ok(start >= 0 && end > start, "odds archive helpers exist");
const store = new Map();
const context = vm.createContext({
  Number, Math, Date, Blob: class Blob {}, URL: { createObjectURL(){return "blob:test";}, revokeObjectURL(){} },
  document: { createElement(){return {click(){},remove(){}};}, body:{appendChild(){}} },
  localStorage: { getItem(key){return store.get(key) ?? null;}, setItem(key,value){store.set(key,value);} },
  readStoredJson(key,fallback){try{return JSON.parse(store.get(key)||"null")||fallback;}catch{return fallback;}},
  horses:[{no:1,name:"Horse A"},{no:2,name:"Horse B"},{no:3,name:"Horse C"}],
  score(h){return h.no*10+0.25;}, rawScore(h){return h.no*8;},
  $("id"){return {value:"200"};},
  trifectaOddsState:null,lastTicketNumbers:[],lastTicketRaceKey:""
});
vm.runInContext(source.slice(start,end),context);
function snapshot(key,time,odds){
 context.trifectaOddsState={key,date:"2026-12-15",venue:"中山",raceNo:"11R",fieldSize:16,fetchedAt:time,combinations:[{numbers:[1,2,3],odds}]};
 context.lastTicketNumbers=[];context.lastTicketRaceKey="";
 assert.equal(context.archiveTrifectaOddsSnapshot(),true);
}
snapshot("2026-12-15|中山|11R","2026-12-15T01:00:00.000Z",10);
snapshot("2026-12-15|中山|11R","2026-12-15T01:10:00.000Z",12);
snapshot("2026-12-15|中山|11R","2026-12-15T01:20:00.000Z",15);
let archive=JSON.parse(store.get("uma_trifecta_odds_archive_v1"));
assert.equal(archive.races.length,1);
assert.equal(archive.races[0].snapshots.length,2);
assert.equal(archive.races[0].snapshots[0].fetchedAt,"2026-12-15T01:00:00.000Z");
assert.equal(archive.races[0].snapshots[1].fetchedAt,"2026-12-15T01:20:00.000Z");
assert.equal(archive.races[0].snapshots[1].horseScores[1].score,20.25);
context.lastTicketRaceKey="2026-12-15|中山|11R";
context.lastTicketNumbers=[[1,2,3],[1,2,4]];
assert.equal(context.attachTicketToTrifectaOddsArchive(),true);
archive=JSON.parse(store.get("uma_trifecta_odds_archive_v1"));
assert.equal(archive.races[0].snapshots[1].ticket.combinations.length,2);
for(let i=0;i<24;i++){
 context.trifectaOddsState={key:"2026-12-"+String(i+1).padStart(2,"0")+"|東京|1R",fetchedAt:"2026-12-"+String(i+1).padStart(2,"0")+"T00:00:00.000Z",combinations:[{numbers:[1,2,3],odds:20}]};
 context.archiveTrifectaOddsSnapshot();
}
archive=JSON.parse(store.get("uma_trifecta_odds_archive_v1"));
assert.equal(archive.races.length,20,"archive retains at most 20 races");
assert.ok(archive.races.every(r=>r.snapshots.length<=2),"archive retains at most two snapshots per race");
console.log("PASS: odds archive retains first/latest snapshots, score and ticket context, and applies storage caps.");
