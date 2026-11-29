#!/usr/bin/env python3
"""產生 3.30 物品過濾器（filters/*.filter）。

做法：
  1. 讀 NeverSink 最新的過濾器（MIT 授權，作者每個聯盟依市價更新分級）。
  2. 保留它的「規則邏輯」（哪些物品顯示 / 隱藏、價值分級），
     但把所有「有地圖圖示」的值錢物品改成本專案自己的一套統一配色：
       S 極品 → 白底紅字 + 紅光柱 + 大聲音效 + 地圖紅星
       A 高價 → 紅底白字 + 橘光柱 + 音效
       B 中價 → 黃底黑字 + 黃光柱 + 小音效
       C 小錢 → 深底彩字 + 短暫白光柱，無音效
     文字顏色代表物品種類（通貨金、傳奇橘、命運卡藍、地圖白、碎片紫、臟器綠、寶石青），
     地圖圖示形狀也代表種類（見 CATEGORY）。
  3. 在最前面加上中文說明與「自訂區」。
  4. 另產生「相容版」：把條件裡的 == 拿掉（萬一台服客戶端不吃 == 時使用）。

用法：python3 build_filter.py <NeverSink 資料夾> <輸出資料夾>
"""
import re
import sys
from pathlib import Path

SOURCES = {
    # 輸出檔名: NeverSink 的嚴格度檔案
    "POE-TW-3.30-1-Regular": "NeverSink's filter - 1-REGULAR.filter",
    "POE-TW-3.30-2-Strict": "NeverSink's filter - 3-STRICT.filter",
}
COMPAT = ["POE-TW-3.30-1-Regular"]  # 這些另外產生拿掉 == 的相容版

# 種類 → (文字顏色, 地圖圖示形狀)
CATEGORY = {
    "currency": ("230 200 120", "Circle"),     # 通貨：金色、圓形
    "unique":   ("175 96 37",   "Star"),       # 傳奇：橘褐、星形
    "divination": ("120 200 255", "Square"),   # 命運卡：淺藍、方形
    "map":      ("255 255 255", "Diamond"),    # 地圖：白、菱形
    "fragment": ("200 130 255", "Triangle"),   # 碎片 / 聖甲蟲 / 鑰匙：紫、三角
    "league":   ("120 220 140", "Moon"),       # 3.30 臟器等聯盟物品：綠、月亮
    "gem":      ("27 200 180",  "Hexagon"),    # 技能寶石：青、六角
    "gear":     (None,          "Cross"),      # 裝備：保留原稀有度文字色、十字
    "other":    ("220 220 220", "Kite"),
}

ACTION_KEYS = (
    "SetFontSize", "SetTextColor", "SetBorderColor", "SetBackgroundColor",
    "PlayAlertSound", "PlayAlertSoundPositional", "CustomAlertSound",
    "CustomAlertSoundOptional", "PlayEffect", "MinimapIcon",
    "DisableDropSound", "EnableDropSound", "DisableDropSoundIfAlertSound",
    "EnableDropSoundIfAlertSound",
)


def category(header, conds):
    t = re.search(r"\$type->(\S+)", header)
    t = t.group(1) if t else ""
    text = "\n".join(conds)
    if "Viscera" in text or t.startswith(("viscera", "league")):
        return "league"
    if "Divination Cards" in text or t.startswith("divination"):
        return "divination"
    if re.search(r"Rarity\s*(==\s*)?Unique\b", text) or t.startswith("uniques"):
        return "unique"
    if re.search(r'Class[^\n]*"Maps"', text) or t.startswith("maps") or t.startswith("exoticmap"):
        return "map"
    if re.search(r'"(Map Fragments|Misc Map Items|Vault Keys|Relics|Sanctum Research|Wombgifts)"', text) \
            or t.startswith(("fragments", "scarab", "miscmapitems", "maplike", "currency->splinter")):
        return "fragment"
    if "Gems" in text or t.startswith("gems"):
        return "gem"
    if "Stackable Currency" in text or t.startswith(("currency", "runesgrafts", "mapenchantments",
                                                     "gold", "corpses", "exotic->wombgifts")):
        return "currency"
    if re.search(r'Class[^\n]*"(Body Armours|Helmets|Gloves|Boots|Shields|Rings|Amulets|Belts|'
                 r'Jewels|Abyss Jewels|Quivers|Bows|Wands|Claws|Daggers|Staves|Sceptres|Flasks)', text) \
            or t.startswith(("rare", "gear", "influenced", "exotic", "crafting", "jewels",
                             "heist", "6l", "5l", "socket", "rr", "endgame", "leveling", "id")):
        return "gear"
    return "other"


def tier(header, acts):
    tok = re.search(r"!(\w+)", header)
    tok = tok.group(1) if tok else ""
    icon = next((a.split() for a in acts if a.startswith("MinimapIcon")), None)
    eff = next((a.split()[1] for a in acts if a.startswith("PlayEffect")), None)
    if tok == "utility_restex":
        return "unknown"
    if tok == "utility_quest":
        return None  # 任務物品保持原樣
    if icon is None:
        return None  # 沒有地圖圖示的一般物品：保持原樣
    if tok.startswith("apex"):
        return "S"
    size = icon[1]
    check = eff == "Blue" or icon[2] == "Blue"  # 原作者用藍色表示「同底座多種傳奇 / 需要自己檢查」
    base = {"0": "A", "1": "B", "2": "C"}.get(size, "C")
    return base + ("?" if check else "")


def style(t, cat, orig_acts):
    color, shape = CATEGORY[cat]
    orig_text = next((a for a in orig_acts if a.startswith("SetTextColor")), None)
    txt = f"SetTextColor {color} 255" if color else (orig_text or "SetTextColor 255 255 255 255")
    check = t.endswith("?")
    t = t.rstrip("?")
    if t == "unknown":
        return ["SetFontSize 45", "SetTextColor 255 0 255 255", "SetBorderColor 255 0 255 255",
                "SetBackgroundColor 60 0 60 255", "PlayAlertSound 3 300", "PlayEffect Pink",
                "MinimapIcon 0 Pink Circle"]
    if t == "S":
        return ["SetFontSize 45", "SetTextColor 255 0 0 255", "SetBorderColor 255 0 0 255",
                "SetBackgroundColor 255 255 255 255", "PlayAlertSound 6 300", "PlayEffect Red",
                f"MinimapIcon 0 Red Star"]
    border_check = "SetBorderColor 0 170 255 255"
    if t == "A":
        return ["SetFontSize 45", "SetTextColor 255 255 255 255",
                border_check if check else "SetBorderColor 255 255 255 255",
                "SetBackgroundColor 200 0 0 255", "PlayAlertSound 1 300",
                "PlayEffect Blue" if check else "PlayEffect Orange",
                f"MinimapIcon 0 {'Blue' if check else 'Orange'} {shape}"]
    if t == "B":
        return ["SetFontSize 42", "SetTextColor 0 0 0 255",
                border_check if check else "SetBorderColor 0 0 0 255",
                "SetBackgroundColor 235 190 30 255", "PlayAlertSound 2 200",
                "PlayEffect Blue" if check else "PlayEffect Yellow",
                f"MinimapIcon 1 {'Blue' if check else 'Yellow'} {shape}"]
    # C
    return ["SetFontSize 38", txt,
            border_check if check else txt.replace("SetTextColor", "SetBorderColor"),
            "SetBackgroundColor 25 25 30 240",
            "PlayEffect Blue Temp" if check else "PlayEffect White Temp",
            f"MinimapIcon 2 {'Blue' if check else 'White'} {shape}"]


def transform(src_text):
    lines = src_text.replace("\r\n", "\n").split("\n")
    out, i, n = [], 0, len(lines)
    stats = {}
    while i < n:
        line = lines[i]
        if re.match(r"^(Show|Hide)\b", line):
            header, body = line, []
            i += 1
            while i < n and lines[i].startswith(("\t", " ")) and lines[i].strip():
                body.append(lines[i].strip())
                i += 1
            acts = [b for b in body if b.startswith(ACTION_KEYS)]
            conds = [b for b in body if not b.startswith(ACTION_KEYS) and b != "Continue"]
            t = None
            if header.startswith("Show") and "Continue" not in body:
                t = tier(header, acts)
            if t is None:
                out.append(header)
                out.extend("\t" + b for b in body)
            else:
                cat = category(header, conds)
                stats[t.rstrip("?")] = stats.get(t.rstrip("?"), 0) + 1
                out.append(header + f"  # [{t.rstrip('?')} {cat}]")
                out.extend("\t" + c for c in conds)
                out.extend("\t" + a for a in style(t, cat, acts))
            continue
        out.append(line)
        i += 1
    return "\n".join(out), stats


def compat(text):
    """拿掉條件中的 ==（只改縮排的條件行，註解不動）。"""
    res = []
    for line in text.split("\n"):
        if line.startswith("\t"):
            line = re.sub(r"^(\t\w+) == ", r"\1 ", line)
        res.append(line)
    return "\n".join(res)


def header(name, src_name, version, is_compat):
    h = Path(__file__).with_name("filter_header.txt").read_text(encoding="utf-8")
    return (h.replace("{NAME}", name)
             .replace("{SOURCE}", src_name)
             .replace("{VERSION}", version)
             .replace("{COMPAT}", "是（已拿掉 ==，給載入失敗時使用）" if is_compat else "否"))


def main():
    src_dir, out_dir = Path(sys.argv[1]), Path(sys.argv[2])
    out_dir.mkdir(parents=True, exist_ok=True)
    custom = Path(__file__).with_name("filter_custom.txt").read_text(encoding="utf-8")
    for name, src in SOURCES.items():
        raw = (src_dir / src).read_text(encoding="utf-8-sig")
        ver = re.search(r"# VERSION:\s*(\S+)", raw)
        ver = ver.group(1) if ver else "?"
        body, stats = transform(raw)
        variants = [(name, False)] + ([(name + "-compat", True)] if name in COMPAT else [])
        for vname, is_compat in variants:
            text = header(vname, src, ver, is_compat) + "\n" + custom + "\n" + body
            if is_compat:
                text = compat(text)
            # 遊戲用 Windows 讀檔：UTF-8 BOM + CRLF
            (out_dir / f"{vname}.filter").write_bytes(
                ("﻿" + text.replace("\n", "\r\n")).encode("utf-8"))
            print(vname, "NeverSink", ver, "重新配色區塊數:", stats)


if __name__ == "__main__":
    main()
