"""Three.js 动态城市 demo 页生成器。

把 ``citymap`` 白模型 + :mod:`citymap.city_detail` 的细节层（建筑风格 /
行道树 / 行人路径 / 路灯 / demo 车辆路线）渲染成一个自包含的
``threejs_city_demo.html``（城市 JSON 内嵌），配合仓库根目录的静态服务
即可在浏览器中播放，也供 ``capture_city_demo.cjs`` 逐帧截屏录制视频。

用法（在仓库根目录）::

    python examples/demos/make_threejs_city_demo.py
    # → examples/demos/output_demos/threejs_city_demo.html
"""

import importlib.util
import json
import os
import sys

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                       "output_demos")
TEMPLATE = os.path.join(os.path.dirname(os.path.abspath(__file__)),
                        "city_demo_template.html")


def _city_payload_module():
    """Import ``server.payloads`` without triggering ``server/__init__``
    (which pulls FastAPI — unavailable in the minimal render env)."""
    try:
        from server import payloads          # noqa: F401  (normal env)
        return payloads
    except Exception:
        spec = importlib.util.spec_from_file_location(
            "payloads", os.path.join(REPO, "server", "payloads.py"))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


def build_city_data(source: str = "mini", n_peds: int = 36,
                    n_cars: int = 40) -> dict:
    """City payload (same shape as the WebSocket `created` message) plus
    demo car routes for standalone playback."""
    from citymap import CityMap, city_detail

    if source in ("mini", "mini_city"):
        cm = CityMap.from_osm(os.path.join(REPO, "assets", "city",
                                           "mini_city.osm"))
    elif source and os.path.exists(source):
        cm = CityMap.from_osm(source)
    else:
        cm = CityMap.from_flat(size=100.0)

    payloads = _city_payload_module()
    data = payloads.city_payload(cm)
    # the live console streams traffic from the coupler; the standalone demo
    # plays deterministic routes instead
    data["detail"] = city_detail(cm, n_peds=n_peds, n_cars=n_cars)
    return data


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    data = build_city_data()
    with open(TEMPLATE, encoding="utf-8") as f:
        html = f.read()
    marker = "__CITY_DATA__"
    assert marker in html, "template lost its data placeholder"
    html = html.replace(marker, json.dumps(data, separators=(",", ":")))
    out = os.path.join(OUT_DIR, "threejs_city_demo.html")
    with open(out, "w", encoding="utf-8") as f:
        f.write(html)
    print(f"wrote {out} "
          f"({os.path.getsize(out) // 1024} KB, "
          f"{len(data['buildings'])} buildings, "
          f"{len(data.get('detail', {}).get('trees', []))} trees, "
          f"{len(data.get('detail', {}).get('peds', []))} peds, "
          f"{len(data.get('detail', {}).get('cars', []))} cars)")


if __name__ == "__main__":
    sys.path.insert(0, REPO)
    main()
