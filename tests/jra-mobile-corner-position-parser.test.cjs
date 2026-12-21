const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("cloudflare-worker/src/index.js", "utf8");
const match = source.match(/function parseJraCornerPositionsForHorse[\\s\\S]*?\\n}\\n(?=function parseJraRaceMargins)/);
assert.ok(match, "JRA corner-position parser must exist before the result-page parser");
const parseJraCornerPositionsForHorse = vm.runInNewContext("(" + match[0] + ")");

const officialAsoCornerOrder = [
  "1コーナー 6,7,1,9(4,10)5,2,3(11,8)",
  "2コーナー 6,7(1,9)(4,10)5-2,3(11,8)",
  "3コーナー 6,7,9(1,4,5,10,8)(2,3)11",
  "4コーナー 6(7,9)(5,10,8)(1,3,11)(2,4)"
].join(" ");

assert.deepEqual(
  JSON.parse(JSON.stringify(parseJraCornerPositionsForHorse(officialAsoCornerOrder, 8))),
  { cornerNumbers: [1, 2, 3, 4], cornerPositions: [10, 10, 4, 4] },
  "メイショウズイウン（馬番8）のJRA公式通過順位は10-10-4-4"
);
assert.deepEqual(
  JSON.parse(JSON.stringify(parseJraCornerPositionsForHorse(officialAsoCornerOrder, 7))),
  { cornerNumbers: [1, 2, 3, 4], cornerPositions: [2, 2, 2, 2] },
  "モンブランミノル（馬番7）のJRA公式通過順位は2-2-2-2"
);
assert.deepEqual(
  JSON.parse(JSON.stringify(parseJraCornerPositionsForHorse(officialAsoCornerOrder, 11))),
  { cornerNumbers: [1, 2, 3, 4], cornerPositions: [10, 10, 11, 7] },
  "モックモック（馬番11）のJRA公式通過順位は10-10-11-7"
);

console.log("PASS JRA mobile corner parser: Aso Stakes official horse positions 8, 7, 11");
