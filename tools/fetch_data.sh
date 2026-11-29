#!/usr/bin/env bash
# 下載中英對照資料到 tools/data/，再執行 build.py 產生 docs/data.json
set -e
cd "$(dirname "$0")"
B=https://raw.githubusercontent.com/SnosMe/awakened-poe-trade/master/renderer/public/data
for l in en cmn-Hant; do for f in items.ndjson stats.ndjson; do curl -sfL -o data/$l.$f $B/$l/$f; done; done
python3 update_viscera.py
python3 build.py data ../docs/data.json
