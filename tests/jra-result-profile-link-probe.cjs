(async () => {
  const assert = require("node:assert/strict");
  const raceUrl = "https://jra.jp/JRADB/accessS.html?CNAME=pw01sde1007202604021120261206%2F64";
  const expected = "pw01dud102021105615/51";
  const raceResponse = await fetch(raceUrl, { signal: AbortSignal.timeout(60000) });
  assert.equal(raceResponse.status, 200, "JRA result page must be reachable");
  const raceBytes = await raceResponse.arrayBuffer();
  const raceHtml = new TextDecoder("shift_jis").decode(raceBytes);
  const rows = [...raceHtml.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(match => match[1]);
  const targetRow = rows.find(row => /ミッキーファイト/.test(row));
  assert.ok(targetRow, "Target horse row must exist in JRA result HTML");
  const anchors = [...targetRow.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)];
  const targetAnchor = anchors.find(match => /ミッキーファイト/.test(match[2].replace(/<[^>]+>/g, "")));
  assert.ok(targetAnchor, "Horse-name anchor must exist in the target result row");
  const href = (targetAnchor[1].match(/href=["']([^"']+)["']/i) || [])[1] || "";
  const decodedHref = href.replace(/&amp;/g, "&");
  const cnameMatch = decodedHref.match(/[?&]CNAME=(pw01dud[^&"'#]+)/i);
  assert.ok(cnameMatch, "Horse-name link must contain a JRA profile CNAME: " + href);
  const actual = decodeURIComponent(cnameMatch[1]);
  assert.equal(actual, expected, "Extracted profile CNAME must match the independently verified JRA profile URL");
  const profileUrl = "https://jra.jp/JRADB/accessU.html?CNAME=" + encodeURIComponent(actual);
  const profileResponse = await fetch(profileUrl, { signal: AbortSignal.timeout(60000) });
  assert.equal(profileResponse.status, 200, "JRA horse profile must be reachable");
  const profileBytes = await profileResponse.arrayBuffer();
  const profileHtml = new TextDecoder("shift_jis").decode(profileBytes);
  assert.match(profileHtml, /ミッキーファイト/, "Fetched profile must identify the same horse");
  assert.match(profileHtml, /出走レース/, "Fetched profile must contain the career-race section");
  console.log(JSON.stringify({
    resultPageStatus: raceResponse.status,
    horseName: "ミッキーファイト",
    horseNumber: 11,
    extractedProfileCname: actual,
    expectedProfileCname: expected,
    profilePageStatus: profileResponse.status,
    profileNameConfirmed: true,
    careerRaceSectionConfirmed: true,
    pass: true
  }, null, 2));
  console.log("PASS: JRA result-row horse link resolves to the correct official horse profile.");
})().catch(error => { console.error(error); process.exitCode = 1; });
