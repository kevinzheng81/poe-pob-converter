# POE 裝備轉 POB

把 Path of Exile 1／2（台服繁中）遊戲內複製的裝備文字，轉成 Path of Building 可匯入的英文；也能把英文裝備文字翻回中文。

## POE1／POE2 切換

左側選單上方可以切換 **POE1／POE2**（也可以在網址加 `?game=poe2`），設定存在瀏覽器裡，兩個工具共用：

- **裝備轉 POB**：POE2 改用 `docs/data-poe2.json`，輸出給 [Path of Building Community (PoE2)](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2)。POE2 沒有臟器。
- **倉庫估價**：POE2 讀 pathofexile.tw 的 POE2 倉庫（`realm=poe2`）與 `/api/trade2/data/leagues`，價格取自 poepricer 的 POE2 台服價，以**崇高石**計價。POE1／POE2 的設定、價格與紀錄分開存。需要資料橋接腳本 v1.1.0 以上；書籤備用方案只支援 POE1。

## 使用方式

1. 在遊戲裡對裝備按 `Ctrl+C`（或 `Ctrl+Alt+C` 進階複製）。
2. 打開網頁，貼到左邊輸入框，右邊會自動出現英文。
3. 按「複製英文」，到 POB 的 Items → Create custom 貼上。

支援稀有、魔法、普通、傳奇裝備、寶石，以及 3.30 的臟器（Viscera）。

- **英文 → 中文**：上方切換「英文 → 中文」，或直接貼上英文，會自動判斷方向。
- **紀錄**：自動保留最近 10 筆翻譯（存在自己瀏覽器的 localStorage），可以載入、單筆刪除或全部清除。

## 倉庫估價

`docs/stash/` 是獨立的倉庫估價頁：<https://kevinzheng81.github.io/poe-pob-converter/stash/>。

裝一次 Tampermonkey 和資料橋接腳本（`docs/stash/poe-stash-bridge.user.js`）後，打開估價頁就會用你在 pathofexile.tw 的登入狀態讀倉庫、從 poepricer 更新台服參考價，分頁開著時依設定每 15/30/60 分鐘自動重新同步，並記錄每次的總值；另可設定「自動更新價格」，不讀倉庫、只用上次同步的物品清單定時重抓價格並重算總值。不需要 POESESSID、沒有後端，資料只存在自己的瀏覽器。

- `docs/stash/index.html`：估價頁（含安裝說明）
- `docs/stash/poe-stash-bridge.user.js`：Tampermonkey 腳本，只允許對固定幾個唯讀網址發出 GET
- `docs/stash/stash.js`：不裝擴充時的書籤備用方案（面板疊在官網上）

## 檔案

- `docs/index.html`：網頁（GitHub Pages 從 `docs/` 發佈）
- `docs/convert.js`：轉換邏輯（中→英、英→中）
- `docs/app.js`：網頁互動與紀錄功能
- `docs/data.json`：POE1 中英對照資料（由 `tools/build.py` 產生）
- `docs/data-poe2.json`：POE2 中英對照資料（同上，來源是 Exiled Exchange 2）
- `tools/fetch_data.sh`：重新下載資料並產生 `data.json`
- `tools/update_viscera.py`：更新臟器中英名稱
- `tools/data/viscera.json`：臟器中英名稱，取自官方交易網站台服與國際服的物品清單

## 資料自動更新

`.github/workflows/update-data.yml` 每週一 04:00（台灣時間）會自動執行 `tools/fetch_data.sh`：

1. 下載 Awakened PoE Trade（POE1）與 Exiled Exchange 2（POE2）最新的中英詞綴、物品資料。
2. 從官方交易網站台服與國際服抓臟器清單（`tools/update_viscera.py`），抓不到就沿用舊的。
3. 重建 `docs/data.json` 與 `docs/data-poe2.json`，有變動才提交，GitHub Pages 會跟著更新。

想立刻更新，可以到 repo 的 Actions →「更新對照資料」→ Run workflow 手動執行。在自己電腦上也可以直接跑 `./tools/fetch_data.sh`。

## 資料來源

詞綴、基底、傳奇對照：[Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade)（POE1）與 [Exiled Exchange 2](https://github.com/Kvan7/exiled-exchange-2)（POE2）收錄的官方交易網站資料。
