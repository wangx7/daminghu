#!/usr/bin/env python3
"""Georeferenced Esri World Imagery crop + proposed Xiayuan footprints.

Source: Esri World Imagery raster tiles (Web Mercator, WGS84), z=19.
Outputs:
  docs/实景参考/遐园/航拍参考_Esri正射_z19.jpg
  docs/实景参考/遐园/航拍校正图_Esri底图.png
"""
import json
import math

from PIL import Image, ImageDraw, ImageEnhance, ImageFont

ROOT = "/Users/wx/Documents/github/daminghu"
LAT0, LNG0 = 36.67419, 117.02029
M_LAT = math.pi / 180 * 6378137
M_LNG = M_LAT * math.cos(math.radians(LAT0))

# Esri tile window used when downloading /tmp/esri_xy_z19.jpg
Z = 19
TX0, TY0 = 432559, 204662
R = 6378137.0
RES = 2 * math.pi * R / (256 * 2 ** Z)

BASE = Image.open("/tmp/esri_xy_z19.jpg").convert("RGB")
BW, BH = BASE.size


def pixel_to_local(px, py):
    x_m = TX0 * 256 * RES + px * RES - math.pi * R
    y_m = math.pi * R - (TY0 * 256 * RES + py * RES)
    lng = x_m / R * 180 / math.pi
    lat = (2 * math.atan(math.exp(y_m / R)) - math.pi / 2) * 180 / math.pi
    return (lng - LNG0) * M_LNG, -(lat - LAT0) * M_LAT


def local_to_pixel(x, z):
    lng = LNG0 + x / M_LNG
    lat = LAT0 - z / M_LAT
    x_m = lng / 180 * math.pi * R
    y_m = math.log(math.tan(math.pi / 4 + lat / 180 * math.pi / 2)) * R
    px = (x_m + math.pi * R) / RES - TX0 * 256
    py = (math.pi * R - y_m) / RES - TY0 * 256
    return px, py


X0, X1, Z0, Z1 = -485, -285, 135, 265
p0 = local_to_pixel(X0, Z0)
p1 = local_to_pixel(X1, Z1)
box = (int(min(p0[0], p1[0])), int(min(p0[1], p1[1])), int(max(p0[0], p1[0])), int(max(p0[1], p1[1])))
crop = BASE.crop(box)
S = 8
crop = crop.resize(((X1 - X0) * S, (Z1 - Z0) * S), Image.LANCZOS)
crop = ImageEnhance.Brightness(crop).enhance(1.15)
crop = ImageEnhance.Contrast(crop).enhance(1.1)
crop.save(f"{ROOT}/docs/实景参考/遐园/航拍参考_Esri正射_z19.jpg", quality=92)

osm = json.load(open("/tmp/xy_osm.json"))
d = ImageDraw.Draw(crop, "RGBA")


def P(x, z):
    return ((x - X0) * S, (z - Z0) * S)


def font_cn(size):
    try:
        return ImageFont.truetype("/System/Library/Fonts/STHeiti Medium.ttc", size)
    except Exception:
        return ImageFont.load_default()


def label(text, xy, color=(255, 255, 255, 255), size=20, anchor="lm"):
    f = font_cn(size)
    d.text(xy, text, font=f, fill=(0, 0, 0, 220), anchor=anchor, stroke_width=3, stroke_fill=(0, 0, 0, 180))
    d.text(xy, text, font=f, fill=color, anchor=anchor)


def rect(cx, cz, w, dep, text, color):
    x0, y0 = P(cx - w / 2, cz - dep / 2)
    x1, y1 = P(cx + w / 2, cz + dep / 2)
    d.rectangle([x0, y0, x1, y1], fill=color[:3] + (110,), outline=color, width=3)
    if text:
        label(text, (x1 + 6, (y0 + y1) / 2), color)


# OSM boundary / water / corridors
poly = osm["576692134"]
d.line([P(*p) for p in poly] + [P(*poly[0])], fill=(255, 214, 0, 230), width=3)
for wid in ("576692129", "576692149"):
    d.line([P(*p) for p in osm[wid]], fill=(0, 190, 255, 220), width=4)
d.polygon([P(*p) for p in osm["576692142"]], fill=(0, 120, 200, 110), outline=(0, 190, 255, 230))
for wid in ("576692196", "576692207", "1141852030", "1142015960"):
    d.line([P(*p) for p in osm[wid]], fill=(255, 90, 90, 230), width=4)
for wid in ("576692168", "1141852029", "1142015961", "1142015962"):
    d.line([P(*p) for p in osm[wid]], fill=(255, 120, 0, 255), width=5)

# Proposed footprints
rect(-305, 190, 10, 5, "遐园东门", (255, 255, 0, 255))
d.line([P(-312, 173), P(-312, 225)], fill=(255, 255, 0, 220), width=5)

cx, cz, r = -324, 152, 5
pts = [P(cx + r * math.cos(a), cz + r * math.sin(a)) for a in [math.pi / 6 + i * math.pi / 3 for i in range(6)]]
d.polygon(pts, fill=(255, 160, 60, 120), outline=(255, 160, 60, 255))
label("浩然亭", (P(cx + r + 1, cz)[0], P(cx, cz)[1]), (255, 180, 80, 255), 24)

rect(-344, 230, 6, 6, "苍碧亭", (120, 255, 140, 255))
rect(-378, 224, 7, 18, "明漪舫", (255, 120, 200, 255))
rect(-397, 170, 9, 3, "玉佩桥", (255, 140, 0, 255))
rect(-369, 156, 18, 8, "国学讲堂（抱璧堂）", (180, 220, 255, 255))
rect(-399, 203, 4, 62, "金丝榭", (255, 200, 120, 255))
rect(-453, 176, 48, 36, "奎虚书藏", (255, 80, 80, 255))

label("玉带河", (P(-384, 195)[0] + 6, P(-384, 195)[1]), (0, 220, 255, 255), 20)
label("荷塘", (P(-355, 222)[0], P(-355, 210)[1]), (0, 220, 255, 255), 22, "mm")

d.text((P(-465, 142)[0], P(-465, 142)[1]), "N ↑", font=font_cn(26), fill=(255, 255, 255, 255),
       stroke_width=3, stroke_fill=(0, 0, 0, 200))
sx, sy = P(-460, 258)
d.rectangle([sx, sy, sx + 20 * S, sy + 4], fill=(255, 255, 255, 255), outline=(0, 0, 0, 255))
d.text((sx, sy - 30), "0          20 m", font=font_cn(26), fill=(255, 255, 255, 255),
       stroke_width=3, stroke_fill=(0, 0, 0, 200))

d.rectangle([8, 8, 860, 88], fill=(0, 0, 0, 150))
d.text((20, 14), "遐园 · Esri 正射影像校正图（z19，约 0.24 m/px）", font=font_cn(28), fill=(255, 255, 255, 255))
d.text((20, 54), "黄=OSM 边界  红=现状廊/路  蓝=玉带河/荷塘  彩框=建议构件落位（待现场校准）",
       font=font_cn(18), fill=(230, 230, 230, 255))

crop.save(f"{ROOT}/docs/实景参考/遐园/航拍校正图_Esri底图.png")
print("saved", crop.size)
