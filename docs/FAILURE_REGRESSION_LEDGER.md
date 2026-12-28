# UMA予想AI 再発防止台帳

この台帳は、過去の調査・実装・検証で確認された失敗を、会話上の注意ではなく回帰テストと運用ルールで再発防止するための記録です。

## 運用ルール

- 「取得できない」「照合できない」を「データが存在しない」と読み替えない。
- 公式ページ・リンク先・PDF・別ドメイン・モバイル版など、データの別経路を調査する。
- HTTP応答、最終URL、HTML構造、文字コード、CNAME形式、馬名・馬番を確認して原因を切り分ける。
- 取得できたデータは、解析・正規化・照合・採点反映まで別々に検証する。
- 修正した原因には必ず再現テストを追加し、CIで実行する。
- テストが通っても、実データ確認やAndroid実機確認が未実施なら完了扱いにしない。
- 外部サイトの403/429はアクセス制限の事実として記録し、データ不存在の証拠にしない。別の公式URL・PDF・保存済みデータ経路を調査する。

## 確認済みの失敗と防止策

| ID | 発生した問題 | 根本原因 | 再発防止 |
|---|---|---|---|
| JRA-001 | `pw`形式の過去レース結果を取得できなかった | 結果ページに誤ったホストを使用。正しくは `https://jra.jp` | CNAME接頭辞別ホスト解決テスト |
| JRA-002 | `sw`形式の結果・`sj01ude`プロフィールを取得できなかった | モバイルJRAページに誤ったホストを使用。正しくは `https://app.jra.jp` | `sw`結果とモバイルプロフィールのホスト回帰テスト |
| JRA-003 | モンドプリュームの結果行を馬名未照合と誤認した | 公式結果上の「除外」を通常の着順行と同じ照合対象にした | 除外・取消・中止・失格を非該当として区別し、欠損扱いしない |
| JRA-004 | 着差表記を数値化できない行でコーナー情報まで失う危険があった | 着差解析とコーナー解析を一体化していた | 着差が解析不能でもコーナー・ラップ情報を独立保存するテスト |

## 2026-12-24 時点の実データ検証

対象: 2026-12-13 中山11R カペラS、2026-12-06 中山11R ラピスラズリS。

- 出走馬: 両レースとも16/16。
- JRA公式プロフィール・過去走: 両レースとも16/16。
- 12/13: 着差照合116/116、ペース情報119/119、結果ページ74件取得、未照合0件。
- 12/06: 着差照合156/156、ペース情報156/156、結果ページ107件取得、未照合0件。
- アプリ採点への反映: 12/13は16/16頭、着差影響50走、脚質傾向14頭、ペース履歴11頭。12/06は16/16頭、着差影響82走、脚質傾向16頭、ペース履歴15頭。
- 同日・未来の結果が過去走採点に混入していないことを確認。
- 2026-12-24 のGitHub Actions run 51581076576 は成功。上記の実データ統合検証を含む。

## 未完了・注意事項

- モバイル結果ページの「除外」等を、プロフィール過去走と結果ページ照合の両方で一貫して保持する修正を追加中。今回の回帰テストでCI確認する。
- JRA公式アーカイブ一覧の自動取得はCI環境でHTTP 403になる場合がある。PDF URLの解決テストと実PDF取得テストは別々に扱う。
- PR #5 は未マージ。本番Workerへの反映なし。
- Android実機での出馬表表示・全頭確認は別途未完了。CI成功だけで完了扱いしない。

最終更新: 2026-12-24

## 2026-12-24 最新Actions実測の追記（run 51587942773）

上記の「実データ検証」欄に記載した数値は、過去の成功run 51581076576の結果であり、最新runの値として扱わない。最新run 51587942773（job 159445886449）のログを再確認したため、現時点の値を以下に分けて記録する。

- GitHub Actions job: 主要28ステップ成功、歴史的ペーススタイルの長時間バックテスト1ステップは意図的にskip。job全体はsuccess。
- 12/13 カペラS: 出走馬・プロフィール16/16。過去走81ページを対象、76ページ取得。着差110/111、ペース112/113。HTTP 403が5件あり、未取得ページ由来の未照合と、モンドプリュームの除外行に関する馬名未照合が残る。アプリ採点検証は16/16頭、過去走336件、着差情報68件、着差補正影響46走、脚質傾向14頭、ペース履歴11頭。同日・未来結果の混入なし。
- 12/06 ラピスラズリS: 出走馬・プロフィール16/16。過去走107ページを対象、101ページ取得。着差150/150、ペース150/150。HTTP 403が6件あり、該当する過去走ページは未取得のまま。アプリ採点検証は16/16頭、過去走304件、着差情報110件、着差補正影響76走、脚質傾向16頭、ペース履歴15頭。同日・未来結果の混入なし。
- JRA公式PDF: アーカイブPDFフォールバックの別検証では12/13 PDF 2,062,352 bytes、12/06 PDF 702,640 bytesを取得。さらにプレビューWorkerのPDFバイト検証では12/06 PDF 2,217,781 bytesを取得。別の最新PDF直接取得チェックでは12/13がHTTP 403でskip。したがって「両日とも常に直接取得可能」とは判定しない。URL解決テスト、PDF取得、PDF本文解析、採点反映は別々の段階。
- 最新runで12/13の未照合は0件ではない。上記110/111・112/113を現行の実測値として優先し、以前の116/116・119/119という記録は過去runの結果としてのみ保持する。
- 12/06の150/150は、今回検証対象になった150件の照合結果であり、HTTP 403の6ページを含む全対象過去走を取得できた意味ではない。
- PDFのベクトル文字・表を抽出して、馬単位の着差・ラップ・コーナー情報を既存の過去走データへ統合する処理は未実装。PDFをダウンロードできたことを、PDF解析・採点反映済みと扱わない。
- 12/13の未照合・403対象と、モンドプリュームの除外ステータス保持は引き続き調査対象。

## 2026-12-24 JRA公式PDF本文の実ページ確認

- 2026-12-06 中山公式成績表PDF（\`2026-5nakayama2.pdf\`）をPDF本文として確認。5ページ目に第11競走「ラピスラズリステークス」が掲載され、16頭の馬名・着順・走破タイム・着差欄、ハロンタイム、通過タイム、3→4コーナー通過順位、上がり4F/3Fが存在する。
- したがって、PDFリンクの発見だけでなく、対象レースの本文に必要情報があることまで確認済み。Web PDF本文参照の該当範囲は11R見出し〜馬行・ラップ・コーナー情報（5ページ目）。
- ただし、Webビューアのテキスト表示は列・文字位置を正規化しているため、そのテキストをそのまま本番パーサー入力とみなさない。実装時はPDF.js等から取得する各テキスト項目の座標・行情報を保持し、2段組みページ内で11Rと12Rを混同しない必要がある。
- PDF.jsのCloudflare Workers向け配布候補として\`pdfjs-serverless\`を調査。公式READMEはWorkersでのテキスト抽出例を示すが、バンドルサイズは約1.7MB。Cloudflare公式制限ではFreeは1リクエスト10ms CPU、Paidは既定30秒（最大5分）である。PDF解析はCPU負荷が高いため、アカウントプラン・実測CPU時間を確認せず既存Workerへ直接組み込まない。先にCI/ローカル相当の解析試験と実データ精度検証を行い、実行場所を決める。
- 現段階でPDF本文解析・馬ごとの着差/コーナー/ラップ抽出・既存\`jraPastRuns\`への統合は未実装。PDF本文に情報が存在することと、アプリ反映済みを混同しない。


## 2026-12-24 追加確認：PDF本文とアプリ既存スキーマの差

- 2026-12-13 中山公式成績表PDF（\`2026-5nakayama4.pdf\`）をページ画像で確認。5ページ目左欄に第11競走カペラステークス、右欄に第12競走が並び、11Rは16頭の成績表・ハロンタイム・3→4コーナー通過順位・上がり4F/3Fを掲載。2段組みの左右列を分離してから対象レースを切り出す必要がある。
- 同PDFはWebテキスト抽出では文字化けしており、テキスト抽出結果をそのまま解析に使えない。PDF.js側で日本語フォント/CMapを正しく解決する設定を含めて実PDF試験が必要。画像上の表を確認できたことと、機械抽出が成功したことは別。
- 現行\`app.js\`の\`jraPaceHistory\`は、各過去走に\`paceFetched=true\`、\`cornerNumbers\`、\`cornerPositions\`、6個以上の\`lapTimes\`、個別の\`last3F\`を要求する。一方、公式成績表PDFにあるのはレース全体のハロンタイム・コーナー通過順・上がり3Fであり、馬ごとの個別上がり3Fではない。個別上がり3FをPDFから捏造してはならない。
- PDF由来データは、馬ごとの着順・着差と、馬ごとのコーナー位置（レース全体のコーナー通過順から馬番で展開）を分けて保持し、レース共通の\`lapTimes\`・\`raceLast3F\`を別フィールドとして持つ必要がある。既存の\`jraPaceHistory\`の必須条件と\`compactMarginArchive\`の保存対象を見直す回帰テストが必要。現状の保存対象\`runFields\`には\`raceLast3F\`が含まれていない。
- この確認時点で、PDF.jsによる座標付きテキスト抽出、馬行の自動解析、PDFデータの\`jraPastRuns\`統合、採点・表示への反映は未実装。PR #5は未マージ、本番Worker未変更。

## 2026-12-24 スマートフォン版を第一取得先とする再点検

- ユーザー提示のJRA公式スマートフォン版結果画面には、馬番・馬名・着順・走破タイム・着差・馬ごとの上がり3F・ハロンタイム・上がり4F/3F・3/4コーナー通過順位が同一ページに表示されている。JRA公式の「レース結果の見方」も、各馬のコーナー順位、200mごとの区間タイム、上がり4F/3Fの掲載を説明している。
- 現行Workerにはモバイル結果表（4セル行）を解析する \`parseJraRaceMargins\` が既にある。馬名・馬番・着差・個別上がり3F・コーナー順位・ハロンタイムを抽出する設計であり、「モバイル版を取得するコードが全くない」という状態ではない。
- 現行Workerの \`fetchJraRaceMargins\` は最大180件のCNAMEを対象に、初回を逐次取得し各ページ間900ms待機、失敗分をさらに5秒・15秒待機後に再試行する。アプリ側は12レース単位で \`/margins\` に要求し、結果をブラウザのlocalStorageへキャッシュする。この取得方式は多数の過去走を一括補完する際に時間がかかり、途中失敗・再実行・キャッシュ状態が複雑になるため、取得件数と各段階の成功数をレース単位で可視化する必要がある。
- アプリの \`jraPaceHistory\` は \`paceFetched\`、コーナー2点以上、ラップ6個以上、馬ごとの \`last3F\`、頭数・通過位置の整合をすべて満たす過去走だけを採用する。ページ取得成功だけでは採点反映にならない。個別上がり3Fを含む実際のスマホ版HTMLで、この条件まで満たすか検証する必要がある。
- 現在のモバイルパーサーテストには複数の合成HTML・通過順位テストがあるが、ユーザー提示画面に対応する実際のJRAスマホ版HTMLを保存した16頭全件の固定fixtureで、馬番・馬名・着差・上がり3F・コーナー順位を照合するテストは未確認。実HTMLを取得・保存し、16/16の期待値を作ってから改修する。
- 取得優先順位はユーザー指定どおり、(1) JRAスマートフォン版 (2) JRA PC版 (3) その他の公開データ (4) JRA公式PDF。PDFは最後の保険とする。
- この点検時点で、実HTMLを用いた全頭fixture検証、アプリへの全項目保存、採点反映の再検証は未完了。既存パーサーがあることを理由に「完成済み」と扱わない。

## 2026-12-24 スマホ版結果の馬名照合不具合と修正

- JRA公式スマホ版の実ページ（2024-03-23 阪神5R）では、ブリンカー画像の代替テキストが馬名リンクより前に出力される行がある。公式ページ表示でも「Image: ブリンカー」の直後に馬名があることを確認（例：オオタニズスマイル）。
- 旧 \`parseJraRaceMargins\` は4セル目全体を文字列化し、先頭から人気表記までを馬名としていたため、該当行を「ブリンカー オオタニズスマイル」と誤認し、競走馬プロフィール名との照合に失敗する可能性があった。
- 修正：結果行内のJRA公式 \`accessU.html\` 競走馬プロフィールリンクのアンカーテキストを馬名として優先採用。リンクがない場合も、装具アイコンのalt文字列を先頭から除去して照合する。
- 回帰テスト：装具画像alt「ブリンカー」と馬名リンクが同一セルにある行を追加し、正しい馬名・馬番・個別上がり3Fで解析されることを検証する。
- コミット：Worker \`35a391aa0409a054e2ccfb2d3c91a3bc197ad486\`、テスト \`049deb49fb53430f16dabe256401a83ba3079cff\`。Actions run \`51592917414\` は記録時点で queued/pending。合格確認前の完了扱いは禁止。
- この修正は馬名照合の一つの具体的な失敗要因を直すもので、スマホ版の全頭取得・保存・採点反映の完成を意味しない。

## 2026-12-24 回帰テストで追加発見：個別上がり3Fの分数誤読

- 装具アイコン馬名修正の初回Actions（run 51592917414）で、追加テストが失敗。失敗箇所は上がり3Fが \`null\` となる期待値38.1との不一致。既存の先行テスト5件は通過。
- 原因：旧正規表現 \`/\\/\\s*(\\d+(?:\\.\\d+)?)/\` は、着差表記「(1 1/4)」内のスラッシュを先に拾い、分母の4を個別上がり3Fと誤認する。今回の試験では着差変換を意図的に失敗させるテストstubのためlast3Fがnullになる分岐もあり、装具名の検証fixtureは1着行に変更して独立させた。
- 修正：個別上がり3Fの正規表現に、数値の直後が次の区切りスラッシュまたは文字列末尾である条件を追加し、着差分数のスラッシュを除外。
- 修正コミット：Worker \`04c3e57963639abedbe86aa2f0b961658a800c40\`、テストfixture \`9f385cb1952a32070a719becd18277b5636d9fae\`。この後の該当テスト再実行結果は未確認。合格まで完了扱いにしない。

## 2026-12-24 個別上がり3Fの実データ行形式に合わせた追加修正

- Actions run 51592917414 のログで追加fixtureが \`null !== 38.1\` となり失敗したことを確認。原因は修正後の正規表現が、個別上がり3Fの後ろに馬体重（例：\`466kg\`）が続く実データ形式を許容していなかったこと。
- 正規表現を、上がり3F数値の後ろが次のスラッシュ・馬体重表記・文字列末尾のいずれかである場合に認識するよう変更。着差分数の最初のスラッシュは引き続き除外する。
- Worker修正コミット：\`99425e593cc48e8fa7f7b6388c0b00864d18acad\`。ただし、このコミットに対する parser test のActions実行結果はまだ取得できていない。成功判定・実データ全頭照合は未完了。


## 2026-12-24 — PR preview smoke test reused stale event commit after rerun

- Symptom: Re-running workflow run `51593726844` used `EXPECTED_COMMIT=99425e593cc48e8fa7f7b6388c0b00864d18acad`, although the current PR head had advanced to `03e623517a6e490663b8872140244d9893ce7d41` and Cloudflare had published the newer preview. The smoke test failed before contacting the preview: no deployment URL matched the stale commit SHA.
- Root cause: the workflow trusted the immutable `github.event.pull_request.head.sha` from the original run payload. A manual rerun reuses that old event payload and does not refresh the PR head SHA.
- Fix: fetch the current PR metadata from the GitHub Pull Requests API at job runtime, then match the Cloudflare deployment row against the current `head.sha`. Grant only `contents: read` and `pull-requests: read` workflow permissions.
- Regression check: rerun an older PR workflow after the PR head advances; it must log the latest PR head SHA and select that exact Cloudflare preview deployment. It must never fall back to the stale event SHA.
- Separate live-source limitation: the track-state job failed because the JRA track index itself returned HTTP 403. This is an upstream access denial, not evidence that JRA track data is absent; keep that live check explicitly unverified until an authorized/alternate retrieval path is validated.

- Follow-up edge case: a PR can advance through documentation/workflow-only commits without triggering a new Worker preview. The smoke test now permits the latest successful preview commit only when GitHub confirms it is an ancestor of the current PR head and the intervening diff contains no deployable app/Worker files (`app.js`, `index.html`, `sw.js`, `manifest.webmanifest`, `wrangler.toml`, or `cloudflare-worker/**`). Any such code change still requires an exact-head preview.


## 2026-12-24 — JRA smartphone horse profiles were not the first retrieval source

- Symptom: The profile retrieval path handled `sj01ude...` mobile CNAMEs but sent them to `app.jra.jp` first; desktop `pw01dud...` CNAMEs were attempted before their equivalent mobile CNAME. This did not follow the required source priority (JRA smartphone site first, PC site second).
- Evidence: Official JRA smartphone horse-profile pages at `https://sp.jra.jp/JRADB/accessU.html?CNAME=...` are reachable and include the past-performance table, horse name, date, venue, race, distance, going, field size, finish, odds/rating where published, body weight and jockey. A live page was inspected; its table contained individual historical runs.
- Root cause: The fallback implementation treated `app.jra.jp` as the mobile destination and did not include `sp.jra.jp` in the profile host list. Candidate ordering also preferred the desktop CNAME before the equivalent mobile CNAME.
- Fix: For desktop CNAMEs, try the mapped/equivalent `sj01ude...` CNAME first; request it from `sp.jra.jp` first, the JRA PC host second, and `app.jra.jp` only as an official-host fallback. Keep desktop CNAME hosts after the mobile path. Add an explicit source-priority regression test and run it in Actions.
- Required verification: Live profile fetches must prove that `sp.jra.jp` returned HTTP success, parsed a non-empty history, and that horse identity matches the requested runner. Merely testing helper order or reaching `app.jra.jp` is not a live smartphone-source success.


## 2026-12-24 — JRA smartphone result pages were also bypassed for corner/margin data

- Evidence: Official result pages with `sw01sde...` CNAMEs are published directly under `https://sp.jra.jp/JRADB/accessS.html?CNAME=...` and expose the official result table. The prior resolver sent these CNAMEs only to `app.jra.jp` and stopped on HTTP 403 without trying the smartphone host.
- Root cause: The result-page host resolver treated `app.jra.jp` as the primary mobile host and all result fetch paths shared that single host choice.
- Fix: `sw01sde...` result pages now try `sp.jra.jp` first, the JRA PC host second, and `app.jra.jp` as the official-host fallback. PC result CNAMEs use canonical `www.jra.go.jp` first and `jra.jp` as fallback. Race-field-profile, margin/corner/lap, and trifecta-result retrieval all use the ordered host list. Successful result rows report the actual source host.
- Regression check: assert smartphone host order and fallback host; live workflow logs exact profile-source and result-source host counts. A page is counted only when it parses usable rows; HTTP 403 is recorded as blocked and does not mean the data is absent.


## 2026-12-24 — Profile parser accepted a history table before confirming horse identity

- Symptom: Live JRA profile validation found 8/16 profiles with past-run rows but blank horse names. The workflow correctly stopped before claiming identity matching or scoring success.
- Root cause: `getJraHorseProfiles` accepted the first HTTP-200 host response when it contained run rows, even if `parseJraHorseProfile` could not identify the horse name. It returned early and did not try the remaining official hosts/CNAME candidates.
- Fix: A profile response is now accepted only when both a horse name and history rows are parsed. A missing name continues to the next official host and then the next verified CNAME candidate. The response records attempted hosts for diagnostics.- Regression check: Live validation logs entry name, parsed profile name, resolved CNAME, source host, attempted hosts, error and run count for every runner. Missing identity is a hard failure; no score is treated as valid without horse-name reconciliation.


## 2026-12-24 — Cloudflare Worker subrequest quota truncated full-field profile retrieval

- Symptom: The 2026-12-13 live profile probe returned 8/16 complete horse histories; the remaining 8 failed with Cloudflare's `Too many subrequests by single Worker invocation`. The first eight successes were real and matched the entry names; the rest were not evidence of missing JRA data.
- Root cause: A single `/profiles` invocation attempted up to three CNAME candidates, multiple official hosts and two retries for each of 16 horses. Cloudflare counts all outbound subrequests across the entire invocation, not per horse or per internal Promise batch. The same risk existed for 12-race `/margins` batches with host fallbacks and retries.
- Fix: Limit `/profiles` to two horses per Worker invocation and `/margins` to four race pages. The Android app now sends profile batches of two and margin batches of four; the live validation workflow uses the same limits. The Worker processes profile batches of two internally as an additional guard.
- Regression check: a dedicated test asserts the limits and batch sizes are consistent across Worker routes, app calls and live validation. Full-field success must be 16/16 across the separate invocations; no one-shot 16-horse request is permitted.


## 2026-12-26 — Historical profile-link recovery skipped the smartphone result route; secondary app batches exceeded Worker limits

- Symptom: The 2026-12-26 live preview check returned the saved 2026-12-13 entry list with 16/16 runners, but no JRA profile CNAMEs. Diagnostics showed the official result-link lookup failed with HTTP 403. The workflow then passed a null profile set into margin/pace enrichment and ended with an unhelpful null dereference. A separate code-path review found that later field-expansion profile requests still sent batches of 18 to a Worker endpoint that now accepts at most two.
- Root causes:
  1. Historical result-profile lookup used only `https://jra.jp`; it did not attempt the official smartphone result CNAME/host first, nor the normal PC/app fallback sequence.
  2. The first profile-fetch loop had been reduced to two horses, but the later `missingFieldProfiles` expansion loop still used 18.
  3. The live verifier returned `null` on upstream HTTP 403 and later dereferenced it, obscuring the actual source denial.
- Fixes:
  1. Convert historical `pw01sde...` result CNAMEs to their `sw01sde...` smartphone equivalents and try `sp.jra.jp` first, followed by official PC/app/alternate JRA hosts; retain the original PC CNAME as fallback. Apply the same ordered result-source candidates to profile-link extraction, margin/corner/lap retrieval and race-field profile retrieval.
  2. Reduce the app's `missingFieldProfiles` requests to two horses per Worker invocation, matching the endpoint's enforced limit.
  3. Expose the actual result source host and resolved result CNAME in diagnostics; make live verification stop with an explicit upstream-blocked message instead of a null dereference.
- Regression checks: smartphone-first historical CNAME order; both 12/6 and 12/13 cached race cards resolve all 16 horse links against a mocked JRA smartphone result page; every app profile request stays at two; Actions live check must still prove actual 16/16 JRA profile retrieval and history scoring. Mocked tests passing is not proof that JRA's live smartphone endpoint is currently reachable.
- Status at entry: code/test changes are in PR #5. Live validation of the new historical smartphone result fallback is still pending; HTTP 403 must not be interpreted as absent JRA data.


## 2026-12-26 — Enriched JRA margin/corner/lap data was not re-saved to the active race card

- Symptom: Profile history was assigned to the active race-card horse and saved once, but the later asynchronous result-page enrichment added verified margin, corner, and lap fields after that save. The app could use the enriched values in memory during the current session, while a reload could restore the earlier un-enriched version.
- Root cause: `fetchJraHorseProfiles()` called `persist()` immediately after the initial profile/archive save, then performed additional race-field and result-page enrichment. The active horse and profile shared run objects, so enrichment updated the live horse in memory, but there was no final persistence call after that asynchronous work.
- Fix: Call `persist()` after the enrichment try/catch, so both successful enrichment and partial expansion failures save the active race-card histories in their current verified state. The save remains separate from the optional validation archive.
- Regression check: `tests/jra-enrichment-persistence.test.cjs` verifies that the final save occurs after the enrichment path and that margin, corner positions, last-3F, and lap times survive serialization/reload. The test is included in the PR validation workflow.
- Status: Code and regression test added to PR #5; Actions verification and live preview check pending. Android device persistence remains unverified.


## 2026-12-26 — Verify the active race-card save/reload path reaches JRA scoring

- Goal: Close the remaining gap between isolated persistence tests and isolated scoring tests. The regression must execute the app's actual `persist()`, serialize the active horse list to a localStorage-compatible store, reload the JSON, and pass the restored horse into the actual JRA history scoring helpers.
- Test: `tests/jra-active-card-score-persistence.test.cjs` executes the real app `persist()` implementation in a controlled VM, reloads the saved `uma_horses` payload, then verifies that margin/corner/lap fields remain present and that ability, form, and historical-style calculations consume the restored data.
- Workflow: Added the test to `.github/workflows/validate-uma-source.yml`.
- Status: New test and workflow registration committed to PR #5. Actions verification pending; this is a controlled localStorage/VM integration test, not Android-device verification.

- Test-harness correction: first CI run exposed that the test had not loaded the actual `effectiveHistoryField()` and `historicalStyleProfile()` helper declarations into its VM context. The test setup was corrected to load both app functions explicitly. This was a test harness failure, not evidence of an app runtime defect; rerun required.


## 2026-12-26 — JRA rating points must not affect a partially rated field

- Finding: The total-score function added each horse's JRA rating points independently. This could change the ranking when only some horses had a verified official rating, even though the agreed scoring rule is to use JRA ratings only when every registered horse in the race has a rating.
- Fix: Added a single all-horse gate. If any registered horse lacks a verified rating, all JRA rating values remain reference-only and no horse receives rating points. Only a fully rated field adds the official rating conversion (maximum 15 points) to each horse's UMA score.
- Display: Partial coverage is now explicitly labeled 「参考・採点未反映」 and the rating coverage note states the all-horse requirement.
- Regression: Extended `tests/jra-active-card-score-persistence.test.cjs` to exercise the actual persisted/reloaded JRA histories through `rawScore()`, `score()`, ranking, and the production trifecta combination generator. It checks unrated fields, partially rated fields, fully rated fields, and the 1-axis/5-opponent/10-combination output.
- Status: Changes committed to PR #5 branch; GitHub Actions rerun required. No production deployment or merge performed.


### Verification result — Actions #620 (2026-12-26)

- Result: workflow completed successfully. The new save/reload → JRA/UMA total score → ranking → trifecta-combination test passed, as did the existing pace/rating conversion test after updating its fixture to the all-horse rule.
- Live preview: app HTML, app.js, manifest, and service worker were served successfully. The 2026-12-26 Nakayama 11R detailed JRA entry page returned all 17 runners. The race-selector endpoint identified the race but did not return a verified JRA card CNAME; this remains explicitly unverified rather than being reported as a JRA selector success.
- Historical validation: 2026-12-13 and 2026-12-06 Nakayama 11R each matched 16/16 entries to JRA horse profiles and retrieved 16/16 past-run histories. For 12/13, the resolved result source was the JRA official PC host after smartphone-first attempts; 12/6 also resolved 16/16 profiles.
- Scoring validation: app JRA history scoring and pre-race cutoff passed for 16/16 horses on both races. 12/13: 336 past runs, 73 with margins, 51 margin-influenced, 14 historical style profiles, 11 pace profiles. 12/6: 304 past runs, 116 with margins, 82 margin-influenced, 16 historical style profiles, 15 pace profiles. No same-day/future results were used.
- Official PDF fallback: both 12/13 and 12/06 JRA result PDFs were fetched successfully from the preview Worker as last-resort sources.
- External-source limitation: live JRA archive-index request returned HTTP 403 in this runner, so the live-index step was skipped; the date/venue lookup fixtures and PDF route tests passed. The live PDF fetch through the Worker succeeded. Live netkeiba race-entry checks passed for both dates (16/16).
- Backtest JRA historical pace styles remains intentionally skipped in this workflow; no new backtest result is claimed.
- Status: Actions #620 successful. PR #5 remains open and unmerged; no production deployment. Android-device verification remains pending.


## 2026-12-26 — Live JRA result enrichment still exceeded Worker subrequest budget at four races per call

- Live Actions #622 showed that the four-race `/margins` request still exceeded Cloudflare's subrequest budget for a small number of result pages. The errors were explicit `Too many subrequests by single Worker invocation`, not missing race data. The 12/13 run had two affected result pages and the 12/06 run had one; the other pages were retrieved and matched.
- Root cause: each race CNAME may try multiple official JRA hosts/CNAME variants and then retry failed pages. A four-race batch multiplied those fallback requests inside one Worker invocation; the previous unit test only checked the configured batch count and did not prove the live upstream request budget.
- Fix: reduce the `/margins` Worker limit and all app/live-validation margin calls to one race CNAME per invocation. This intentionally favors reliable full-field enrichment over request throughput.
- Required verification: rerun the targeted 12/13 and 12/06 live enrichment; confirm no Worker subrequest-budget failures and report exact fetched/matched/unmatched counts. If one-page requests still exceed quota, isolate and optimize per-CNAME host/retry strategy rather than claiming data is absent.


## 2026-12-26 — Worker preview build succeeded but the validation workflow could not obtain a preview URL

- Latest PR head `63e40d2457911749d6ca1282ddf4b7ec5b52166b` received a successful Cloudflare Workers Builds check, but the PR bot metadata still reported the prior build as `Skipped / Not deployed` with no preview URL. The smoke test therefore stopped before live JRA checks; this is not evidence that the JRA data fetch failed.
- Root cause found in repository configuration: Cloudflare Workers Builds reads the root `wrangler.toml`, which had an empty `[previews]` block but did not explicitly enable `preview_urls`. The nested `cloudflare-worker/wrangler.toml` already enabled it, but the root config is the project-level config used by the root build.
- Fix: explicitly set `preview_urls = true` in the root `wrangler.toml` so the PR Worker preview can expose its preview URL. This affects isolated preview access, not the production deployment URL or production code path.
- Required verification: wait for the exact latest PR commit's Cloudflare Workers Builds check and bot comment to publish a preview URL, then run the 12/13 and 12/06 one-race-at-a-time margin enrichment checks against that preview. Do not mark complete until those live checks pass.


## 2026-12-26 — JRAスマートフォン結果CNAMEの誤変換とホスト誤設定を修正

- 誤った診断：PC結果CNAMEの先頭を `pw01sde` から `sw01sde` に置き換え、チェックデジットをそのまま流用していた。また、スマートフォン結果・プロフィールの先頭ホストを `sp.jra.jp` にしていた。
- 根本原因：PC版とスマートフォン版ではCNAME末尾のチェックデジットが異なり、接頭辞置換だけでは同じレースを指さない。さらに、実際に検証済みのスマートフォン用ホストは `app.jra.jp` であり、`sp.jra.jp` を第一取得先とする実装は誤り。
- JRA公式スマートフォンページで確認した実CNAME：
  - 2026-12-13 中山11R カペラS：`sw01sde0106202605041120261213/02`（PC版は `pw01sde0106202605041120261213/75`）
  - 2026-12-06 中山11R ラピスラズリS：`sw01sde1006202605021120261206/D8`（PC版は `pw01sde1006202605021120261206/4B`）
- 公式スマートフォン結果ページは `https://app.jra.jp/JRADB/accessS.html?CNAME=...` で取得でき、馬番・馬名・着順・着差・個別上がり・ハロンタイム・コーナー通過順位を掲載。各馬のプロフィールリンクは `sj01ude...` 形式で、プロフィールページにも過去走が掲載されていることを確認。
- 修正：`sw` 結果・プロフィールは `app.jra.jp` を第一取得先、`pw` は `jra.jp` を第一取得先に変更。PC CNAMEからスマートフォンCNAMEを推測生成する処理を削除。プロフィールIDも、実際に確認済みの別名対応表以外は接頭辞置換で生成しない。
- 回帰テスト：実CNAMEをそのまま維持すること、PC/スマートフォンのホスト優先順位、2つの実レースCNAMEのライブ取得を検証する診断を追加。
- 注意：今回のコード変更はPRブランチ上。Actionsの全体完了・ライブログで両レースの16頭プロフィールリンク取得・既存過去走データへの保存/採点反映を確認するまでは完成扱いにしない。本番未反映。

## 2026-12-27 — JRAスマートフォン版の現行出馬表を直接検証する経路を追加

- JRA公式スマートフォン版の2026-12-27中山11R有馬記念ページを確認。公式ページの実CNAMEは `sw01ddd0106202605081120261227/9A`。ページ上には16頭の出馬表が掲載されている。公式スマホ版ページの存在・出走頭数は確認済みだが、Workerパーサーによる16頭の機械照合成功とは区別する。
- 現行の `getRaceInfo` は従来 `www.jra.go.jp` のみで開催選択CNAMEをPOSTしていた。スマートフォンCNAMEを使う場合は `app.jra.jp` → `sp.jra.jp` → PC公式ホストの順に切り替えるよう修正。レース詳細URLもCNAMEの接頭辞に応じた公式ホストで構築する。
- 詳細出馬表取得を独立関数化し、スマートフォンCNAMEは `app.jra.jp` → `sp.jra.jp` → `jra.jp` → `www.jra.go.jp`、PC CNAMEは `jra.jp` → `www.jra.go.jp` の順で試行。各ホストの403・解析不完全を即「データなし」とせず、次の公式ホストへ切り替える。
- ライブ検証テスト `tests/jra-live-smartphone-entry.test.cjs` を追加。実CNAMEのページを取得し、16頭の馬番・馬名・騎手を全頭解析できた場合のみPASSとする。ワークフローにも追加し、現行レースのプレビュー検証対象を12/26ホープフルSから12/27有馬記念へ変更、JRA公式詳細出馬表ソースであることを必須条件にした。
- 既存の結果ページ検証で、`app.jra.jp` がHTTP 403を返した際にテストがそこで即終了し、`sp.jra.jp` を試していなかった問題も修正。2つのスマートフォン公式ホストを順に試し、両方の失敗が確認された場合のみ未検証とする。
- 注意：この追記時点で、最新コミットに対するGitHub Actionsの再実行は確認できていない。直近の旧run 647は、旧テストがapp.jra.jpのHTTP 403で即時終了したため失敗。修正後のスマホ版フォールバック・出馬表パーサー・最新Workerプレビューは未検証のまま。テスト未実行を成功扱いしない。
- PR #5は未マージ。本番Workerへのデプロイなし。

### 2026-12-27 追加修正：HTTP 200のJRAエラーページでも次ホストへ切り替える

- HTTPステータスが200でも、JRAのパラメータエラーページが返る場合がある。旧処理はHTTP 200だけで取得成功と判断し、HTML内に開催・レースCNAMEがない場合も同じホストの応答を採用していた。
- 修正：開催選択・開催一覧ページにJRAの `doAction` または `CNAME` リンクが存在することを確認し、なければそのホストを失敗として次の公式ホストへ切り替える。
- この修正により「HTTP 200＝JRAデータ取得成功」と誤認しない。JRA公式の有効なCNAMEを抽出できたことを成功条件に含める。
- 追加後のGitHub Actions実行・実ページでのホスト切替成功は未確認。CI成功や本番反映を意味しない。


## 2026-12-27 — JRAスマートフォン版ライブ取得テストを独立実行し、16頭解析を確認

- 原因切り分け：従来の `.github/workflows/validate-uma-source.yml` は、pushごとに即時 failure となり、GitHub Actions API上でも jobs が0件。ログも生成されず、テスト本体が動いていない。これをJRAデータ取得失敗と混同しない。
- 対応：JRAスマートフォン取得だけを検証する独立ワークフロー `.github/workflows/jra-mobile-validation.yml` を追加。PRイベントとpushイベントの両方で実行されることを確認。
- Actions #52050145109（push）および #52050148744（pull_request）：両方 success。Worker構文チェック、スマートフォン/PCホスト優先順位テスト、JRA結果ページのライブ取得テスト、現行スマートフォン出馬表のライブ取得テストがすべて成功。
- ライブ結果ページ：2026-12-13中山11RカペラSは結果16行、着差15行、ペース16行、馬プロフィールリンク16/16、プロフィール過去走16/16。2026-12-06中山11RラピスラズリSは結果16行、着差16行、ペース16行、プロフィールリンク16/16、過去走16/16。今回のrunnerでは両レースとも `app.jra.jp` から取得。
- 現行出馬表：2026-12-27中山11R有馬記念、公式CNAME `sw01ddd0106202605081120261227/9A` を使用し、JRA公式スマートフォンページ `app.jra.jp` から馬番・馬名・騎手を16/16解析。馬番重複・馬名/騎手空欄なし。取得例：1 クロワデュノール／C.デムーロ、16 ゴリアット／C.スミヨン。
- 注意：このテストはJRA公式スマートフォンページの直接取得とWorkerパーサーを検証したもの。CloudflareプレビューWorkerの `/race`・`/entries` 経由で同じ16頭が返ること、およびアプリ画面への反映は別途確認が必要。
- 旧ワークフローが0 jobsで失敗する問題は未解決。独立ワークフローにactionlintを追加し、旧ワークフローの構文・定義エラーを特定する。PR #5は未マージ、本番Workerは未変更。


## 2026-12-27 — 旧JRA検証ワークフローの0 jobs原因を特定・修正

- actionlintを独立JRA検証ワークフローに追加して旧ワークフローを解析。
- 原因確定：`.github/workflows/validate-uma-source.yml` のJRAプレビュー検証用 `run: |` ブロック内、2026-12-13レース取得処理の `const raceUrl` 1行だけインデントが欠落していた。その行でYAMLブロックが終了した扱いとなり、次のJavaScript行の `&venue=...` の `:` 等をYAMLとして解釈して構文エラーになっていた。
- actionlintの実エラー：`validate-uma-source.yml:291:60: could not parse as YAML: could not find expected ':'`。これがGitHub Actionsでジョブ0件・即時failureとなっていた原因。
- 修正：該当行を同じrunブロックの他のJavaScript行と同じインデントに修正。次のactionlint実行でワークフロー全体の構文検証を行う。
- 重要：これまでの0 jobsはJRA取得失敗でもRunner障害でもなく、ワークフローYAMLの構文不備。現行出馬表16/16解析と過去2レースのJRAスマートフォン結果・プロフィール取得は、独立ワークフローで既に成功確認済み。


## 2026-12-27 — 現行開催選択のスマートフォンCNAMEを独立調査

- 現行スマートフォン出馬表そのものは取得可能：有馬記念の実CNAME `sw01ddd0106202605081120261227/9A` を `app.jra.jp` から取得し、馬番・馬名・騎手を16/16解析できる。
- ただし開催選択経路は別問題。実際に `sw01dli00/F3` をPOSTしたところ、`app.jra.jp` は `sw01dli00/80` のみを返し、`sp.jra.jp` も同じセレクタCNAMEのみ。返されたCNAMEをGETしても対象日の中山開催・レースCNAMEは得られなかった（appはHTTP 503、spはHTTP 200だがレースリンクなし）。
- 一方、`pw01dli00/F3` を `jra.jp` にPOSTすると、対象日の開催CNAME `pw01drl00062026050820261227/1A` とレースリンクが取得できる。Workerの現行 `/race` 実行結果も `jra.jp` のPC CNAME `pw01dde0106202605081120261227/D3` を返した。
- 結論：現行出馬表のスマートフォン詳細ページ取得は直接CNAME指定で成功しているが、日付・競馬場・RからスマートフォンCNAMEを自動発見するセレクタ経路は未完成。現状の自動選択はPC公式セレクタへフォールバックしている。PC→スマホCNAMEを接頭辞置換で推測してはいけない。
- 追加した `tests/jra-live-smartphone-selector.test.cjs` はこの差を実ページで記録する。mobile selectorの自動発見方法が見つかるまでは「JRAスマホ版の自動選択まで完成」と報告しない。
## 2026-12-27 — 全体回帰検証の再実行結果

- PR Actions #52050414962（commit `5dcd150`）は全体success。actionlint、全ユニット/統合テスト、JRA公式スマホ出馬表16/16、12/13・12/06の過去走・着差・ペース補完、アプリ採点反映、Cloudflareプレビューの現行/過去レース確認、PDF経路まで通過。
- 12/13カペラS：プロフィール16/16、過去走335件、着差対象117件中115件一致、ペース120/120、採点対象16/16。着差の非該当/対象外を欠損扱いしない。
- 12/06ラピスラズリS：プロフィール16/16、過去走304件、着差156/156、ペース156/156、採点対象16/16。
- 後続のPR Actions #52051583501（commit `4fb3f1c`）はCloudflareプレビュー検証で、12/13の1頭（CNAME `sj01ude102022106394/BB`）のプロフィール表示名が空として検証停止。これをデータ不存在とは判定しない。直前の成功runとの差を確認し、当該プロフィールの取得応答・ホスト切替・一時的な応答差を切り分ける。最新runの再確認が終わるまでは、全体検証を最新headで成功としない。

## 2026-12-27 — JRAスマートフォン開催選択・プロフィール名の根本原因を修正

- 開催選択の根本原因：公式スマホ版の最初のPOST sw01dli00/F3 は最終選択画面ではなく、次のメニューCNAME sw01dli00/80 を返す中間画面だった。従来Workerはこの戻り値を追わず、PC版セレクタへフォールバックしていた。
- 正しい公式導線を実データで確認：sw01dli00/F3 をPOST → 返された sw01dli00/80 をPOST → 対象日の sw01dde... レースカードを取得 → レースカードの「詳細出馬表」リンクから sw01ddd... の出走表CNAMEを取得。CNAMEは公式HTMLのリンクから読み取り、接頭辞・チェック値の推測変換は行わない。
- Workerを上記二段階選択＋レースカード経由に修正。cardCname は16頭の詳細出馬表CNAME (sw01ddd.../9A)、raceCardCname はレース情報ページCNAME (sw01dde.../60) と分離。レース名・芝ダート・距離・発走時刻・頭数・格付けも公式レースカードから取得。
- 実データ検証：2026-12-27中山11R有馬記念。Worker /entries HTTP 200、raceId 202612270611、芝2500m、15:40、16頭、G1。馬番・馬名・騎手16/16。CNAMEは詳細出馬表 sw01ddd0106202605081120261227/9A、レースカード sw01dde0106202605081120261227/60。
- 追加で発見したプロフィール名の根本原因：JRA公式プロフィールの馬名は「競走馬情報」見出し直後のコンテンツ領域にあり、同一h1内または bameiSection だけを見る既存パーサーでは一部の馬名を空欄にしていた。見出し間の本文から日本語馬名を抽出するよう修正。
- 実データ検証：プロフィールCNAME sj01ude102022106394/BB は公式ページに馬名「クラスペディア」と過去走18件が存在。Workerパーサーでも「クラスペディア」・18走を取得できることを確認。
- JRAライブ検証 run #52073958652：success。12/13カペラSは結果16行・着差15行・ペース16行・プロフィール16/16・過去走16/16。12/06ラピスラズリSは結果16行・着差16行・ペース16行・プロフィール16/16・過去走16/16。いずれも app.jra.jp から取得。
- 注意：この修正はPRブランチ上のWorkerコードとライブ検証で確認済み。PR #5は未マージ、本番Workerへのデプロイは未実施。Cloudflare PRプレビューを含む全体回帰検証は別途完了確認が必要。

## 2026-12-27 — PRプレビューの古いWorkerを誤検証しない

- 追加で判明した検証側の原因：Cloudflare PagesのPRプレビューが、Workerコード変更より前の祖先コミットを返す場合がある。旧検証ロジックはWorker差分が残る祖先プレビューも選択し、古いプロフィールパーサーを使ったAPI結果を最新コードの結果として誤判定していた。
- 修正：プレビュー候補とPR HEADの差分をPagesアプリ資産とWorker資産に分けて判定。Pages資産が古ければHEADプレビューを待つ。Workerだけが古い祖先プレビューは静的アセット・PDF確認に限定し、Worker API確認はスキップ。HEADと一致するプレビューがある場合はWorker APIまで実行する。
- 実証：PR HEAD 95357b0e4389591f62a229d442de91fa4af635cd のCloudflare PRプレビューがDeployedとして登録され、同HEADを対象とした全体検証 run #52074475842 がsuccess。JRAスマホ実データ検証 run #52074475829 もsuccess。
- 全体検証では、2026-12-13カペラSと2026-12-06ラピスラズリSの各16頭について、プロフィール名照合・過去走取得・着差/ペース取得・スコア採点の回帰チェックを通過。公式PDFも両日分を取得・形式検証。
- プレビューURLはPR専用のWorkers.dev環境。本番Workerはデプロイしていない。PR #5は未マージ。


## 2026-12-27 — 同着表記「(同着)」の着差未取得を修正

- 症状：JRA公式結果ページに存在する同着馬の着差が、過去走照合時に未取得扱いとなるケースが2件あった。対象は2026-01-18ジャニュアリーSのナムラフランク、2026-11-07室町Sのジョーローリット。
- 根本原因：JRA公式スマートフォン版の実表記は「(同着)」だが、Workerの判定が文字列完全一致「同着」だけを受け付けていたため、括弧付き表記を認識できなかった。
- 修正：同着判定を文字列内に「同着」を含む場合へ変更。着差0として扱い、他の着差変換には影響させない。
- 回帰テスト：「(同着)」「同着」は0、「(アタマ)」は0.2、「1/2」は0.5となることを追加検証。JRAスマホ版コーナー/着差パーサーテストを含む最新全体Actionsで成功。
- JRA公式結果ページに該当する同着行が実在することを確認済み。データ不存在ではなく、括弧表記のパース漏れだった。

## 2026-12-27 — クラスペディアのプロフィール取得を複数CNAME・ホストで保護

- 症状：クラスペディアのプロフィールCNAME sj01ude102022106394/BB はJRA公式ページに馬名と過去走18件が掲載されているが、PR Workerで一時的に馬名を照合できないケースが発生。HTTP 200のパラメータエラー画面をプロフィール本文として解析しようとしていた。
- 公式データ確認：JRA公式スマホ結果ページから得たモバイルCNAMEは sj01ude102022106394/BB。同じ2026-12-13カペラSのJRA公式PC結果ページに掲載されたクラスペディアのプロフィールリンクから、PC CNAME pw01dud102022106394/46 を直接確認。接頭辞置換やチェック値の推測ではなく、同一馬の公式結果ページにあるリンク同士を照合した。
- 修正：スマホCNAMEを常に先に試し、スマホ側で取得・本人照合できない場合に限り、独立確認済みPC CNAMEを予備候補として使用。スマホCNAMEにはAndroid/MobileのUser-Agentとスマホ向けRefererを付与。プロフィール名が見出しタグ構造に依存しないよう、画面上の「競走馬情報」から「プロフィール」までの可視テキストも補助解析する。
- 回帰テスト：スマホ側がHTTP 403、別ホストがHTTP 200のパラメータエラーを返すケースを再現し、実際に確認済みのPC CNAMEだけへ切り替えて馬名・過去走を取得することを検証。スマホCNAMEがPC候補より先に呼ばれることも確認。
- 実データ検証：最新PRプレビューで /profiles がクラスペディアを本人照合し、過去走18件を返した。成功時はモバイルCNAME sj01ude102022106394/BB、取得先 app.jra.jp。同時に2026-12-27有馬記念のJRA公式出馬表16/16、12/13カペラSと12/06ラピスラズリSの保存出走表16頭も確認。
- 検証：全体Actions run #52102787413 はsuccess。CloudflareプレビューはPR HEAD 967141e2229c433e1f96d5a414fa66c732c8566a と一致し、実Worker APIのプロフィール取得まで実行。PR #5は未マージ、本番Workerは未デプロイ。

## 2026-12-27 — JRA実データ16頭×2レースの展開補正前後スコアを検証

- 目的：従来の実データ検証は過去走指数・着差反映・脚質プロフィールの存在を確認していたが、実際の全出走馬を同一フィールドに置いたとき、展開補正が最終スコアをどう変えるかまでは比較していなかった。この不足を埋める。
- 検証対象：2026-12-13中山11RカペラS（ダート1200m）と2026-12-06中山11RラピスラズリS（芝1200m）。各16頭、JRA公式プロフィールの過去走を対象レース当日より前に限定。対象当日・未来の成績が混入しないことも確認。
- 取得照合：12/13はプロフィール16/16、過去走335件、着差117/117、コーナー/ペース120/120。12/06はプロフィール16/16、過去走304件、着差156/156、コーナー/ペース156/156。取得失敗・未照合行なし。
- 実採点検証：アプリ本体の脚質履歴・想定ペース・展開補正・最終スコア関数をVMで実行し、全16頭を一つの出走フィールドとして登録。展開補正あり/なしの最終スコアを馬ごとに比較。
- 12/13：想定ペース high、脚質履歴が成立した馬14/16、展開補正によって最終点数が変化した馬13/16。補正幅は -1.0〜+1.0点。例：エコロレーヴ -1.0、クロジシジョー +1.0、マーゴットゲイン +1.0。
- 12/06：想定ペース high、脚質履歴が成立した馬16/16、展開補正によって最終点数が変化した馬15/16。補正幅は -0.5〜+1.0点。例：カンシン +1.0、サウザンサニー +1.0、メイショウヨゾラ -0.5。
- どちらも同一レースの出走馬全体からペースシナリオを算出し、各馬の点数を補正あり/なしで比較。過去走の日付カットオフ検査も全頭通過。これは実JRAデータで展開補正が最終スコアに作用することを示すが、的中率・回収率の改善を証明するバックテストではない。
- 検証ワークフローの修正過程で、最初のVM抽出範囲に想定ペース・ペース影響関数等の依存関数が含まれず、テストハーネスが失敗した。実コード側の採点ロジックは変更せず、必要な関数範囲と馬場情報なし時の開催キーstubを検証VMへ追加して解消。最終検証ではJRA実取得からスコア比較まで成功。
- 最新全体PR Actions run #52108361444 はsuccess。JRAスマホ出馬表・履歴取得run #52108361363 もsuccess。大規模複数年バックテストは手動実行条件のため今回も未実行（skipped）。
- 変更範囲は検証ワークフローと本台帳のみ。採点ロジック・本番Workerは変更なし。PR #5は未マージ。


## 2026-12-27 — Lap-history diagnostic test expected the wrong controlled delta

- Symptom: New live JRA lap-history diagnostic failed on the first Capella runner even though all result rows were fetched and matched. The assertion expected a +0.5-second change in `closingDelta`.
- Root cause: The controlled probe increases each of the final three race lap splits by 0.1 seconds (+0.3 total) and the horse's individual last-3F by 0.5 seconds. Since `closingDelta = horseLast3F - raceLate3F`, the correct net change is +0.2 seconds, not +0.5.
- Fix: Correct the test expectation to +0.2 seconds. Production scoring code remains unchanged.
- Regression: The live validation must confirm that JRA lap/last-3F diagnostics respond to the controlled input change while the production UMA score remains unchanged. This explicitly records that lap/last-3F metrics are currently diagnostic/display-only pending an independent chronological backtest.
- First failed run: Actions #822, run `52113529353`. The failure was in the new test expectation, not JRA retrieval; live coverage completed for both races before the assertion.
- Status: Corrected workflow assertion committed as `bd87f61703b5d88567a9d93c09824c1cf27672f9`; rerun verification pending.


## 2026-12-28 — JRA jockey compatibility now uses exact official jockey identity CNAMEs

- Root cause of the previous 0-match result: current race entries and historical horse-profile runs exposed jockey names in different display forms. Comparing visible text could not safely establish identity. Name expansion or guessing (including short display strings) is prohibited.
- Verified official source structure: JRA detailed entries link registered jockeys through accessK.html actions; JRA mobile/desktop horse-profile past-run rows also contain those official jockey links. Their CNAME values are stable identity keys and are extracted without rewriting the displayed jockey name.
- Worker parsing now retains jockeyCname for current entries and each historical run. App import stores the current official identity only when the visible jockey text still matches the original source text; manual edits clear the source identity. Netkeiba/manual entries do not acquire guessed JRA IDs.
- Compatibility comparison now uses exact jockeyCname equality only. Same visible name with a different ID does not match; missing current ID produces “JRA公式騎手ID未確認・推測照合なし”. Jockey compatibility remains reference-only and is not included in the UMA score.
- Live JRA validation: 2026-12-27 Arima Kinen detailed entry parsed 16/16 horses; 14/16 had exact official jockey identity CNAMEs. Two unlinked entries remain unconfirmed rather than being expanded or guessed.
- Live historical validation: クラスペディア profile returned 18 past runs and 18/18 jockey identity CNAMEs from sp.jra.jp.
- Live exact cross-source identity join: メイショウタバル current jockey 武 豊 had official ID sw04kmk010666/20; the same ID was found in 9 of that horse's historical runs. This verifies the current-entry-to-past-run matching path using actual JRA data.
- Live historical result/profile retrieval: 2026-12-13 Nakayama 11R and 2026-12-06 Nakayama 11R each returned 16/16 result rows, 16/16 horse-profile links, and 16/16 profiles with history from sp.jra.jp. Margin rows were 15/16 and 16/16 respectively; pace rows were 16/16 for both.
- Regression tests cover current-entry parsing, mobile and desktop profile parsing, exact-ID match, same-name/different-ID rejection, and no-ID no-guess behavior. Existing VM parser tests were updated to include the new shared identity helper; this fixed the test harness dependency without changing unrelated parsers.
- Verification: JRA smartphone source validation run #52243936780 succeeded. Overall source validation on the latest branch head is still pending at the time of this ledger entry. PR #5 remains open and unmerged; production Worker is unchanged.

## 2026-12-28 — Prior-run style coverage, official field size, and current jockey identity join

- Root cause of the initial zero-style result: the validation enrichment selected the first three profile rows, including the target race itself. The app correctly removes same-day/future runs before scoring, leaving only two enriched prior starts; historical style requires at least three usable prior corner records.
- Fix: the validation now filters profile runs strictly earlier than each target race date, then enriches the latest three prior starts for all 16 horses. It no longer crawls ten result pages per horse. Full profiles and scoring still cover all 16 runners.
- Second root cause: the JRA result-row parser did not attach the official starter field size. Corner-position rates require the field size for normalization. The parser now derives field size from unique actual starters in the official result table, excluding 取消/除外, and attaches it to each parsed horse row.
- The live result parser now also extracts each horse's jockey CNAME from the official accessK link. The validation harness joins current jockey CNAMEs from the official target-race result page to historical profile-run CNAMEs. No visible-name expansion or name-only fallback is used.
- Live JRA smartphone result validation:
  - 2026-12-13 Capella: 16/16 result rows, 15/16 margin rows, 16/16 pace rows, field size 16, 16/16 current jockey CNAMEs, 16/16 horse profiles.
  - 2026-12-06 Lapis Lazuli: 16/16 result rows, 16/16 margin rows, 16/16 pace rows, field size 16, 15/16 current jockey CNAMEs, 16/16 horse profiles.
- Targeted prior-run enrichment (strictly pre-race, three starts per horse):
  - Capella: 16/16 profiles; 24 official result pages; margin 31/31; pace 32/32; usable corner positions 30/32; no failed pages, unmatched horses, or missing applicable margins.
  - Lapis Lazuli: 16/16 profiles; 31 official result pages; margin 48/48; pace 48/48; usable corner positions 40/48; no failed pages, unmatched horses, or missing applicable margins. Runs without corner data remain unclassified rather than receiving an inferred style.
- App scoring validation after the prior-date and field-size fixes:
  - Capella: 335 historical runs, 242 same-surface course matches, 10 horses with margin-related score changes, 9 class-adjusted horses, 6 style profiles, 7 pace-history profiles, 7 lap-history profiles. Lap/last-3F diagnostics change under controlled input, but remain unscored.
  - Lapis Lazuli: 304 historical runs, 238 same-surface course matches, 14 horses with margin-related score changes, 13 class-adjusted horses, 13 style profiles, 13 pace-history profiles, 13 lap-history profiles. Lap/last-3F diagnostics remain unscored.
- Exact jockey compatibility validation using current result-page CNAMEs:
  - Capella: current identity 16/16; 5 horses have enough same-jockey and comparison samples for a reference delta (21 same-ID runs, 128 comparison runs).
  - Lapis Lazuli: current identity 15/16; 1 horse has enough samples (6 same-ID runs, 138 comparison runs).
  - Jockey compatibility remains reference-only and is not included in the UMA score. One Lapis Lazuli current jockey ID remains unverified; no guess or name expansion was made.
- Regression tests now verify official field size, result-row jockey CNAME extraction, exact CNAME-only compatibility, rejection of same-display-name/different-ID matches, and no-ID/no-guess behavior.
- Verification: overall source validation run #52250728274 succeeded; JRA smartphone source validation run #52250728286 succeeded. Cloudflare PR preview includes Worker parser commit 33ddaa9d887169fdb376c1ccc84f857392458944. PR #5 remains open and unmerged; production Worker remains unchanged.

## 2026-12-28 — Chronological running-style comparison against official target-race results

- Added a targeted descriptive check to the source-validation workflow. For each target runner, the predicted style is derived only from up to three enriched JRA corner-history runs strictly before the target date; it is compared with the style category derived from that runner's official first recorded corner position in the target race.
- Target races and actual result: 2026-12-13 Capella Stakes: 5 comparable runners, 1 match, 20.0% agreement; 11 runners unscored. 2026-12-06 Lapis Lazuli Stakes: 13 comparable runners, 4 matches, 30.8% agreement; 3 runners unscored.
- The low agreement means the current historical-style category is not validated as a reliable predictor of the target-race position. Keep this as descriptive/reference information only; do not promote it to a score factor or present it as a validated prediction. Corner-position history remains evidence of past tendencies, not a deterministic running-style label.
- The test is deliberately limited to these two existing races and reuses the retrieved official JRA profiles/results; it does not launch a broad multi-year crawl. The small sample is not evidence of general predictive accuracy.
- Verification: overall Actions run 52261250964 completed successfully (41/41 steps, no failed steps). Both target-race checks emitted nonzero comparable samples. The workflow also validated the two official JRA result PDFs and preview PDFs.
- This change is validation/workflow-only. It does not change production scoring, deploy the Worker, merge PR #5, or establish Android real-device verification. PR #5 remains open and unmerged; production Worker remains unchanged.

## 2026-12-28 — Continuous chronological first-corner position error diagnostic

- Added a continuous-position diagnostic alongside the categorical running-style comparison. For each target runner, it averages up to five available JRA historical first-corner position rates from runs strictly before the target date, then compares that estimate with the official target-race first-corner position rate. A neutral 0.50 estimate is used as the baseline. This is a descriptive diagnostic only.
- 2026-12-13 Capella Stakes: categorical comparison 2 runners, 1 match (50.0%), 14 unscored; continuous position sample 12; model MAE 0.1545 versus midpoint baseline MAE 0.2448; improvement 0.0903.
- 2026-12-06 Lapis Lazuli Stakes: categorical comparison 13 runners, 4 matches (30.8%), 3 unscored; continuous position sample 14; model MAE 0.2266 versus midpoint baseline MAE 0.2545; improvement 0.0279.
- Interpretation: the continuous historical average beat the 0.50 baseline on these two small, selected race samples, but the advantage is modest on Lapis and does not establish general predictive value. Several runners have only one to three usable prior position records; the samples are not independent multi-season validation. Do not promote this signal to production scoring or claim validated running-style prediction.
- The categorical sample differs from the continuous sample because the categorical style profile requires its own minimum-history/consistency conditions; a runner can have one or more usable position rates without a valid categorical style label. Keep these counts separate.
- Verification: Actions run 52268634963 completed successfully (41/41 steps, no failed steps). Live JRA result and profile retrieval completed for both 16-horse target races; JRA result PDFs for both dates were also retrieved. The diagnostic used only pre-target-date history. App scoring logic and production Worker were not changed.
- PR #5 remains open and unmerged. No production deployment or Android real-device verification was performed.


## 2026-12-28 — JRA profile HTTP-200 incomplete-page retry and live parser verification

- Reproduced the original identity failure with a directly verified JRA smartphone horse-profile CNAME for マーゴットゲイン: `sj01ude102022105495/70`. The official smartphone page at `sp.jra.jp` returned HTTP 200, contained the Japanese horse name, and included 15 past-run rows. The same CNAME returned HTTP 403 from `app.jra.jp` and an HTTP-200 JRA parameter-error page from `www.jra.go.jp`; neither response is valid profile data.
- Root cause in the Worker fallback loop: an HTTP-200 response with an empty parsed horse name or no parsed past-run rows caused the host loop to stop immediately. A transient or host-mismatch response could therefore prevent the next official host from being tried.
- Fix: continue the same official host retry loop after an incomplete HTTP-200 profile response, then continue through the remaining official hosts and verified CNAME aliases if needed. A profile is accepted only when both a horse name and past-run rows are parsed.
- Regression-test adjustment: same-host retry adds one additional call before switching hosts. Updated expected host-call order to verify retry-first behavior; no parser acceptance criteria were weakened.
- Live parser verification: `sp.jra.jp` parsed マーゴットゲイン correctly with 15 past-run rows. `app.jra.jp` 403 and `www.jra.go.jp` parameter-error responses were correctly rejected.
- Latest PR preview live validation:
  - 2026-12-13 Nakayama 11R: JRA official result page supplied 16/16 profile links; all 16 profile requests resolved from `sp.jra.jp`, with 16/16 horse names matching and past-run histories present.
  - 2026-12-06 Nakayama 11R: JRA official result page supplied 16/16 profile links; all 16 profiles resolved (15 from `jra.jp`, 1 from `sp.jra.jp`) with past-run histories present.
  - Targeted official result-page enrichment: 2026-12-13, 16/16 horses, 24 pages, 31/31 matched margins, 32/32 pace rows, 30/32 usable corner-position rows; 2026-12-06, 16/16 horses, 31 pages, 48/48 matched margins, 48/48 pace rows, 40/48 usable corner-position rows. Corner rows absent from official results remain unclassified; no values are fabricated.
- Verification: PR syntax/preview workflow run 52289106596 completed successfully; push syntax/preview workflow run 52289098456 completed successfully; JRA smartphone source validation run 52289106595 completed successfully. The profile fallback test, live profile parser probe, preview Worker API checks, persistence tests, score-surface isolation tests, trifecta tests, and result parser tests passed. The historical pace backtest step was skipped and is not counted as passed.
- PR #5 remains open and unmerged. No production Worker deployment or Android real-device verification was performed.
