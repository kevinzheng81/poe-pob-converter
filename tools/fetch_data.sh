#!/usr/bin/env bash
# 下載中英對照資料到 tools/data/，再執行 build.py 產生 docs/data.json（POE1）與 docs/data-poe2.json（POE2）
set -e
cd "$(dirname "$0")"
B=https://raw.githubusercontent.com/SnosMe/awakened-poe-trade/master/renderer/public/data
for l in en cmn-Hant; do for f in items.ndjson stats.ndjson; do curl -sfL -o data/$l.$f $B/$l/$f; done; done
python3 update_viscera.py
python3 build.py data ../docs/data.json
# POE2：Exiled Exchange 2（Awakened PoE Trade 的 POE2 分支）
B2=https://raw.githubusercontent.com/Kvan7/exiled-exchange-2/master/renderer/public/data
mkdir -p data/poe2
for l in en cmn-Hant; do for f in items.ndjson stats.ndjson; do curl -sfL -o data/poe2/$l.$f $B2/$l/$f; done; done
python3 build.py data/poe2 ../docs/data-poe2.json
