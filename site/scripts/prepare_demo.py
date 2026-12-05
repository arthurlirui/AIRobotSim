#!/usr/bin/env python3
"""Make the Three.js city demo self-contained for the project site.

Copies the generated demo HTML into public/demos/, rewrites its importmap to
a site-local vendor path, and copies the three.module.js runtime next to it.

Usage:  python3 scripts/prepare_demo.py
"""

import shutil
import subprocess
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
REPO = SITE.parent

SRC_HTML = REPO / "examples" / "demos" / "output_demos" / "threejs_city_demo.html"
SRC_THREE = REPO / "physics-lab" / "vendor" / "three.module.js"
OLD_IMPORTMAP = '"three": "/physics-lab/vendor/three.module.js"'
NEW_IMPORTMAP = '"three": "./vendor/three.module.js"'

dst_dir = SITE / "public" / "demos"
dst_html = dst_dir / "threejs_city_demo.html"
dst_three = dst_dir / "vendor" / "three.module.js"
dst_dir.mkdir(parents=True, exist_ok=True)

if not SRC_HTML.exists():
    raise SystemExit(
        f"missing {SRC_HTML} — run `python3 examples/demos/make_threejs_city_demo.py` first"
    )

html = SRC_HTML.read_text(encoding="utf-8")
if OLD_IMPORTMAP not in html:
    raise SystemExit(f"importmap not found in demo HTML (expected {OLD_IMPORTMAP!r})")
dst_html.write_text(html.replace(OLD_IMPORTMAP, NEW_IMPORTMAP), encoding="utf-8")

dst_three.parent.mkdir(parents=True, exist_ok=True)
shutil.copy2(SRC_THREE, dst_three)

print(f"[ok] {dst_html.relative_to(SITE)} ({dst_html.stat().st_size // 1024} KiB)")
print(f"[ok] {dst_three.relative_to(SITE)} ({dst_three.stat().st_size // 1024} KiB)")
