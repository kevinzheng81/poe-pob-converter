#!/usr/bin/env bash
# 下載 NeverSink 最新過濾器到暫存資料夾，再用 build_filter.py 產生 filters/*.filter
set -e
cd "$(dirname "$0")"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
git clone -q --depth 1 https://github.com/NeverSinkDev/NeverSink-Filter.git "$TMP/ns"
python3 build_filter.py "$TMP/ns" ../filters
