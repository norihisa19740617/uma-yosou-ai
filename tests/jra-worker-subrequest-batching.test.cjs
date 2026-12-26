const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const worker = fs.readFileSync(path.join(root, "cloudflare-worker/src/index.js"), "utf8");
const app = fs.readFileSync(path.join(root, "app.js"), "utf8");
const workflow = fs.readFileSync(path.join(root, ".github/workflows/validate-uma-source.yml"), "utf8");

assert.match(worker, /cnames\.length\s*>\s*2[^\n]*プロフィール取得対象は1〜2頭/);
assert.match(worker, /cnames\\.length\\s*>\\s*1[^\\n]*着差取得対象は1レースずつ/);
assert.match(worker, /for\s*\(let i=0; i<valid\.length; i\+=2\)/);
assert.match(app, /for\(let i=0;i<targets\.length;i\+=2\)/);
assert.match(app, /for\(let i=0;i<missingFieldProfiles\.length;i\+=2\)/);
assert.match(app, /missingFieldProfiles\.slice\(i,i\+2\)/);
assert.doesNotMatch(app, /missingFieldProfiles\.slice\(i,i\+18\)/);
assert.match(app, /normalizeHorseName\(horse\.name\)!==normalizeHorseName\(profile\.name\)/);
assert.match(app, /horse\.jraProfileSourceHost=profile\.sourceHost/);
assert.match(app, /for\(let i=0;i<missingRaceCnames\.length;i\+\+\)/);
assert.match(app, /for\(let j=0;j<missingArchiveRaceCnames\.length;j\+\+\)/);
assert.match(app, /missingArchiveRaceCnames\.slice\(j,j\+1\)/);
assert.match(app, /try\{saveMarginArchive\(\[\.\.\.archiveMap\.values\(\)\]\);\}\s*catch\{archiveSaveWarning=/);
assert.match(app, /catch\{archiveSaveWarning=[\s\S]*?persist\(\);/);
assert.match(app, /\+fieldExpansionMessage\+archiveSaveWarning/);
assert.match(workflow, /for \(let i=0;i<linked\.length;i\+=2\)/);
assert.match(workflow, /for\(let i=0;i<raceCnames\.length;i\+\+\)/);

console.log("PASS Cloudflare Worker subrequest budget: profile batches of 2 and margin batches of 1 across Worker, app and live validation");
