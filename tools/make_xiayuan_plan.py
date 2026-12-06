#!/usr/bin/env python3
"""Generate an annotated layout-calibration sheet for Xiayuan Garden.

Undercut: packages/web-client/public/assets/survey/satellite.jpg (WGS84 bounds).
Overlay: OSM garden boundary / water / corridors + proposed replacement footprints.
Usage: python3 tools/make_xiayuan_plan.py
"""
import json
import math

from PIL import Image, ImageDraw, ImageEnhance, ImageFont

ROOT = "/Users/wx/Documents/github/daminghu"
CFG = json.load(open(f"{ROOT}/packages/web-client/public/assets/survey/satellite.json"))
IM = Image.open(f"{ROOT}/packages/web-client/public/assets/survey/satellite.jpg").convert("RGB")
W, H = IM.size
LAT0, LNG0 = 36.67419, 117.02029
M_LAT = math.pi / 180 * 6378137
M_LNG = M_LAT * math.cos(math.radians(LAT0))
MPX = (CFG["east"] - CFG["west"]) * M_LNG / W
MPY = (CFG["north"] - CFG["south"]) * M_LAT / H

X0, X1, Z0, Z1 = -485, -285, 135, 265
S = 8


def world2native(x, z):
    lat = LAT0 - z / M_LAT
    lng = LNG0 + x / M_LNG
    px = (lng - CFG["west"]) / (CFG["east"] - CFG["west"]) * W
    py = (CFG["north"] - lat) / (CFG["north"] - CFG["south"]) * H
    return px, py


def P(x, z):
    return ((x - X0) * S, (z - Z0) * S)


def font_cn(size):
    try:
        return ImageFont.truetype("/System/Library/Fonts/STHeiti Medium.ttc", size)
    except Exception:
        return ImageFont.load_default()


def label(draw, text, xy, color=(255, 255, 255, 255), size=20, anchor="lm"):
    f = font_cn(size)
    draw.text(xy, text, font=f, fill=(0, 0, 0, 220), anchor=anchor, stroke_width=3, stroke_fill=(0, 0, 0, 180))
    draw.text(xy, text, font=f, fill=color, anchor=anchor)


p0 = world2native(X0, Z0)
p1 = world2native(X1, Z1)
crop = IM.crop((int(p0[0]), int(p0[1]), int(p1[0]), int(p1[1]))).resize(((X1 - X0) * S, (Z1 - Z0) * S), Image.LANCZOS)
crop = ImageEnhance.Brightness(crop).enhance(1.35)
crop = ImageEnhance.Contrast(crop).enhance(1.15)
d = ImageDraw.Draw(crop, "RGBA")

osm = json.load(open("/tmp/xy_osm.json"))
# Garden boundary
poly = osm["576692134"]
d.line([P(*p) for p in poly] + [P(*poly[0])], fill=(255, 214, 0, 230), width=3)
# Stream + pond
for wid in ("576692129", "576692149"):
    d.line([P(*p) for p in osm[wid]], fill=(0, 190, 255, 220), width=4)
d.polygon([P(*p) for p in osm["576692142"]], fill=(0, 120, 200, 110), outline=(0, 190, 255, 230))
# Existing corridors / paths / bridges
for wid in ("576692196", "576692207", "1141852030", "1142015960"):
    d.line([P(*p) for p in osm[wid]], fill=(255, 90, 90, 230), width=4)
for wid in ("576692168", "1141852029", "1142015961", "1142015962"):
    d.line([P(*p) for p in osm[wid]], fill=(255, 120, 0, 255), width=5)


def rect(cx, cz, w, dep, text, color):
    x0, y0 = P(cx - w / 2, cz - dep / 2)
    x1, y1 = P(cx + w / 2, cz + dep / 2)
    d.rectangle([x0, y0, x1, y1], fill=color[:3] + (110,), outline=color, width=3)
    label(d, text, (x1 + 6, (y0 + y1) / 2), color)


# Current code's wall + wrong water pavilion (for comparison)
def dashed_rect(x0, z0, x1, z1, color, dash=14, gap=8):
    a, b = P(x0, z0), P(x1, z1)
    for seg in ((a[0], a[1], b[0], a[1]), (b[0], a[1], b[0], b[1]),
                (b[0], b[1], a[0], b[1]), (a[0], b[1], a[0], a[1])):
        xa, ya, xb, yb = seg
        length = math.hypot(xb - xa, yb - ya)
        n = max(1, int(length / (dash + gap)))
        for i in range(n + 1):
            t0 = i * (dash + gap) / length
            t1 = min(1, (i * (dash + gap) + dash) / length)
            d.line([(xa + (xb - xa) * t0, ya + (yb - ya) * t0),
                    (xa + (xb - xa) * t1, ya + (yb - ya) * t1)], fill=color, width=3)

dashed_rect(-426, 149, -310, 258, (255, 0, 180, 220))
label(d, "现有围墙 116×109", (P(-310, 258)[0] + 8, P(-310, 258)[1] - 8), (255, 0, 180, 255), 18)
rect(-366, 182, 18, 12, "", (255, 0, 180, 255))
label(d, "现有水榭（错位）", (P(-366, 174)[0], P(-366, 174)[1]), (255, 0, 180, 255), 18, "mm")

# Proposed footprints (current-state replica)
rect(-305, 190, 10, 5, "遐园东门", (255, 255, 0, 255))
d.line([P(-312, 173), P(-312, 225)], fill=(255, 255, 0, 220), width=5)

cx, cz, r = -324, 152, 5
pts = [P(cx + r * math.cos(a), cz + r * math.sin(a)) for a in [math.pi / 6 + i * math.pi / 3 for i in range(6)]]
d.polygon(pts, fill=(255, 160, 60, 120), outline=(255, 160, 60, 255))
label(d, "浩然亭", (P(cx + r + 1, cz)[0], P(cx, cz)[1]), (255, 180, 80, 255), 24)

rect(-344, 230, 6, 6, "苍碧亭", (120, 255, 140, 255))
rect(-378, 224, 7, 18, "明漪舫", (255, 120, 200, 255))
rect(-397, 170, 9, 3, "玉佩桥", (255, 140, 0, 255))
rect(-369, 156, 18, 8, "国学讲堂（抱璧堂）", (180, 220, 255, 255))
rect(-399, 203, 4, 62, "金丝榭", (255, 200, 120, 255))

rect(-453, 176, 48, 36, "奎虚书藏", (255, 80, 80, 255))

label(d, "玉带河", (P(-384, 195)[0] + 6, P(-384, 195)[1]), (0, 220, 255, 255), 20)
label(d, "荷塘", (P(-355, 222)[0], P(-355, 210)[1]), (0, 220, 255, 255), 22, "mm")

# North arrow + scale bar
d.text((P(-465, 142)[0], P(-465, 142)[1]), "N ↑", font=font_cn(26), fill=(255, 255, 255, 255),
       stroke_width=3, stroke_fill=(0, 0, 0, 200))
sx, sy = P(-460, 258)
d.rectangle([sx, sy, sx + 20 * S, sy + 4], fill=(255, 255, 255, 255), outline=(0, 0, 0, 255))
d.text((sx, sy - 30), "0          20 m", font=font_cn(26), fill=(255, 255, 255, 255),
       stroke_width=3, stroke_fill=(0, 0, 0, 200))

# Title
d.rectangle([8, 8, 800, 88], fill=(0, 0, 0, 150))
d.text((20, 14), "遐园 · 现状布局校正图（底图：项目 satellite.jpg，8 px/m）", font=font_cn(28), fill=(255, 255, 255, 255))
d.text((20, 54), "黄：OSM 园区边界  红：现状廊/路  蓝：玉带河/荷塘  品红：现有围墙与错位水榭  彩框：建议构件落位",
       font=font_cn(18), fill=(230, 230, 230, 255))

out = f"{ROOT}/docs/实景参考/遐园/遐园布局校正图.png"
crop.save(out)
print(out, crop.size)
