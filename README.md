# 小柚事業網站

網址：https://shop.pomelouo.com/ （舊網址 pomeloouo.github.io/hg/ 會自動轉址）

- **改報價**：直接改 Google 試算表。`cf-worker.js` 每 10 分鐘把試算表複製到 Cloudflare，網頁從 `/api/sheet/<名稱>` 讀取；讀不到 Google 時保留上一版。
- **換試算表網址**：`cf-worker.js` 的 `SHEETS`，以及 `main.html`、`sale.html` 的 `SHEET_URLS` 要一起改。
- **部署**：更新 `main` 分支後，Cloudflare（專案 `pomelouo-shop`）自動部署，設定在 `wrangler.jsonc`。
- `.assetsignore` 列出的檔案不會公開。
