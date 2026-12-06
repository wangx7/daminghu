#!/usr/bin/env python3
"""遐园相对布局坐标示意图（不依赖卫星底图）。

输出：
  docs/实景参考/遐园/遐园相对布局_坐标示意.png

坐标系与项目一致：
  原点 (0,0) = 历下亭 WGS84 36.67419N,117.02029E；+X 东，+Z 南，1 单位 = 1 m。
坐标为 OSM 边界 / Esri 正射 / 视频路线三方核对后的建议落位，现场仍需复核。
"""
import json
import math
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = "/Users/wx/Documents/github/daminghu"
OUT = f"{ROOT}/docs/实景参考/遐园/遐园相对布局_坐标示意.png"
OSM = "/tmp/xy_osm.json"

# 本地坐标显示范围（项目坐标，米）
X0, X1 = -475, -290
Z0, Z1 = 132, 262
S = 7  # px / m
PLOT_W = int((X1 - X0) * S)
PLOT_H = int((Z1 - Z0) * S)
PANEL = 470
W = PLOT_W + PANEL
H = 1260

img = Image.new("RGB", (W, H), (248, 246, 239))
d = ImageDraw.Draw(img, "RGBA")

FONT = "/System/Library/Fonts/STHeiti Medium.ttc"
FONT_L = "/System/Library/Fonts/STHeiti Light.ttc"


def font(size, bold=False):
    return ImageFont.truetype(FONT if bold else FONT_L, size)


def P(x, z):
    return ((x - X0) * S, (z - Z0) * S)


# ---- 背景网格 20 m ----
for x in range(-460, -280, 20):
    xa, ya = P(x, Z0)
    xb, yb = P(x, Z1)
    d.line([(xa, ya), (xb, yb)], fill=(220, 216, 206, 160), width=1)
    d.text((xa + 3, ya + 3), str(x), font=font(12), fill=(120, 116, 104, 220))
for z in range(140, 261, 20):
    xa, ya = P(X0, z)
    xb, yb = P(X1, z)
    d.line([(xa, ya), (xb, yb)], fill=(220, 216, 206, 160), width=1)
    d.text((xa + 3, ya + 3), str(z), font=font(12), fill=(120, 116, 104, 220))

# ---- OSM 边界 / 水系 / 廊路 ----
if os.path.exists(OSM):
    osm = json.load(open(OSM))
    poly = osm["576692134"]
    d.line([P(*p) for p in poly] + [P(*poly[0])], fill=(255, 214, 0, 230), width=3)
    for wid in ("576692129", "576692149"):
        d.line([P(*p) for p in osm[wid]], fill=(0, 178, 235, 220), width=4)
    d.polygon(
        [P(*p) for p in osm["576692142"]],
        fill=(0, 130, 200, 90), outline=(0, 178, 235, 230),
    )
    for wid in ("576692196", "576692207", "1141852030", "1142015960"):
        d.line([P(*p) for p in osm[wid]], fill=(235, 88, 88, 190), width=3)
    for wid in ("576692168", "1141852029", "1142015961", "1142015962"):
        d.line([P(*p) for p in osm[wid]], fill=(255, 132, 0, 240), width=5)


def label(text, x, z, color=(30, 30, 30), size=16, anchor="lm", dx=0, dy=0):
    p = P(x + dx / S, z + dy / S)
    d.text(p, text, font=font(size, True), fill=(255, 255, 255, 210),
           anchor=anchor, stroke_width=3, stroke_fill=(0, 0, 0, 170))
    d.text(p, text, font=font(size, True), fill=color, anchor=anchor)


def rect(cx, cz, w, dep, fill, outline, dashed=False, width=3):
    x0, y0 = P(cx - w / 2, cz - dep / 2)
    x1, y1 = P(cx + w / 2, cz + dep / 2)
    if dashed:
        dash, gap = 12, 7
        for seg in ((x0, y0, x1, y0), (x1, y0, x1, y1),
                    (x1, y1, x0, y1), (x0, y1, x0, y0)):
            xa, ya, xb, yb = seg
            length = math.hypot(xb - xa, yb - ya)
            n = max(1, int(length / (dash + gap)))
            for i in range(n + 1):
                t0 = i * (dash + gap) / length
                t1 = min(1, (i * (dash + gap) + dash) / length)
                d.line([(xa + (xb - xa) * t0, ya + (yb - ya) * t0),
                        (xa + (xb - xa) * t1, ya + (yb - ya) * t1)],
                       fill=outline, width=width)
    else:
        d.rectangle([x0, y0, x1, y1], fill=fill, outline=outline, width=width)


def hex_pavilion(cx, cz, r, fill, outline):
    pts = [P(cx + r * math.cos(a), cz + r * math.sin(a))
           for a in [math.pi / 6 + i * math.pi / 3 for i in range(6)]]
    d.polygon(pts, fill=fill, outline=outline)


# ---- 现存构件 ----
# 东门 + 东侧廊
rect(-305, 195, 10, 5, (255, 232, 90, 150), (255, 214, 0, 255))
d.line([P(-312, 165), P(-312, 225)], fill=(255, 214, 0, 220), width=5)
label("东门（白墙门屋 + 石碣）", -305, 188, (180, 130, 0), 16, "mm")

# 浩然亭（东北角临湖）
hex_pavilion(-324, 152, 5, (255, 170, 70, 150), (255, 150, 40, 255))
label("浩然亭", -324, 152, (210, 110, 20), 17, "mm", dy=-8)
label("NE 临湖", -324, 152, (120, 100, 80), 12, "mm", dy=10)

# 国学讲堂 / 抱璧堂（海岳楼旧址）
rect(-369, 156, 18, 8, (170, 215, 255, 150), (70, 140, 220, 255))
label("国学讲堂（抱璧堂）", -369, 156, (30, 90, 170), 16, "mm")

# 玉佩桥
rect(-397, 170, 9, 3, (255, 150, 40, 170), (255, 120, 0, 255))
label("玉佩桥", -397, 166, (190, 90, 0), 15, "mm")

# 金丝榭长廊
rect(-399, 203, 4, 62, (255, 205, 120, 140), (220, 150, 60, 255))
label("金丝榭长廊（N-S 约 62 m）", -394, 188, (150, 90, 20), 15, "lm")

# 明漪舫
rect(-378, 224, 7, 18, (255, 140, 200, 140), (220, 80, 160, 255))
label("明漪舫", -378, 224, (180, 50, 130), 16, "lm", dx=8)

# 苍碧亭（南侧假山）
rect(-344, 230, 6, 6, (120, 230, 150, 150), (40, 170, 90, 255))
label("苍碧亭（南侧假山）", -344, 230, (20, 130, 60), 16, "lm", dx=8)

# 奎虚书藏（西侧附属，不在主园墙内）
rect(-453, 176, 48, 36, (220, 90, 90, 120), (180, 50, 50, 255), dashed=True)
label("奎虚书藏（西侧附属）", -453, 176, (160, 40, 40), 16, "mm")

# ---- 遗址 / 已毁 ----
# 读书堂遗址（圆形台基）
cx, cz = P(-365, 181)
d.ellipse([cx - 16, cz - 16, cx + 16, cz + 16], outline=(120, 120, 120, 255), width=3)
label("读书堂遗址（圆形台基）", -365, 181, (90, 90, 90), 15, "mm", dy=12)

# 宏雅阁（已毁，读书堂北）
rect(-365, 168, 14, 8, (180, 180, 180, 70), (120, 120, 120, 255), dashed=True)
label("宏雅阁（已毁，遗址）", -365, 163, (90, 90, 90), 14, "mm")

# 博艺堂 / 湖天一角楼（西墙月亮门内，已毁）
rect(-421, 207, 12, 8, (180, 180, 180, 60), (120, 120, 120, 255), dashed=True)
label("博艺堂（已毁）", -427, 207, (90, 90, 90), 13, "rm")
rect(-421, 220, 12, 8, (180, 180, 180, 60), (120, 120, 120, 255), dashed=True)
label("湖天一角楼（已毁）", -427, 220, (90, 90, 90), 13, "rm")
# 西墙月亮门
label("月亮门（西墙）", -426, 214, (120, 120, 120), 13, "rm")

# ---- 关键相对距离 ----
def dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])

gate = (-305, 195)
ruin = (-365, 181)
school = (-369, 156)
haoran = (-324, 152)
bridge = (-397, 170)
relations = [
    (gate, ruin, f"东门 → 读书堂遗址 {dist(gate, ruin):.0f} m（西偏北）"),
    (ruin, school, f"读书堂 → 国学讲堂 {dist(ruin, school):.0f} m（北）"),
    (school, haoran, f"国学讲堂 → 浩然亭 {dist(school, haoran):.0f} m（东）"),
    (ruin, bridge, f"读书堂 → 玉佩桥 {dist(ruin, bridge):.0f} m（西偏北）"),
]
for a, b, text in relations:
    d.line([P(*a), P(*b)], fill=(80, 80, 80, 120), width=2)
    mx, mz = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    label(text, mx, mz - 5, (60, 60, 60), 12, "mm")

# 指北针 + 比例尺
nx, ny = P(-468, 140)
d.text((nx, ny), "N ↑", font=font(24, True), fill=(30, 30, 30, 255))
sx, sy = P(-460, 255)
d.rectangle([sx, sy, sx + 20 * S, sy + 5], fill=(30, 30, 30, 255))
d.text((sx, sy - 28), "0        20 m", font=font(18), fill=(30, 30, 30, 255))

# ---- 右侧面板 ----
px = PLOT_W + 24
py = 30
d.text((px, py), "遐园 · 相对位置与落位说明", font=font(26, True), fill=(30, 30, 30))
py += 48
notes = [
    "坐标：项目本地 X/Z，原点历下亭 (0,0)；",
    "+X 东，+Z 南，1 单位 = 1 m。",
    "",
    "建议主园墙范围：",
    "  X ≈ -430 … -303，Z ≈ 145 … 245",
    "  东西约 127 m，南北约 100 m。",
    "",
    "路线相对关系（视频 walkthrough 核对）：",
    "  东门 → 假山障景 → 读书堂遗址广场",
    "  → 北：宏雅阁遗址 → 国学讲堂",
    "  → 西北：玉佩桥 → 金丝榭 → 南头明漪舫",
    "  → 南侧假山：苍碧亭；东北角：浩然亭",
    "  → 西墙月亮门：博艺堂 / 湖天一角楼（已毁）",
    "  → 西侧附属：奎虚书藏",
    "",
    "现状建模只保留现存构件；",
    "已毁楼阁只做遗址/台基提示，不按照片复原。",
]
for line in notes:
    d.text((px, py), line, font=font(16), fill=(50, 50, 50))
    py += 26

# 图例
py += 10
d.text((px, py), "图例", font=font(20, True), fill=(30, 30, 30))
py += 36
legend = [
    ((170, 215, 255, 150), (70, 140, 220, 255), "现存可建模建筑"),
    ((180, 180, 180, 70), (120, 120, 120, 255), "已毁 / 遗址（虚线）"),
    ((255, 232, 90, 150), (255, 214, 0, 255), "出入口 / 东侧廊"),
    ((220, 90, 90, 120), (180, 50, 50, 255), "奎虚书藏（西侧附属）"),
]
for fill, outline, text in legend:
    d.rectangle([px, py, px + 34, py + 22], fill=fill, outline=outline, width=2)
    d.text((px + 46, py + 2), text, font=font(15), fill=(50, 50, 50))
    py += 30
d.line([(px, py + 8), (px + 34, py + 8)], fill=(0, 178, 235, 255), width=5)
d.text((px + 46, py), "玉带河 / 荷塘（OSM）", font=font(15), fill=(50, 50, 50))
py += 32
d.line([(px, py + 8), (px + 34, py + 8)], fill=(255, 214, 0, 230), width=3)
d.text((px + 46, py), "OSM 园区边界", font=font(15), fill=(50, 50, 50))

# 上下文小图：历下亭原点 → 遐园
py += 40
d.text((px, py), "大区位（项目坐标示意）", font=font(20, True), fill=(30, 30, 30))
ax0, az0, aw, ah = px, py + 20, 420, 210
d.rectangle([ax0, az0, ax0 + aw, az0 + ah], outline=(180, 176, 164, 255), width=2)
# 小图坐标范围：x -450..50, z -60..250
def CP(x, z):
    return (ax0 + (x + 450) / 500 * aw, az0 + (z + 60) / 310 * ah)
ox, oz = CP(0, 0)
hx, hz = CP(-368, 198)
d.ellipse([ox - 6, oz - 6, ox + 6, oz + 6], fill=(60, 60, 60))
d.text((ox - 10, oz - 26), "历下亭 (0,0)", font=font(15), fill=(30, 30, 30), anchor="rm")
d.ellipse([hx - 8, hz - 8, hx + 8, hz + 8], fill=(220, 60, 60))
d.line([(ox, oz), (hx, hz)], fill=(220, 60, 60, 180), width=2)
d.text((hx, hz - 16), "遐园 (-368,198)", font=font(16, True), fill=(160, 40, 40), anchor="mm")
d.text((ax0 + 12, az0 + ah - 24), "西 368 m · 南 198 m；北临大明湖", font=font(15), fill=(60, 60, 60))

# 标题条
d.rectangle([0, 0, W, 58], fill=(35, 35, 35, 220))
d.text((20, 12), "遐园相对布局坐标示意（OSM 边界 + 视频路线核对；待现场复核）",
       font=font(24, True), fill=(255, 255, 255))

img.save(OUT)
print(OUT, img.size)
