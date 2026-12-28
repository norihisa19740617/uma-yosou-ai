const assert = require("node:assert/strict");

(async () => {
  const { jraProfileCandidates, jraProfileBases, jraRaceResultBases, jraRaceEntryBases, jraRaceResultTargets } = await import("../cloudflare-worker/src/index.js");

  const desktopProfileCname = "pw01dud102026100001/01";
  const mobileProfileCname = "sj01ude102023110090/1C";
  const verifiedCraspediaMobile = "sj01ude102022106394/BB";
  const verifiedCraspediaPc = "pw01dud102022106394/46";
  assert.deepEqual(jraProfileCandidates(desktopProfileCname), [desktopProfileCname],
    "desktop profile IDs must not be converted into guessed smartphone IDs");
  assert.deepEqual(jraProfileCandidates(verifiedCraspediaMobile), [verifiedCraspediaMobile, verifiedCraspediaPc],
    "verified smartphone profile CNAME must be attempted before its independently confirmed PC alias");
  assert.deepEqual(jraProfileBases(mobileProfileCname), ["https://app.jra.jp", "https://sp.jra.jp", "https://www.jra.go.jp"],
    "verified smartphone profiles must use app.jra.jp first");
  assert.deepEqual(jraProfileBases(desktopProfileCname), ["https://jra.jp", "https://www.jra.go.jp"],
    "desktop profile IDs must use the verified PC host first");

  const mobileResultCname = "sw01sde0106202605041120261213/02";
  assert.deepEqual(jraRaceResultBases(mobileResultCname), ["https://app.jra.jp", "https://sp.jra.jp", "https://jra.jp", "https://www.jra.go.jp"],
    "smartphone result CNAMEs must use app.jra.jp first");
  assert.deepEqual(jraRaceEntryBases("sw01dde0106202605081120261227/9A"),
    ["https://app.jra.jp", "https://sp.jra.jp", "https://jra.jp", "https://www.jra.go.jp"],
    "smartphone race selection and detailed entries must try both official mobile hosts before PC fallbacks");
  assert.deepEqual(jraRaceEntryBases("pw01dde0106202605041120261213/75"),
    ["https://jra.jp", "https://www.jra.go.jp"],
    "desktop race entries must retain the official PC host order");
  const mobileTargets = jraRaceResultTargets(mobileResultCname);
  assert.deepEqual(mobileTargets.map(item => item.cname), [
    mobileResultCname, mobileResultCname, mobileResultCname, mobileResultCname,
    "pw01sde0106202605041120261213/75", "pw01sde0106202605041120261213/75"
  ], "the exact smartphone CNAME must be tried first, with its independently verified PC alias only as fallback");

  const desktopResultCname = "pw01sde0106202605041020261213/C0";
  const desktopTargets = jraRaceResultTargets(desktopResultCname);
  assert.deepEqual(desktopTargets.map(item => item.cname), [desktopResultCname, desktopResultCname],
    "desktop result CNAME must not be converted by changing only its prefix");
  assert.deepEqual(desktopTargets.map(item => item.base), ["https://jra.jp", "https://www.jra.go.jp"],
    "desktop result CNAMEs must use the verified PC host first");

  const secondMobileResult = "sw01sde1006202605021120261206/D8";
  assert.equal(jraRaceResultTargets(secondMobileResult)[0].cname, secondMobileResult,
    "a second independently verified smartphone CNAME must be passed through unchanged");
  assert.equal(jraRaceResultTargets(secondMobileResult)[0].base, "https://app.jra.jp");

  console.log("JRA smartphone profile/result priority: PASS (verified app host first; no guessed CNAME conversion)");
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
