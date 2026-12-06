# UMA予想AI JRA馬場情報API

## 概要
Cloudflare Workers上でJRA公式馬場情報ページを取得し、開催場別に芝・ダート馬場状態、天候、ページ内に存在する含水率・クッション値を返す小さなAPIです。

## デプロイ
1. Cloudflareにログインし、Workers & Pagesから新しいWorkerを作成します。
2. このリポジトリの `cloudflare-worker/src/index.js` の内容をWorkerエディタに貼り付けます。
3. Worker名を `uma-jra-track` としてデプロイします。
4. デプロイ後に表示される `https://...workers.dev` のURLを控えます。
5. `/health` を開き、`{"ok":true,...}` が返ることを確認します。
6. `/track?venue=中京` のようにアクセスしてJRA公式情報がJSONで返ることを確認します。

## 対応予定の確認事項
- JRAのページ構造や開催場URLが変更された場合は、VENUESと抽出処理の更新が必要です。
- 含水率・クッション値はページのテキスト構造により取得できない場合があります。その場合はnullのまま返し、推測で補完しません。
- このAPIはJRA公式が提供する公開ページを読み取るもので、JRAの公式APIではありません。
- Cloudflareアカウントへのログイン・デプロイは利用者本人の操作が必要です。
