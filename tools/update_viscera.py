"""從官方交易網站（台服、國際服）抓臟器清單，依順序對照中英名稱，寫入 tools/data/viscera.json。
兩邊數量不一致或抓取失敗時保留原檔不動。"""
import json, sys, urllib.request
from pathlib import Path

OUT = Path(__file__).parent / 'data' / 'viscera.json'
URLS = {
    'zh': 'https://pathofexile.tw/api/trade/data/items',
    'en': 'https://www.pathofexile.com/api/trade/data/items',
}
UA = 'poe-pob-converter-data-updater (github.com/kevinzheng81/poe-pob-converter)'

def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.load(r)
    for g in data['result']:
        if g['id'] == 'viscera':
            return [e['type'] for e in g['entries']]
    raise ValueError('找不到 viscera 分類')

try:
    zh, en = fetch(URLS['zh']), fetch(URLS['en'])
except Exception as e:
    print(f'抓取臟器清單失敗，保留原檔：{e}')
    sys.exit(0)
if len(zh) != len(en) or not zh:
    print(f'台服 {len(zh)} 筆、國際服 {len(en)} 筆，數量不一致，保留原檔')
    sys.exit(0)
OUT.write_text(json.dumps(dict(zip(zh, en)), ensure_ascii=False, indent=0), encoding='utf-8')
print(f'臟器清單已更新：{len(zh)} 筆')
