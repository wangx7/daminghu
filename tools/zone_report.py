#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""大明湖分区核查工具：按片区裁剪卫星底图、标注地标、列出该区构件，输出核对图。

用法：
  python3 tools/zone_report.py            # 出全区分区总图 + 每个片区一张核对图
  python3 tools/zone_report.py A          # 只出 A 区

依赖：Pillow。中文字体用系统 STHeiti（macOS），Linux 可换 Noto Sans CJK。
输出：docs/验收截图/位置核验/zones/(总图 + <区号>_<名称>.jpg)
"""
import json, math, os, re, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAT = os.path.join(ROOT, 'packages/web-client/public/assets/survey/satellite.jpg')
SB = os.path.join(ROOT, 'packages/web-client/public/assets/survey/satellite.json')
LM = os.path.join(ROOT, 'packages/web-client/public/assets/survey/landmarks.json')
OSMJS = os.path.join(ROOT, 'packages/engine-core/src/legacy/osm_data.js')
OUT = os.path.join(ROOT, 'docs/验收截图/位置核验/zones')

# 投影：原点=历下亭 WGS84，+X 东，+Z 南，1 单位=1m（与 packages/shared/src/geo.ts 一致）
ORIG = (117.02029, 36.67419)
M_LAT = math.radians(1) * 6378137
M_LNG = M_LAT * math.cos(math.radians(ORIG[1]))

# 底图覆盖：x -928..970，z -480..472（由 satellite.json 四至换算）；区界一律钳进这个范围
ZONES = [
    ('A', '西南角 · 西南门/遐园/奎虚', -928, -290, 60, 340),
    ('B', '西岸 · 海底世界/湖西桥', -928, -560, -330, 60),
    ('C', '北岸西段 · 铁公祠/北门', -560, 60, -460, -200),
    ('D', '东北角 · 汇波楼/东门', 60, 780, -460, -190),
    ('E', '东岸 · 超然楼/水云居', 380, 950, -190, 70),
    ('F', '东南角 · 鹊华烟雨/东南门', 380, 950, 60, 260),
    ('G', '南岸 · 南门/司家码头/明湖居', -320, 400, 120, 340),
    ('H', '南岸西段 · 百花洲/曲水亭', -460, -320, 200, 400),
    ('I', '湖面与湖中半岛 · 历下亭/秋柳', -320, 380, -200, 120),
    ('J', '西南岸中段 · 玉带河口/九曲曲桥', -560, -320, -200, 60),   # 补缝区：A/B/I 三框之间的空洞，此前唯一漏网的曲桥在此
]


def font(size):
    for p, i in (('/System/Library/Fonts/STHeiti Medium.ttc', 0),
                 ('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc', 0),
                 ('/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc', 0)):
        if os.path.exists(p):
            return ImageFont.truetype(p, size, index=i)
    return ImageFont.load_default()


def load_procedural():
    """从 osm_data.js 取程序化构件：桥梁（BRIDGES 的 OSM 来源，corridor 廊桥不算）与洲岛。"""
    src = open(OSMJS, encoding='utf-8').read()
    m = re.search(r'export const OSM_DATA = (\{.*\});', src, re.S)
    data = json.loads(m.group(1))
    items = []
    for b in data.get('bridges', []):
        if b.get('style') == 'corridor':
            continue
        items.append({'kind': '桥', 'name': b['name'],
                      'x': (b['x1'] + b['x2']) / 2.0, 'z': (b['z1'] + b['z2']) / 2.0,
                      'extra': b.get('style', '')})
    # map_data.js 里手工追加、不在 OSM 数据集内的桥（见 map_data.js 的 BRIDGES 末尾）
    src2 = open(os.path.join(ROOT, 'packages/engine-core/src/legacy/map_data.js'), encoding='utf-8').read()
    for m2 in re.finditer(r"name:\s*'([^']+)',\s*style:\s*'[^']+',\s*x1:\s*(-?[\d.]+),\s*z1:\s*(-?[\d.]+),\s*x2:\s*(-?[\d.]+),\s*z2:\s*(-?[\d.]+)", src2):
        nm, x1, z1, x2, z2 = m2.group(1), *map(float, m2.groups()[1:])
        if any(i['name'] == nm for i in items):
            continue
        items.append({'kind': '桥', 'name': nm, 'x': (x1 + x2) / 2.0, 'z': (z1 + z2) / 2.0, 'extra': 'manual'})
    for i, poly in enumerate(data.get('islandPolys', [])):
        if not poly:
            continue
        xs = [p[0] for p in poly]
        zs = [p[1] for p in poly]
        items.append({'kind': '岛', 'name': '洲岛%d' % (i + 1),
                      'x': (min(xs) + max(xs)) / 2.0, 'z': (min(zs) + max(zs)) / 2.0,
                      'extra': '%.0f×%.0f' % (max(xs) - min(xs), max(zs) - min(zs))})
    return items


def main():
    global re
    only = sys.argv[1].upper() if len(sys.argv) > 1 else None
    bounds = json.load(open(SB, encoding='utf-8'))
    img = Image.open(SAT).convert('RGB')
    W, H = img.size

    def to_px(x, z):
        lon = ORIG[0] + x / M_LNG
        lat = ORIG[1] - z / M_LAT
        return ((lon - bounds['west']) / (bounds['east'] - bounds['west']) * W,
                (bounds['north'] - lat) / (bounds['north'] - bounds['south']) * H)

    lms = json.load(open(LM, encoding='utf-8'))['landmarks']
    proc = load_procedural()

    def zone_of(x, z):
        for zid, _n, x0, x1, z0, z1 in ZONES:
            if x0 <= x < x1 and z0 <= z < z1:
                return zid
        return None

    os.makedirs(OUT, exist_ok=True)

    # 总图
    big = img.copy()
    d = ImageDraw.Draw(big, 'RGBA')
    f0, f1 = font(50), font(26)
    for i, (zid, name, x0, x1, z0, z1) in enumerate(ZONES):
        a, c = to_px(x0, z0), to_px(x1, z1)
        d.rectangle([a[0], a[1], c[0], c[1]], outline=(255, 235, 60, 255), width=5,
                    fill=(255, 255, 0, 22) if i % 2 else (0, 255, 255, 22))
        d.text((a[0] + 12, a[1] + 8), zid, font=f0, fill=(255, 90, 0, 255), stroke_width=5, stroke_fill=(0, 0, 0, 255))
        d.text((a[0] + 86, a[1] + 18), name, font=f1, fill=(255, 255, 255, 255), stroke_width=4, stroke_fill=(0, 0, 0, 255))
    big.resize((1800, int(1800 * H / W))).save(os.path.join(OUT, '大明湖_分区图.jpg'), quality=88)

    # 分区明细图
    fz, fs = font(40), font(24)
    for zid, name, x0, x1, z0, z1 in ZONES:
        if only and zid != only:
            continue
        a, c = to_px(x0, z0), to_px(x1, z1)
        pad = 60
        box = (max(0, int(a[0]) - pad), max(0, int(a[1]) - pad), min(W, int(c[0]) + pad), min(H, int(c[1]) + pad))
        crop = img.crop(box).copy()
        d2 = ImageDraw.Draw(crop, 'RGBA')
        items, proc_items = [], []
        for e in lms:
            if zone_of(e['x'], e['z']) != zid:
                continue
            p = to_px(e['x'], e['z'])
            px, py = p[0] - box[0], p[1] - box[1]
            d2.ellipse([px - 7, py - 7, px + 7, py + 7], fill=(255, 40, 40), outline=(255, 255, 255), width=2)
            d2.text((px + 9, py - 26), e['name'].split('（')[0], font=fs, fill=(255, 255, 0), stroke_width=3, stroke_fill=(0, 0, 0))
            items.append('%s (x%.0f, z%.0f)' % (e['name'].split('（')[0], e['x'], e['z']))
        for e in proc:
            if zone_of(e['x'], e['z']) != zid:
                continue
            p = to_px(e['x'], e['z'])
            px, py = p[0] - box[0], p[1] - box[1]
            d2.rectangle([px - 6, py - 6, px + 6, py + 6], fill=(40, 180, 255), outline=(255, 255, 255), width=2)
            d2.text((px + 9, py + 4), '%s%s' % (e['name'] if e['kind'] == '桥' else '', ''), font=fs,
                    fill=(120, 220, 255), stroke_width=3, stroke_fill=(0, 0, 0))
            proc_items.append('%s·%s (x%.0f, z%.0f)' % (e['kind'], e['name'], e['x'], e['z']))
        scale = min(1.0, 1400 / crop.width)
        crop = crop.resize((int(crop.width * scale), int(crop.height * scale)))
        d3 = ImageDraw.Draw(crop)
        d3.rectangle([0, 0, crop.width, 44], fill=(0, 0, 0))
        d3.text((12, 6), '%s %s   x %d..%d  z %d..%d   GLB %d + 程序化 %d' % (zid, name, x0, x1, z0, z1, len(items), len(proc_items)),
                font=fz, fill=(255, 255, 255))
        safe = name.replace('/', '-').replace('·', '').strip()
        fn = '%s_%s.jpg' % (zid, safe)
        crop.save(os.path.join(OUT, fn), quality=88)
        print('%-2s %-28s GLB %d + 程序化 %d' % (zid, name, len(items), len(proc_items)))
        if items:
            print('    GLB：%s' % '、'.join(items))
        if proc_items:
            print('    程序化：%s' % '、'.join(proc_items))


if __name__ == '__main__':
    main()
