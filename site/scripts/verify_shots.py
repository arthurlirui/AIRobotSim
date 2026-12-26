# 程序化视觉验证：正确解码 PNG（含反滤波），检查每张截图有真实渲染内容。
import sys
import tempfile
import zlib, struct
from pathlib import Path


SHOTS_DIR = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(tempfile.gettempdir()) / "site-shots"


def png_pixels(path: str):
    data = Path(path).read_bytes()
    pos = 8
    w = h = 0
    bpp = 3
    idat = b""
    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        ctype = data[pos + 4 : pos + 8]
        if ctype == b"IHDR":
            w, h, depth, color = struct.unpack(">IIBB", data[pos + 8 : pos + 18])
            assert depth == 8 and color in (2, 6), f"depth={depth} color={color}"
            bpp = 3 if color == 2 else 4
        elif ctype == b"IDAT":
            idat += data[pos + 8 : pos + 8 + length]
        pos += 12 + length
    raw = zlib.decompress(idat)
    stride = w * bpp + 1
    prev = bytearray(w * bpp)
    rows = []
    for y in range(h):
        row = bytearray(raw[y * stride + 1 : (y + 1) * stride])
        f = raw[y * stride]
        if f == 1:
            for i in range(bpp, len(row)):
                row[i] = (row[i] + row[i - bpp]) & 255
        elif f == 2:
            for i in range(len(row)):
                row[i] = (row[i] + prev[i]) & 255
        elif f == 3:
            for i in range(len(row)):
                left = row[i - bpp] if i >= bpp else 0
                row[i] = (row[i] + ((left + prev[i]) >> 1)) & 255
        elif f == 4:
            for i in range(len(row)):
                a = row[i - bpp] if i >= bpp else 0
                b = prev[i]
                c = prev[i - bpp] if i >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                row[i] = (row[i] + pr) & 255
        prev = row
        rows.append(row)
    return w, h, bpp, rows


def stats(path: str) -> dict:
    w, h, bpp, rows = png_pixels(path)
    lums = []
    colors = set()
    for y in range(0, h, 12):
        row = rows[y]
        for x in range(0, w * bpp, bpp * 12):
            r, g, b = row[x], row[x + 1], row[x + 2]
            lums.append(0.299 * r + 0.587 * g + 0.114 * b)
            colors.add((r // 16, g // 16, b // 16))
    mean = sum(lums) / len(lums)
    std = (sum((v - mean) ** 2 for v in lums) / len(lums)) ** 0.5
    return {"mean_lum": round(mean, 1), "lum_std": round(std, 1), "unique_colors": len(colors)}


fail = False
for name in ["1-hero", "2-solutions", "3-demo", "4-how", "5-pipeline", "6-faq", "7-rf-fullscreen"]:
    s = stats(str(SHOTS_DIR / f"{name}.png"))
    # 真实渲染内容：色彩种类多 + 亮度有分布（纯色/空白页 std 接近 0）
    ok = s["unique_colors"] > 15 and s["lum_std"] > 8
    print(f"{name}: {s}  {'OK' if ok else 'SUSPICIOUS'}")
    fail |= not ok
sys.exit(1 if fail else 0)
