const assert = require("node:assert/strict");

(async () => {
  const { parseNetkeibaRaceEntries } = await import("../cloudflare-worker/src/index.js");
  const rows = [];
  for (let no = 1; no <= 16; no++) {
    const frame = Math.ceil(no / 2);
    rows.push(
      '<tr class="HorseList" id="tr_' + (no + 1) + '">' +
      '<td class="Waku' + frame + ' Txt_C"><span>' + frame + '</span></td>' +
      '<td class="Umaban' + no + ' Txt_C">' + no + '</td>' +
      '<td class="CheckMark Horse_Select"></td>' +
      '<td class="HorseInfo"><span class="HorseName"><a href="/horse/202600000' + no + '/" title="テストホース' + no + '">テストホース' + no + '</a></span></td>' +
      '<td class="Barei">牡4</td>' +
      '<td class="Dredging Txt_C">57.0</td>' +
      '<td class="Jockey"><a title="テスト騎手' + no + '">テスト騎手' + no + '</a></td>' +
      '<td class="Trainer">テスト厩舎</td>' +
      '</tr>'
    );
  }
  // 実ページに含まれる、馬番・馬名のない空行2件も安全に除外する。
  rows.push('<tr class="HorseList" id="tr_18"><td class="HorseInfo"></td></tr>');
  rows.push('<tr class="HorseList" id="tr_19"><td class="HorseInfo"></td></tr>');
  const html = '<table class="Shutuba_Table"><tbody>' + rows.join("") + '</tbody></table>';
  const parsed = parseNetkeibaRaceEntries(html, 16);
  assert.equal(parsed.complete, true);
  assert.equal(parsed.candidateRows, 18);
  assert.equal(parsed.parsedCount, 16);
  assert.equal(parsed.entries[0].no, "1");
  assert.equal(parsed.entries[0].name, "テストホース1");
  assert.equal(parsed.entries[0].jockey, "テスト騎手1");
  assert.equal(parsed.entries[0].frameNo, "1");
  assert.equal(parsed.entries[0].sexAge, "牡4");
  assert.equal(parsed.entries[0].weightCarried, "57.0");

  const duplicateHtml = html.replace('class="Umaban16 Txt_C">16', 'class="Umaban1 Txt_C">1');
  assert.equal(parseNetkeibaRaceEntries(duplicateHtml, 16).complete, false);

  const missingJockeyHtml = html.replace('<td class="Jockey"><a title="テスト騎手8">テスト騎手8</a></td>', '<td class="Jockey"></td>');
  const missing = parseNetkeibaRaceEntries(missingJockeyHtml, 16);
  assert.equal(missing.complete, false);
  assert.equal(missing.skipped.length, 1);

  console.log("Netkeiba parser: 16 runners, 2 blank rows, unique numbers and required jockey fields OK");
})().catch(error => { console.error(error); process.exitCode = 1; });
