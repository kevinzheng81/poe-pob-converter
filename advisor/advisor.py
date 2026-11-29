#!/usr/bin/env python3
"""POB 升級顧問：貼上 POB 連結 → POB 實際計算 → Claude 提案 → POB 驗證 → 繁中報告。

用法：
  python advisor.py <POB連結或匯出碼> [--pob PathOfBuilding目錄] [--out report.md] [--no-ai]

環境變數：
  ANTHROPIC_API_KEY  Claude API 金鑰（--no-ai 時不需要）
  POB_DIR            PathOfBuilding-Community 原始碼目錄（預設 ./PathOfBuilding）
  LUAJIT             luajit 執行檔（預設 luajit）
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import urllib.request
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
ENGINE = HERE / "engine" / "analyze.lua"
MODEL = "claude-opus-5-5"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"

# ---------------------------------------------------------------------------
# 1. 取得 build
# ---------------------------------------------------------------------------

def raw_url(link: str) -> str | None:
    link = link.strip()
    rules = [
        (r"pobb\.in/(?:u/[^/]+/)?([\w-]+)", "https://pobb.in/{}/raw"),
        (r"pastebin\.com/(?:raw/)?(\w+)", "https://pastebin.com/raw/{}"),
        (r"poe\.ninja/(?:poe1/)?pob/(?:raw/)?(\w+)", "https://poe.ninja/pob/raw/{}"),
        (r"maxroll\.gg/poe/pob/(\w+)", "https://maxroll.gg/poe/api/pob/{}"),
    ]
    for pat, fmt in rules:
        m = re.search(pat, link)
        if m:
            return fmt.format(m.group(1))
    return None


def fetch_code(link: str) -> str:
    url = raw_url(link)
    if not url:
        return link.strip()  # 直接貼上的匯出碼
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        body = r.read().decode("utf-8", "replace").strip()
    if body.startswith("{"):  # maxroll 回傳 JSON
        body = json.loads(body).get("data", body)
    return body


def decode_code(code: str) -> str:
    code = code.strip().replace("-", "+").replace("_", "/")
    code += "=" * (-len(code) % 4)
    return zlib.decompress(base64.b64decode(code)).decode("utf-8")

# ---------------------------------------------------------------------------
# 2. POB 計算
# ---------------------------------------------------------------------------

def run_engine(pob_dir: Path, xml: str, candidates=None, scan=None) -> dict:
    with tempfile.TemporaryDirectory() as td:
        req_p, out_p = Path(td) / "req.json", Path(td) / "out.json"
        req_p.write_text(json.dumps({"xml": xml, "candidates": candidates or [], "scan": scan or {}}), "utf-8")
        src = pob_dir / "src"
        env = dict(os.environ)
        env["LUA_PATH"] = f"{pob_dir / 'runtime' / 'lua'}/?.lua;{pob_dir / 'runtime' / 'lua'}/?/init.lua;;"
        p = subprocess.run([os.environ.get("LUAJIT", "luajit"), str(ENGINE), str(req_p), str(out_p)],
                           cwd=src, env=env, stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=1800)
        if not out_p.exists():
            raise RuntimeError("POB 計算失敗：\n" + (p.stdout[-3000:] + p.stderr[-3000:]))
        res = json.loads(out_p.read_text("utf-8"))
        if "error" in res:
            raise RuntimeError(res["error"])
        return res

# ---------------------------------------------------------------------------
# 3. 精簡給 AI 的資料
# ---------------------------------------------------------------------------

def r1(x):
    return round(x, 1) if isinstance(x, (int, float)) else x


def short(res: dict) -> dict:
    """把 POB 結果縮小成提示用的資料（數字四捨五入）"""
    def slim(d):
        return {k: r1(v) for k, v in d.items() if k in ("dpsPct", "ehpPct", "lifeDelta", "esDelta", "points", "attrShort", "res", "physMaxHitPct")}
    out = {"baseline": {k: r1(v) for k, v in res["baseline"].items()}}
    ts = res.get("treeScan") or {}
    for k in ("bestOverall", "bestDefence", "cheapestToRemove"):
        out.setdefault("treeScan", {})[k] = [{"node": e["node"], "stats": e["stats"], **slim(e["result"])} for e in ts.get(k, [])]
    out["supportScan"] = []
    for ss in res.get("supportScans") or []:
        out["supportScan"].append({
            "group": ss.get("group"), "skills": ss.get("skills"), "error": ss.get("error"),
            "bestSwaps": [{"replace": e["replace"], "with": e["with"], **slim(e["result"])} for e in ss.get("bestSwaps", [])],
            "currentSupportValue": [{"gem": e["gem"], "removedDpsPct": r1(e["removedDpsPct"])} for e in ss.get("currentSupportValue", [])],
        })
    out["statScan"] = [{"mod": e["mod"], **slim(e["result"])} for e in res.get("statScan", [])]
    if res.get("candidates"):
        out["candidates"] = [{"candidate": c["candidate"], **({"error": c["error"]} if "error" in c else slim(c["result"]))} for c in res["candidates"]]
    return out

# ---------------------------------------------------------------------------
# 4. Claude
# ---------------------------------------------------------------------------

CAND_FIELDS = ["type", "reason", "node", "remove", "add", "text", "slot", "old", "new", "gem"]
CAND_SCHEMA = {
    "type": "object",
    "properties": {
        "candidates": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "type": {"type": "string", "enum": ["tree_add", "tree_remove", "tree_swap", "custom_mod", "item", "gem_swap", "gem_add", "gem_level"]},
                    "reason": {"type": "string"},
                    "node": {"type": ["string", "null"]},
                    "remove": {"type": ["string", "null"]},
                    "add": {"type": ["string", "null"]},
                    "text": {"type": ["string", "null"]},
                    "slot": {"type": ["string", "null"]},
                    "old": {"type": ["string", "null"]},
                    "new": {"type": ["string", "null"]},
                    "gem": {"type": ["string", "null"]},
                    "group": {"type": ["integer", "null"]},
                    "level": {"type": ["integer", "null"]},
                    "quality": {"type": ["integer", "null"]},
                },
                "required": CAND_FIELDS + ["group", "level", "quality"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["candidates"],
    "additionalProperties": False,
}

SYSTEM = """你是 Path of Exile 1（3.x）的 Build 顧問，搭配 Path of Building（POB）計算引擎工作。
規則：
- 你提出的每個改動都會交給 POB 實際計算；最後的報告只能引用 POB 算出來的數字，不可自行估算。
- POB 名稱一律用英文原名（天賦、寶石、裝備、詞綴），報告用繁體中文（台灣用語），英文名稱可附在中文後面括號。
- 注意 build 的 config（敵人狀態、增益開關），它會影響數字；若懷疑設定不合理，要在報告指出。
- 數字解讀：dpsPct / ehpPct 是相對目前的百分比變化；points 是需要的天賦點數；attrShort > 0 代表屬性需求不足。
"""

PROPOSE_GUIDE = """以下是一個 build 的 POB 摘要與自動掃描結果。請提出 8~20 個「值得用 POB 驗證」的具體改動，涵蓋傷害、坦度、與可行的換裝方向。
可用的改動類型（欄位沒用到填 null）：
- tree_add: node=要點的天賦名稱（會自動含路徑點數）
- tree_remove: node=要拔掉的已點天賦
- tree_swap: remove=拔掉的天賦, add=改點的天賦（測洗點）
- custom_mod: text=一行或多行 POB 詞綴（英文，換行分隔），用來模擬「裝備上多了某詞綴」，例如 "+1 to Level of all Spell Skill Gems"
- item: slot=欄位（如 Helmet、Body Armour、Ring 1、Weapon 1、Amulet），text=POB 可匯入的完整裝備文字（Rarity: UNIQUE 傳奇時第一行名稱、第二行基底即可；稀有裝要寫 Rarity: RARE、名稱、基底、詞綴）
- gem_swap: group=寶石組編號(null=主技能), old=原寶石, new=新寶石（可給 level/quality）
- gem_add: group, new
- gem_level: group, gem=寶石名稱(null=整組), level, quality
自動掃描已經測過的東西不用重提，除非是組合（例如換兩顆輔助）。reason 用一句繁中說明理由。"""

REPORT_GUIDE = """以下是 build 摘要、POB 自動掃描、以及你先前提出的改動經 POB 驗證後的結果。
請寫一份繁體中文的升級建議報告（Markdown）：
1. 一段話總結這個 build 現況（主技能、DPS、EHP、明顯弱點如抗性未滿、屬性不足、物理最大承受傷害偏低等）。
2. 「建議優先順序」表格：改動、DPS 變化、EHP 變化、成本/難度（天賦點、大概的通貨等級：便宜/中/貴，若不確定就說不確定）。只列 POB 驗證過且有正收益的。
3. 分段說明：天賦樹、技能寶石、裝備（哪個欄位最值得升級、要追哪些詞綴，引用 statScan / custom_mod 的邊際價值）、防禦。
4. 「POB 驗證失敗或結果不佳」的提案簡短列出，讓玩家知道哪些不值得做。
5. 注意事項：POB 計算依賴 config 設定，有疑慮處要點出。
每個數字都要來自資料；沒有驗證的想法必須標明「未經 POB 驗證」。"""


def claude_client():
    import anthropic
    return anthropic.Anthropic()


def text_of(resp) -> str:
    if resp.stop_reason == "refusal":
        raise RuntimeError("Claude 拒絕了這個請求")
    return "".join(b.text for b in resp.content if b.type == "text")


def propose(client, summary: dict, scans: dict) -> list[dict]:
    payload = json.dumps({"summary": summary, "scans": scans}, ensure_ascii=False)
    resp = client.beta.messages.create(
        model=MODEL, max_tokens=16000,
        betas=["server-side-fallback-2026-07-01"], fallbacks="default",
        system=SYSTEM,
        output_config={"effort": "high", "format": {"type": "json_schema", "schema": CAND_SCHEMA}},
        messages=[{"role": "user", "content": PROPOSE_GUIDE + "\n\n" + payload}],
    )
    data = json.loads(text_of(resp))
    cands = []
    for c in data["candidates"]:
        cands.append({k: v for k, v in c.items() if v is not None})
    return cands, resp.usage


def write_report(client, summary: dict, scans: dict, verified: list) -> str:
    payload = json.dumps({"summary": summary, "scans": scans, "verifiedCandidates": verified}, ensure_ascii=False)
    with client.beta.messages.stream(
        model=MODEL, max_tokens=32000,
        betas=["server-side-fallback-2026-07-01"], fallbacks="default",
        system=SYSTEM,
        output_config={"effort": "high"},
        messages=[{"role": "user", "content": REPORT_GUIDE + "\n\n" + payload}],
    ) as stream:
        resp = stream.get_final_message()
    return text_of(resp), resp.usage

# ---------------------------------------------------------------------------
# 5. 無 AI 時的純數據報告
# ---------------------------------------------------------------------------

def fmt(v, unit="%"):
    return f"{v:+.1f}{unit}" if isinstance(v, (int, float)) else "-"


def plain_report(res: dict, sc: dict) -> str:
    s, b = res["summary"], res["baseline"]
    main = next((g for g in s["socketGroups"] if g["isMain"]), None)
    L = [f"# POB 升級分析（純計算，無 AI）", "",
         f"- 職業：{s.get('className')} / {s.get('ascendancy')}　等級 {s.get('level')}",
         f"- 主技能：{' + '.join(main['gems']) if main else '?'}",
         f"- DPS：{b.get('DPS', 0):,.0f}　EHP：{b.get('TotalEHP', 0):,.0f}　生命 {b.get('Life', 0):,.0f}　ES {b.get('EnergyShield', 0):,.0f}",
         f"- 抗性 火/冰/電/混：{b.get('FireResist')}/{b.get('ColdResist')}/{b.get('LightningResist')}/{b.get('ChaosResist')}",
         f"- 引擎：{res.get('engine')}，計算 {res.get('seconds', 0):.1f} 秒", ""]
    L += ["## 天賦：每點效益最高", "| 天賦 | 點數 | DPS | EHP |", "|---|---|---|---|"]
    for e in sc["treeScan"]["bestOverall"]:
        L.append(f"| {e['node']} | {e['points']} | {fmt(e['dpsPct'])} | {fmt(e['ehpPct'])} |")
    L += ["", "## 天賦：防禦向", "| 天賦 | 點數 | DPS | EHP |", "|---|---|---|---|"]
    for e in sc["treeScan"]["bestDefence"]:
        L.append(f"| {e['node']} | {e['points']} | {fmt(e['dpsPct'])} | {fmt(e['ehpPct'])} |")
    L += ["", "## 天賦：拔掉損失最小（可洗點）", "| 天賦 | 釋放點數 | DPS | EHP |", "|---|---|---|---|"]
    for e in sc["treeScan"]["cheapestToRemove"]:
        L.append(f"| {e['node']} | {-e['points']} | {fmt(e['dpsPct'])} | {fmt(e['ehpPct'])} |")
    for ss in sc["supportScan"]:
        L += ["", f"## 輔助寶石：第 {ss['group']} 組（{ss['skills']}）"]
        if ss["currentSupportValue"]:
            L.append("現有輔助拔掉後 DPS：" + "、".join(f"{e['gem']} {fmt(e['removedDpsPct'])}" for e in ss["currentSupportValue"]))
            L.append("")
        L += ["| 拔掉 | 換成 | DPS |", "|---|---|---|"]
        for e in ss["bestSwaps"]:
            L.append(f"| {e['replace']} | {e['with']} | {fmt(e['dpsPct'])} |")
    L += ["", "## 詞綴邊際價值（模擬裝備多一條詞綴）", "| 詞綴 | DPS | EHP |", "|---|---|---|"]
    for e in sc["statScan"]:
        L.append(f"| {e['mod']} | {fmt(e['dpsPct'])} | {fmt(e['ehpPct'])} |")
    return "\n".join(L) + "\n"

# ---------------------------------------------------------------------------

def main():
    ap = argparse.ArgumentParser(description="POB 升級顧問")
    ap.add_argument("link", help="POB 連結（pobb.in / pastebin / poe.ninja）或匯出碼；也可以是 .xml 檔路徑")
    ap.add_argument("--pob", default=os.environ.get("POB_DIR", str(HERE / "PathOfBuilding")))
    ap.add_argument("--out", default="report.md")
    ap.add_argument("--no-ai", action="store_true", help="只跑 POB 掃描，不呼叫 Claude")
    ap.add_argument("--json", help="另存完整計算結果 JSON")
    a = ap.parse_args()

    pob = Path(a.pob).resolve()
    if a.link.endswith(".xml") and Path(a.link).exists():
        xml = Path(a.link).read_text("utf-8")
    else:
        xml = decode_code(fetch_code(a.link))

    print("▶ POB 計算基準與自動掃描…", file=sys.stderr)
    res = run_engine(pob, xml)
    sc = short(res)
    log = {"scan": res}

    if a.no_ai:
        report = plain_report(res, sc)
    else:
        client = claude_client()
        scans = {k: sc[k] for k in ("treeScan", "supportScan", "statScan")}
        scans["baseline"] = sc["baseline"]
        print("▶ Claude 提出候選改動…", file=sys.stderr)
        cands, u1 = propose(client, res["summary"], scans)
        print(f"  {len(cands)} 個候選，交給 POB 驗證…", file=sys.stderr)
        res2 = run_engine(pob, xml, candidates=cands, scan={"tree": False, "supports": False, "stats": False})
        verified = short(res2).get("candidates", [])
        log["candidates"] = res2.get("candidates")
        print("▶ Claude 撰寫報告…", file=sys.stderr)
        report, u2 = write_report(client, res["summary"], scans, verified)
        cost = (u1.input_tokens + u2.input_tokens) * 4 / 1e6 + (u1.output_tokens + u2.output_tokens) * 20 / 1e6
        report += f"\n\n---\n_POB {res.get('engine')} 實算；Claude {MODEL}；本次約 US${cost:.3f}_\n"

    Path(a.out).write_text(report, "utf-8")
    if a.json:
        Path(a.json).write_text(json.dumps(log, ensure_ascii=False, indent=1), "utf-8")
    print(f"✔ 報告已寫入 {a.out}", file=sys.stderr)


if __name__ == "__main__":
    main()
