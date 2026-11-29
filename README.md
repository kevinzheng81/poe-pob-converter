# POE 裝備轉 POB

把 Path of Exile 1（台服繁中）遊戲內複製的裝備文字，轉成 Path of Building 可匯入的英文。

## 使用方式

1. 在遊戲裡對裝備按 `Ctrl+C`（或 `Ctrl+Alt+C` 進階複製）。
2. 打開網頁，貼到左邊輸入框，右邊會自動出現英文。
3. 按「複製英文」，到 POB 的 Items → Create custom 貼上。

支援稀有、魔法、普通、傳奇裝備、寶石，以及 3.30 的臟器（Viscera）。

## 檔案

- `docs/index.html`：網頁（GitHub Pages 從 `docs/` 發佈）
- `docs/convert.js`：轉換邏輯
- `docs/data.json`：中英對照資料（由 `tools/build.py` 產生）
- `tools/fetch_data.sh`：重新下載資料並產生 `data.json`
- `tools/data/viscera.json`：臟器中英名稱，取自官方交易網站台服與國際服的物品清單

## 更新資料（改版後）

```bash
./tools/fetch_data.sh
```

臟器清單需要另外從 `https://pathofexile.tw/api/trade/data/items` 與 `https://www.pathofexile.com/api/trade/data/items` 的 `viscera` 分類依順序對照更新。

## 資料來源

詞綴、基底、傳奇對照：[Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade) 收錄的官方交易網站資料。
