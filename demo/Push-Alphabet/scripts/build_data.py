#!/usr/bin/env python3
"""Extract the browser demo's letter geometry + cell constants from the upstream repo.

Reads ``external/push-alphabet`` (submodule) and writes ``src/data/letters.js``:

  * 26 letter footprints (the planner's simplified DejaVu Sans 80 mm glyph polygons,
    centred on each block's centre of mass), triangulated for Rapier colliders and
    kept as rings for the extruded 3D render;
  * each block's mass / inertia / radius from ``meta.json``;
  * the two arms' reach masks (1 cm grid, bit-packed) from ``reach_2f85_t25.json``;
  * layout and cell constants copied from ``tasks/ur5_bimanual/records.py`` (layout.json).

Run from anywhere:  py scripts/build_data.py
"""

from __future__ import annotations

import base64
import json
import math
import struct
from pathlib import Path

import numpy as np
import shapely
from shapely.affinity import rotate as af_rotate

HERE = Path(__file__).resolve().parent
DEMO = HERE.parent
REPO = DEMO.parent.parent
UP = REPO / "external" / "push-alphabet"
ASSETS = UP / "tasks" / "ur5_bimanual" / "assets"
LETTER_DIR = ASSETS / "letters_h80_t25"
REACH_JSON = ASSETS / "reach_2f85_t25.json"
CAL_JSON = ASSETS / "calibration.json"

SURFACE_Z = 0.75
RIG_Y = json.loads(CAL_JSON.read_text())["rig_origin"][1]
START_REACH_M = 0.03


def parse_wkb(b: bytes):
    """Minimal WKB Polygon reader -> list of rings [[x, y], ...] (little-endian)."""
    off = 1
    typ = struct.unpack_from("<I", b, off)[0]
    off += 4
    if typ != 3:
        raise ValueError(f"expected WKB Polygon, got type {typ}")
    nr = struct.unpack_from("<I", b, off)[0]
    off += 4
    rings = []
    for _ in range(nr):
        n = struct.unpack_from("<I", b, off)[0]
        off += 4
        pts = [struct.unpack_from("<dd", b, off + 16 * i) for i in range(n)]
        off += 16 * n
        if pts and pts[0] == pts[-1]:
            pts = pts[:-1]
        rings.append([[round(x, 6), round(y, 6)] for x, y in pts])
    return rings


def pack_mask(mask, nx, ny) -> str:
    """Bit-pack an nx x ny boolean grid (row-major i*ny + j)."""
    bits = bytearray((nx * ny + 7) // 8)
    for i in range(nx):
        for j in range(ny):
            if mask[i][j]:
                k = i * ny + j
                bits[k >> 3] |= 1 << (k & 7)
    return base64.b64encode(bytes(bits)).decode("ascii")


def fold_periods(poly, min_overlap=0.93, step_deg=5.0):
    """Goal-angle offsets the coverage metric cannot distinguish from 0 (upstream
    mpc_letter.fold_periods): local maxima of the self-overlap profile above 0.93."""
    area = poly.area
    deltas = np.arange(-180.0, 180.0, step_deg)
    ov = np.array([af_rotate(poly, d, origin=(0, 0)).intersection(poly).area / area
                   for d in deltas])
    folds = [(0.0, 1.0)]
    n = len(deltas)
    for i in range(n):
        if abs(deltas[i]) < step_deg / 2:
            continue
        if ov[i] >= min_overlap and ov[i] >= ov[(i - 1) % n] and ov[i] >= ov[(i + 1) % n]:
            folds.append((round(math.radians(float(deltas[i])), 4), round(float(ov[i]), 4)))
    return folds


def band_free(poly, min_overlap=0.93):
    """Largest |delta| (rad) whose whole 0..delta self-overlap stays >= 0.93,
    clipped to [0.06, 0.30] -- upstream LetterMPCPolicy.band_free."""
    area = poly.area
    tol = 0.0
    for d in np.arange(2.5, 42.5, 2.5):
        ok = all(af_rotate(poly, s * d, origin=(0, 0)).intersection(poly).area / area >= min_overlap
                 for s in (1, -1))
        if not ok:
            break
        tol = math.radians(float(d))
    return float(min(max(tol, 0.06), 0.30))


def main() -> None:
    letters = {}
    for ch in "ABCDEFGHIJKLMNOPQRSTUVWXYZ":
        d = LETTER_DIR / ch
        rings = parse_wkb((d / "footprint.wkb").read_bytes())
        meta = json.loads((d / "meta.json").read_text())
        poly = shapely.from_wkb((d / "footprint.wkb").read_bytes())
        tris = shapely.constrained_delaunay_triangles(poly).geoms
        tri_pts = []
        for t in tris:
            c = list(t.exterior.coords)[:3]
            a = 0.5 * abs((c[1][0] - c[0][0]) * (c[2][1] - c[0][1])
                          - (c[2][0] - c[0][0]) * (c[1][1] - c[0][1]))
            if a < 1e-10:
                continue
            ring = [[round(x, 6), round(y, 6)] for x, y in c]
            # CCW for Rapier convex hulls
            if (ring[1][0] - ring[0][0]) * (ring[2][1] - ring[0][1]) \
               - (ring[1][1] - ring[0][1]) * (ring[2][0] - ring[0][0]) < 0:
                ring.reverse()
            tri_pts.append(ring)
        xs = [p[0] for r in rings for p in r]
        ys = [p[1] for r in rings for p in r]
        rmax = max(math.hypot(x, y) for r in rings for x, y in r)
        letters[ch] = {
            "rings": rings,
            "tris": tri_pts,
            "mass": round(float(meta["mass_kg"]), 8),
            "area": round(float(meta["area_m2"]), 8),
            "inertia": round(float(meta["unit_inertia_zz_m2"]), 10),
            "rmax": round(rmax, 6),
            "bounds": [min(xs), min(ys), max(xs), max(ys)],
            "folds": fold_periods(poly),
            "band": round(band_free(poly), 4),
        }

    rd = json.loads(REACH_JSON.read_text())
    nx, ny = int(rd["nx"]), int(rd["ny"])
    masks = {}
    for name, arm in rd["arms"].items():
        sdf = arm["sdf"]
        start = [[sdf[i][j] >= START_REACH_M for j in range(ny)] for i in range(nx)]
        work = [[sdf[i][j] >= 0.0 for j in range(ny)] for i in range(nx)]
        masks[name] = {
            "start": pack_mask(start, nx, ny),
            "work": pack_mask(work, nx, ny),
        }

    layout = {
        "surfaceZ": SURFACE_Z,
        "rigY": RIG_Y,
        "rowX": -0.15,                     # row centre in the work-surface frame
        "gap": 0.032,
        "rowMax": 0.66,
        "maxWord": 7,
        "offset": [0.100, 0.135],
        "jitter": 0.012,
        "yawJitter": 0.5,
        "goalClear": 0.008,
        "blockClear": 0.045,
        "goalTol": 0.010,
        "xRange": [-0.505, 0.34],          # TABLE_X[0]+0.02, TABLE_X[1]-0.02 (flipped cell)
        "table": {"x": [-0.525, 0.36], "y": [-0.635, 0.635]},
        "thickness": 0.025,
        "heightMm": 80,
        "navy": "#01083e",
        "gold": "#d3ab2b",
        "shadeNavy": "#2a3bb0",
        "shadeGold": "#f4c94a",
        "pusherRadius": 0.011,             # closed 2F-85 footprint inscribed radius (22 mm across)
        "arms": {
            "left": {
                "id": 0,
                "base": [-0.5018177628517151, 0.47921043634414673 - RIG_Y],
                "home": [-0.15000502606623506, 0.5854628161480877 - RIG_Y, 0.2000049509481301],
            },
            "right": {
                "id": 1,
                "base": [-0.5123341679573059, 0.0912664383649826 - RIG_Y],
                "home": [-0.15002596056233622, -0.014527795485973568 - RIG_Y, 0.1999811096258033],
            },
        },
    }
    reach = {
        "x0": rd["x0"], "y0": rd["y0"], "step": rd["step"],
        "nx": nx, "ny": ny, "pivot": rd.get("turned_about"),
        "masks": masks,
    }

    out = DEMO / "src" / "data" / "letters.js"
    out.parent.mkdir(parents=True, exist_ok=True)
    header = (
        "// GENERATED by scripts/build_data.py from external/push-alphabet\n"
        "// (tasks/ur5_bimanual/assets/letters_h80_t25, reach_2f85_t25.json, calibration.json,\n"
        "// records.py). Do not edit; re-run the script instead.\n"
    )
    body = (
        "export const LETTERS = " + json.dumps(letters, separators=(",", ":")) + ";\n"
        "export const REACH = " + json.dumps(reach, separators=(",", ":")) + ";\n"
        "export const LAYOUT = " + json.dumps(layout, separators=(",", ":")) + ";\n"
    )
    out.write_text(header + body, encoding="utf-8")
    print(f"[ok] {out.relative_to(REPO)} ({out.stat().st_size // 1024} KiB, "
          f"{sum(len(v['tris']) for v in letters.values())} triangles, 26 letters)")


if __name__ == "__main__":
    main()
