#!/usr/bin/env python3
"""下載 PathOfBuilding-Community 最新正式版，並修補成標準 LuaJIT 能跑的樣子。

POB 官方用的是修改過的 LuaJIT，支援 `x ..= y`、`a?.b` 這類語法；一般 luajit 不支援。
這支腳本把少數用到這些語法的地方改寫成標準寫法，最後逐檔做語法檢查。

用法：python setup_pob.py [目標目錄，預設 ./PathOfBuilding] [--tag v2.69.0]
"""
import re
import subprocess
import sys
from pathlib import Path

REPO = "https://github.com/PathOfBuildingCommunity/PathOfBuilding.git"


def latest_tag() -> str:
    out = subprocess.run(["git", "ls-remote", "--tags", REPO], capture_output=True, text=True, check=True).stdout
    tags = re.findall(r"refs/tags/(v\d+\.\d+\.\d+)$", out, re.M)
    return max(tags, key=lambda t: tuple(int(x) for x in t[1:].split(".")))


COMPOUND = re.compile(r"^(\s*)([\w.\[\]\"']+)\s*(\.\.|\+|-|\*|/)=\s*(.+)$")


def patch_line(line: str) -> str:
    m = COMPOUND.match(line)
    if m and not line.lstrip().startswith("--"):
        ind, lhs, op, rhs = m.groups()
        line = f"{ind}{lhs} = {lhs} {op} ({rhs})" if op != ".." else f"{ind}{lhs} = {lhs} .. {rhs}"
    # `(expr)?.:method()` → `(expr):method()`（POB 3.30 有一處這樣寫）
    line = line.replace(")?.:", "):")
    return line


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    dest = Path(args[0] if args else "PathOfBuilding")
    tag = sys.argv[sys.argv.index("--tag") + 1] if "--tag" in sys.argv else latest_tag()
    if not (dest / "src").exists():
        subprocess.run(["git", "clone", "--depth", "1", "--branch", tag, REPO, str(dest)], check=True)
    print(f"POB {tag} → {dest}")

    bad = []
    for f in sorted((dest / "src").rglob("*.lua")):
        if "Export" in f.parts:  # 資料匯出工具，計算用不到
            continue
        text = f.read_text("utf-8", errors="surrogateescape")
        new = "\n".join(patch_line(l) for l in text.split("\n"))
        if new != text:
            f.write_text(new, "utf-8", errors="surrogateescape")
            print("  已修補", f.relative_to(dest))
        r = subprocess.run(["luajit", "-b", str(f), "/dev/null"], capture_output=True, text=True)
        if r.returncode != 0:
            bad.append(r.stderr.strip())
    if bad:
        print("以下檔案標準 LuaJIT 無法解析，需要再補修補規則：", *bad, sep="\n  ")
        sys.exit(1)
    (dest / "VERSION").write_text(tag)
    print("語法檢查通過")


if __name__ == "__main__":
    main()
