const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const app = fs.readFileSync("app.js", "utf8");
const match = app.match(/function persist\(\)\s*\{[\s\S]*?\n\}/);
assert.ok(match, "persist() must exist");

const source = match[0];
assert.match(source, /localStorage\.setItem\('uma_horses',payload\)/);
assert.match(source, /uma_margin_backtest_archive_v1/);
assert.match(source, /uma_jra_race_data_cache_v1/);
assert.match(source, /uma_jra_race_field_cache_v1/);
assert.match(source, /localStorage\.removeItem\(key\)/);
assert.match(source, /localStorage\.setItem\('uma_horses',payload\);\s*\}\s*render\(\);/);

const store = new Map([
  ["uma_margin_backtest_archive_v1", "large-optional-archive"],
  ["uma_jra_race_data_cache_v1", "large-optional-race-cache"],
  ["uma_jra_race_field_cache_v1", "large-optional-field-cache"]
]);
let firstWrite = true;
const localStorage = {
  setItem(key, value) {
    if (key === "uma_horses" && firstWrite) {
      firstWrite = false;
      throw new Error("QuotaExceededError");
    }
    store.set(key, String(value));
  },
  getItem(key) { return store.has(key) ? store.get(key) : null; },
  removeItem(key) { store.delete(key); }
};
let renderCount = 0;
const horses = [{
  no: 1,
  name: "検証用ホース",
  jraPastRuns: [{
    date: "2026年12月01日",
    finish: 2,
    marginFetched: true,
    marginToWinner: 0.2,
    paceFetched: true,
    cornerPositions: [3, 2],
    cornerNumbers: [3, 4],
    last3F: 34.5,
    lapTimes: [12.1, 11.2, 11.4, 11.6, 11.5, 11.8]
  }]
}];
const context = vm.createContext({localStorage, horses, render: () => { renderCount++; }});
vm.runInContext(source, context);
context.persist();

const saved = localStorage.getItem("uma_horses");
assert.ok(saved, "horse data must be persisted after quota recovery");
const restored = JSON.parse(saved);
assert.equal(restored.length, 1);
assert.equal(restored[0].name, "検証用ホース");
assert.equal(restored[0].jraPastRuns.length, 1);
assert.equal(restored[0].jraPastRuns[0].marginFetched, true);
assert.equal(restored[0].jraPastRuns[0].paceFetched, true);
assert.deepEqual(restored[0].jraPastRuns[0].cornerPositions, [3, 2]);
assert.deepEqual(restored[0].jraPastRuns[0].lapTimes, [12.1, 11.2, 11.4, 11.6, 11.5, 11.8]);
assert.equal(localStorage.getItem("uma_margin_backtest_archive_v1"), null);
assert.equal(localStorage.getItem("uma_jra_race_data_cache_v1"), null);
assert.equal(localStorage.getItem("uma_jra_race_field_cache_v1"), null);
assert.equal(renderCount, 1);

// Simulate a fresh app load: the persisted race card and JRA history must reconstruct unchanged.
const reloadedHorses = JSON.parse(localStorage.getItem("uma_horses") || "[]");
assert.equal(reloadedHorses[0].jraPastRuns[0].marginToWinner, 0.2);
assert.equal(reloadedHorses[0].jraPastRuns[0].last3F, 34.5);

console.log("PASS JRA horse history persistence/reload; quota recovery removes only optional caches and preserves the race card, margin, corner and lap data.");
