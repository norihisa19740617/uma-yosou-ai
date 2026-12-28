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
