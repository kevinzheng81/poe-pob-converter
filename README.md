# POE 裝備轉 POB

把 Path of Exile 1（台服繁中）遊戲內複製的裝備文字，轉成 Path of Building 可匯入的英文；也能把英文裝備文字翻回中文。

## 使用方式

1. 在遊戲裡對裝備按 `Ctrl+C`（或 `Ctrl+Alt+C` 進階複製）。
2. 打開網頁，貼到左邊輸入框，右邊會自動出現英文。
3. 按「複製英文」，到 POB 的 Items → Create custom 貼上。

支援稀有、魔法、普通、傳奇裝備、寶石，以及 3.30 的臟器（Viscera）。

- **英文 → 中文**：上方切換「英文 → 中文」，或直接貼上英文，會自動判斷方向。
- **紀錄**：自動保留最近 10 筆翻譯（存在自己瀏覽器的 localStorage），可以載入、單筆刪除或全部清除。

## 倉庫估價

`docs/stash/` 是獨立的倉庫估價頁：<https://kevinzheng81.github.io/poe-pob-converter/stash/>。

裝一次 Tampermonkey 和資料橋接腳本（`docs/stash/poe-stash-bridge.user.js`）後，打開估價頁就會用你在 pathofexile.tw 的登入狀態讀倉庫、從 poepricer 更新台服參考價，分頁開著時依設定每 15/30/60 分鐘自動重新同步，並記錄每次的總值。不需要 POESESSID、沒有後端，資料只存在自己的瀏覽器。

- `docs/stash/index.html`：估價頁（含安裝說明）
- `docs/stash/poe-stash-bridge.user.js`：Tampermonkey 腳本，只允許對固定幾個唯讀網址發出 GET
- `docs/stash/stash.js`：不裝擴充時的書籤備用方案（面板疊在官網上）

## 倉庫分類規則

`docs/rules/`：<https://kevinzheng81.github.io/poe-pob-converter/rules/>。用口語（例如「未鑑定的稀有武器放第5頁」）或表單選擇，產生自動存倉用的規則文字（`=頁數`、`==頁名`、`@條件`、`!`、`&`、`//` 註解），可一鍵複製；也能貼上現有規則再編輯。規則存在自己瀏覽器的 localStorage。

- `docs/rules/rules.js`：規則文字解析／產生、口語解析（純邏輯）
- `docs/rules/app.js`：頁面互動
- `tools/test_rules.js`：`node tools/test_rules.js` 跑範例規則與口語解析測試

## 檔案

- `docs/index.html`：網頁（GitHub Pages 從 `docs/` 發佈）
- `docs/convert.js`：轉換邏輯（中→英、英→中）
- `docs/app.js`：網頁互動與紀錄功能
- `docs/data.json`：中英對照資料（由 `tools/build.py` 產生）
- `tools/fetch_data.sh`：重新下載資料並產生 `data.json`
- `tools/update_viscera.py`：更新臟器中英名稱
- `tools/data/viscera.json`：臟器中英名稱，取自官方交易網站台服與國際服的物品清單

## 資料自動更新

`.github/workflows/update-data.yml` 每週一 04:00（台灣時間）會自動執行 `tools/fetch_data.sh`：

1. 下載 Awakened PoE Trade 最新的中英詞綴、物品資料。
2. 從官方交易網站台服與國際服抓臟器清單（`tools/update_viscera.py`），抓不到就沿用舊的。
3. 重建 `docs/data.json`，有變動才提交，GitHub Pages 會跟著更新。

想立刻更新，可以到 repo 的 Actions →「更新對照資料」→ Run workflow 手動執行。在自己電腦上也可以直接跑 `./tools/fetch_data.sh`。

## 資料來源

詞綴、基底、傳奇對照：[Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade) 收錄的官方交易網站資料。
