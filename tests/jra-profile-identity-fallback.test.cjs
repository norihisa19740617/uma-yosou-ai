const assert = require("node:assert/strict");

(async () => {
  const { getJraHorseProfiles, jraProfileCandidates } = await import("../cloudflare-worker/src/index.js");
  const originalFetch = global.fetch;
  const OriginalTextDecoder = global.TextDecoder;
  const calls = [];

  const historyTable = `
    <table><tr>
      <td>2024年1月1日 中山 芝1600m 良 16頭 <a href="/JRADB/accessS.html?CNAME=pw01sde1001202406010101010101/01">新馬</a></td>
      <td>1着 1人気 1:34.5 480kg 55.0</td>
    </tr></table>`;
  const pageWithoutName = historyTable;
  const pageWithName = `<h1>競走馬情報</h1><div class="bamei">テストホース</div><div>Craspedia(JPN)</div><p>放牧</p><h2>プロフィール</h2>${historyTable}`;
  // Some JRA profile responses expose the same visible title/name/status
  // sequence in generic containers instead of h1/h2 headings.
  const pageWithFlatName = `<div>競走馬情報</div><div>クラスペディア</div><div>Craspedia(JPN)</div><p>放牧</p><div>プロフィール</div>${historyTable}`;

  global.TextDecoder = class {
    decode(bytes) { return Buffer.from(bytes).toString("utf8"); }
  };
  global.fetch = async input => {
    const url = new URL(String(input));
    calls.push(url.hostname);
    if (url.hostname === "jra.jp") return new Response(pageWithoutName, { status: 200 });
    if (url.hostname === "www.jra.go.jp") return new Response(pageWithName, { status: 200 });
    return new Response("not found", { status: 404 });
  };

  try {
    const [profile] = await getJraHorseProfiles(["pw01dud102026100001/01"]);
    assert.equal(profile.ok, true, "profile retrieval should continue after a 200 response without horse identity");
    assert.equal(profile.name, "テストホース");
    assert.equal(profile.sourceHost, "www.jra.go.jp", "the valid PC profile should be used after the unusable first official PC host");
    assert.deepEqual(calls.slice(0, 3), ["jra.jp", "jra.jp", "www.jra.go.jp"],
      "an incomplete HTTP-200 response is retried once on the same official host");
    assert.deepEqual(profile.attemptedHosts.map(item => item.host), ["jra.jp", "www.jra.go.jp"]);
    assert.equal(profile.runs.length, 1);
    console.log("PASS JRA profile identity fallback: HTTP-200 page without horse name is rejected; next official PC host is tried");

    calls.length=0;
    global.fetch = async input => {
      const url = new URL(String(input));
      calls.push(url.hostname);
      if (url.hostname === "app.jra.jp") return new Response(pageWithoutName, { status: 200 });
      if (url.hostname === "sp.jra.jp") return new Response(pageWithFlatName, { status: 200 });
      return new Response("not found", { status: 404 });
    };
    const [mobileProfile] = await getJraHorseProfiles(["sj01ude102022106394/BB"]);
    assert.equal(mobileProfile.ok, true, "mobile profile should parse identity from visible text when heading tags differ");
    assert.equal(mobileProfile.name, "クラスペディア");
    assert.equal(mobileProfile.sourceHost, "sp.jra.jp");
    assert.deepEqual(calls.slice(0, 3), ["app.jra.jp", "app.jra.jp", "sp.jra.jp"],
      "an incomplete mobile HTTP-200 response is retried before the next official host");
    assert.equal(mobileProfile.runs.length, 1);
    console.log("PASS JRA profile identity fallback: visible horse-name text is parsed when heading/container markup differs");

    calls.length=0;
    const mobileCname="sj01ude102022106394/BB";
    const verifiedPcCname="pw01dud102022106394/46";
    global.fetch = async input => {
      const url = new URL(String(input));
      const cname=url.searchParams.get("CNAME");
      calls.push({host:url.hostname,cname});
      if (url.hostname === "app.jra.jp" || url.hostname === "sp.jra.jp") {
        return new Response("forbidden", { status:403 });
      }
      if (url.hostname === "www.jra.go.jp" && cname === mobileCname) {
        return new Response("<html>パラメータエラー</html>", { status:200 });
      }
      if (url.hostname === "jra.jp" && cname === verifiedPcCname) {
        return new Response(pageWithName, { status:200 });
      }
      return new Response("not found", { status:404 });
    };
    const [aliasProfile] = await getJraHorseProfiles([mobileCname]);
    assert.equal(aliasProfile.ok, true, "verified PC profile alias should be used after mobile CNAME hosts fail");
    assert.equal(aliasProfile.name, "テストホース");
    assert.equal(aliasProfile.resolvedProfileCname, verifiedPcCname);
    assert.equal(aliasProfile.sourceHost, "jra.jp");
    assert.deepEqual(calls.slice(0, 3).map(item=>item.cname), [mobileCname,mobileCname,mobileCname],
      "the original mobile CNAME must be tried before the PC alias");
    assert.ok(calls.some(item=>item.host==="jra.jp"&&item.cname===verifiedPcCname),
      "the independently verified PC alias must be tried without changing CNAME prefixes");
    assert.equal(aliasProfile.runs.length, 1);
    console.log("PASS JRA profile identity fallback: verified PC CNAME is used only after smartphone hosts fail");

    const capellaProfileAliases = [
      ["sj01ude102022106610/02",["sj01ude102022106610/02","pw01dud102022106610/8D"]],
      ["sj01ude102021110164/D1",["sj01ude102021110164/D1","pw01dud102021110164/5C"]],
      ["sj01ude102019102238/A3",["sj01ude102019102238/A3","pw01dud102019102238/2E"]],
      ["sj01ude102020103876/91",["sj01ude102020103876/91","sj01ude002020103876/AA","pw01dud102020103876/1C"]],
      ["sj01ude102023100496/C4",["sj01ude102023100496/C4","pw01dud102023100496/4F"]],
      ["sj01ude102022100490/86",["sj01ude102022100490/86","sj01ude002022100490/9F","pw01dud102022100490/11"]]
    ];
    for(const [mobileCname,expectedCandidates] of capellaProfileAliases){
      assert.deepEqual(jraProfileCandidates(mobileCname),expectedCandidates,
        "official mobile CNAME must be tried first, then only its independently verified mobile/PC aliases");
    }
    console.log("PASS JRA Capella profile aliases: all six exact mobile-to-PC CNAME pairs verified from official PC/mobile result pages");

    calls.length=0;
    const primaryMondoCname="sj01ude102020103876/91";
    const alternateMondoCname="sj01ude002020103876/AA";
    const mondoPage=pageWithName.replace("テストホース","モンドプリューム").replace("Craspedia(JPN)","Mondo Plume");
    global.fetch=async input=>{
      const url=new URL(String(input));
      const cname=url.searchParams.get("CNAME");
      calls.push({host:url.hostname,cname});
      if(cname===primaryMondoCname)return new Response("forbidden", {status:403});
      if(cname===alternateMondoCname&&url.hostname==="app.jra.jp")return new Response("forbidden",{status:403});
      if(cname===alternateMondoCname&&url.hostname==="sp.jra.jp")return new Response(mondoPage,{status:200});
      return new Response("not found",{status:404});
    };
    const [mondoProfile]=await getJraHorseProfiles([primaryMondoCname]);
    assert.equal(mondoProfile.ok,true,"the second verified mobile CNAME must be attempted before the PC alias");
    assert.equal(mondoProfile.name,"モンドプリューム");
    assert.equal(mondoProfile.resolvedProfileCname,alternateMondoCname);
    assert.equal(mondoProfile.sourceHost,"sp.jra.jp");
    assert.ok(calls.some(item=>item.cname===alternateMondoCname&&item.host==="sp.jra.jp"));
    console.log("PASS JRA Mondo Plume fallback: primary mobile CNAME 403 -> alternate official mobile CNAME resolves the horse profile");
  } finally {
    global.fetch = originalFetch;
    global.TextDecoder = OriginalTextDecoder;
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
