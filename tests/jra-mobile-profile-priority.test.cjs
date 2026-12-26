const assert = require("node:assert/strict");

(async () => {
  const { jraProfileCandidates, jraProfileBases, jraRaceResultBases, jraRaceResultTargets } = await import("../cloudflare-worker/src/index.js");

  const desktopCname = "pw01dud102026100001/01";
  const mobileCname = "sj01ude102026100001/01";
  assert.deepEqual(jraProfileCandidates(desktopCname), [mobileCname, desktopCname],
    "an equivalent official smartphone CNAME must be attempted before the desktop CNAME");
  assert.deepEqual(jraProfileBases(mobileCname), ["https://sp.jra.jp", "https://www.jra.go.jp", "https://app.jra.jp"],
    "the JRA official smartphone site must be the first profile host, with the official app host only as fallback");
  assert.deepEqual(jraProfileBases(desktopCname), ["https://www.jra.go.jp", "https://jra.jp"],
    "desktop profile hosts remain available only after the mobile CNAME path");

  const resultCname = "sw01sde1009202206070320221224/5C";
  assert.deepEqual(jraRaceResultBases(resultCname), ["https://sp.jra.jp", "https://www.jra.go.jp", "https://app.jra.jp", "https://jra.jp"],
    "official smartphone result pages must be attempted before the app host fallback");

  const historicalDesktopResult = "pw01sde0106202605041120261213/75";
  const resultTargets = jraRaceResultTargets(historicalDesktopResult);
  assert.equal(resultTargets[0].cname, historicalDesktopResult.replace(/^pw01sde/, "sw01sde"));
  assert.equal(resultTargets[0].base, "https://sp.jra.jp",
    "a historical PC result CNAME must be converted to its official smartphone equivalent and tried first");
  assert.equal(resultTargets.at(-1).cname, historicalDesktopResult,
    "the original PC CNAME must remain as a fallback");

  const alreadyMobile = "sj01ude102022106610/02";
  assert.deepEqual(jraProfileCandidates(alreadyMobile), [alreadyMobile],
    "an official smartphone CNAME must not be rewritten or demoted");
  assert.equal(jraProfileBases(alreadyMobile)[0], "https://sp.jra.jp");

  console.log("JRA smartphone profile priority: PASS (mobile CNAME and sp.jra.jp precede desktop fallbacks)");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
