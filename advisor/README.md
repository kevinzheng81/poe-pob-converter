# POB 升級顧問

貼上 POB 連結，自動分析接下來該怎麼升級。**所有數字都是 Path of Building 實際算出來的**，AI 只負責提案與解說。

## 流程

1. 解析連結（pobb.in / pastebin / poe.ninja / maxroll，或直接貼匯出碼）。
2. 用 PathOfBuilding-Community 的 headless 模式載入 build，算出基準 DPS、EHP、抗性等。
3. POB 自動掃描：
   - 天賦樹：附近每個天賦/基石點下去的 DPS、EHP 變化（含路徑點數），以及「拔掉損失最小」可洗點的天賦。
   - 主技能輔助寶石：每個輔助換成其他輔助的 DPS 變化，與現有輔助各自的貢獻。
   - 詞綴邊際價值：模擬裝備多一條 +50 生命、+1 技能等級、攻速、暴擊等，各值多少。
4. Claude 看完摘要與掃描結果，提出 8~20 個具體改動（洗點、換寶石、換某件傳奇、加某些詞綴…）。
5. 這些提案**全部再丟回 POB 計算**驗證。
6. Claude 依驗證結果寫繁中報告：優先順序表、各部位建議、哪些提案驗證後不划算。

## 在 GitHub 上用（推薦，不用裝任何東西）

1. 第一次：到 repo 的 **Settings → Secrets and variables → Actions → New repository secret**，名稱 `ANTHROPIC_API_KEY`，值填 Claude API 金鑰（<https://console.anthropic.com/> 申請）。
2. 開一個新 Issue，**標題以 `POB` 開頭**（例如 `POB 我的毒雨`），內文貼上連結。
3. 約 3~5 分鐘後，報告會以留言出現在 Issue 裡。

也可以在 **Actions → POB 升級分析 → Run workflow** 直接貼連結，報告在執行頁面的摘要。
只有 repo 擁有者開的 Issue 會觸發，別人開的不會花你的額度。沒設金鑰時只會產出 POB 純計算表格。

## 在自己電腦跑

需要 Python 3.10+、LuaJIT（含 `luautf8` 模組）與 git。

```bash
python setup_pob.py                # 下載並修補 POB 最新版到 ./PathOfBuilding
pip install -r requirements.txt
export ANTHROPIC_API_KEY=sk-ant-...
python advisor.py https://pobb.in/xxxx --out report.md
python advisor.py https://pobb.in/xxxx --no-ai   # 不用 AI，只看 POB 掃描表
```

## 費用

使用 Claude Opus 5.5（每百萬 token 輸入 US$4 / 輸出 US$20）。一次分析呼叫兩次，約 2 萬 token 輸入加思考與報告輸出，**大約 US$0.2~0.5 一次**，報告最後會附上本次估算金額。GitHub Actions 對公開 repo 免費。

## 限制

- POB 結果取決於 build 裡的 Config 設定（敵人狀態、增益開關），報告會提醒可疑設定。
- 換裝提案只測「整件替換」；稀有裝價格 AI 只能給大概等級，不會查市集。
- POB 官方用修改版 LuaJIT；`setup_pob.py` 把少數特殊語法改寫成標準寫法。POB 改版後若出現新語法，腳本會在語法檢查時直接報錯。
- 永恆珠寶（Timeless Jewel）需要的壓縮資料在 headless 模式讀不到，相關數值可能不準。

## 檔案

- `advisor.py`：主程式（抓連結、呼叫 POB 與 Claude、輸出報告）
- `engine/analyze.lua`：在 POB 內執行的計算引擎（掃描與驗證候選改動）
- `setup_pob.py`：下載與修補 POB
- `../.github/workflows/pob-advisor.yml`：GitHub Actions
