# UMA予想AI Cloudflare Worker API

## 現在のWorker

- Worker名: `uma-baba-api`
- Production URL: `https://uma-baba-api.norihisa-19740617.workers.dev`
- Worker本体: `cloudflare-worker/src/index.js`
- 設定: `cloudflare-worker/wrangler.toml`

このWorkerはUMA予想AIのフロントエンドから、JRA公式公開情報を取得するために使用します。新しいWorkerを別名で作成する必要はありません。

## 主なエンドポイント

- `/health` : 稼働確認
- `/track?venue=中京` : 当日の馬場情報
- `/entries?date=YYYY-MM-DD&venue=中京&no=11R` : 出馬表
- `/profiles?cname=競走馬名` : 競走馬プロフィール・過去成績
- `/race?date=YYYY-MM-DD&venue=中京&no=11R` : レース情報

## デプロイ時の注意

GitHub Pages（フロントエンド）とCloudflare Workers（API）は別々に公開されます。フロントエンドのGitHubへの更新だけではWorker本体は更新されません。

Worker本体を変更した場合は、Cloudflare Workers Buildsの接続設定に従ってデプロイ状況を確認してください。CloudflareのProduction URLが変わった場合は、`app.js` 内のAPI接続先も合わせて変更します。

## データの扱い

- このAPIはJRA公式の公開ページを読み取るもので、JRAが提供する公式APIではありません。
- JRAのページ構造変更などにより取得できない項目は、推測で補完しません。
- 含水率・クッション値など、ページに掲載されていない情報は取得できない場合があります。
