"""
End-to-end SimReady demo: parse a SimReady prop -> compile MJCF ->
MuJoCo drop test -> property fidelity report.

Usage (rtg132 environment):

    python simready/demo_drop_test.py
    python simready/demo_drop_test.py --usd path/to/sm_something.usd \
        --height 0.8 --out simready_demo_out
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))

from simready.adapter import from_usd
from simready.mujoco_bridge import build_mjcf, run_drop_test, \
    fidelity_report, render_frames

DEFAULT_ASSET = Path(__file__).resolve().parent.parent / \
    "assets" / "external" / "simready" / "alcohol_a01_simready_usd" / \
    "sm_alcohol_a01_01.usd"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--usd", type=Path, default=DEFAULT_ASSET,
                    help="SimReady prop USD interface file")
    ap.add_argument("--height", type=float, default=0.5,
                    help="drop height of the COM above the floor [m]")
    ap.add_argument("--steps", type=int, default=1500,
                    help="max drop-test steps (2 ms each)")
    ap.add_argument("--out", type=Path, default=Path("simready_demo_out"),
                    help="output dir for the MJCF and rendered frames")
    args = ap.parse_args()

    # 1. parse the SimReady asset
    prop = from_usd(args.usd)
    print("[1] SimReady asset parsed from", args.usd)
    print(prop.summary())
    print()

    # 2. compile the MJCF drop scene (authored physics preserved verbatim)
    mjcf = build_mjcf(prop, drop_height=args.height)
    args.out.mkdir(parents=True, exist_ok=True)
    mjcf_path = args.out / f"simready_{prop.name}_drop.xml"
    mjcf_path.write_text(mjcf, encoding="utf-8")
    print(f"[2] MJCF written: {mjcf_path}")
    print()

    # 3. run the drop test on MuJoCo
    result = run_drop_test(mjcf, max_steps=args.steps)
    print("[3] Drop test finished "
          f"({len(result['z'])} steps, "
          f"{'settled' if result['settle_step'] is not None else 'not settled'})")
    print()

    # 4. fidelity: USD-authored vs MuJoCo-resolved
    print("[4] Property fidelity (authored vs resolved):")
    print(fidelity_report(prop, result))
    print()

    # 5. render start/end frames (no-op without a GL context)
    frames = render_frames(result, args.out / "frames", frames=(0, len(result["z"]) - 1))
    if frames:
        print("[5] Rendered frames:")
        for f in frames:
            print("    ", f)
    else:
        print("[5] Rendering skipped (no GL context available)")

    ok = result["settle_step"] is not None
    print("\nRESULT:", "PASS — asset parsed, physics preserved, prop settles"
          if ok else "FAIL — prop did not settle")
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
