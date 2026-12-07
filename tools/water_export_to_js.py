#!/usr/bin/env python3
"""把 water-locator.html 导出的水域 JSON 转成引擎可用的坐标，并做几何体检。

用法：
    python3 tools/water_export_to_js.py <导出文件.json> [--out <输出.ts片段>] [--overlay <叠图.png>]

导出格式（locator 的 state.data）：
    { "waterPolys": [{ "name": "…", "pts": [[x,z],…] }],
      "canals":    [{ "name": "…", "hw": 2.4, "pts": [[x,z],…] }],
      "islands":   [{ "name": "…", "pts": [[x,z],…] }] }

引擎格式（map_data.js）：
    WATER_POLYS / ISLAND_POLYS 都是**点数组**（[[x,z],…]），没有 name；
    水道不是多边形，而是 {pts, hw}，由 map_data.js 的 EXTRA_CANAL_POLYS 按 hw 栅格成带。
所以本脚本做三件事：去掉 name、把水道 pts+hw 展成闭合多边形、把洲岛一并转出。
"""
import json, math, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAT = os.path.join(ROOT, 'packages/web-client/public/assets/survey/satellite.jpg')
SB = os.path.join(ROOT, 'packages/web-client/public/assets/survey/satellite.json')
ORIG = (117.02029, 36.67419)
M_LAT = math.radians(1) * 6378137
M_LNG = M_LAT * math.cos(math.radians(ORIG[1]))


def area(pts):
    a = 0.0
    for i in range(len(pts)):
        x1, z1 = pts[i]
        x2, z2 = pts[(i + 1) % len(pts)]
        a += x1 * z2 - x2 * z1
    return a / 2.0


def segments_cross(p1, p2, p3, p4):
    def orient(a, b, c):
        v = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        return 0 if abs(v) < 1e-9 else (1 if v > 0 else -1)
    if p1 == p3 or p1 == p4 or p2 == p3 or p2 == p4:
        return False
    return (orient(p1, p2, p3) != orient(p1, p2, p4)) and (orient(p3, p4, p1) != orient(p3, p4, p2))


def self_intersections(pts, limit=6):
    n = len(pts)
    hits = []
    step = max(1, n // 400)  # 大环降采样后再查，避免 O(n^2) 爆表
    idx = list(range(0, n, step))
    for a in range(len(idx)):
        i = idx[a]
        for b in range(a + 2, len(idx)):
            j = idx[b]
            k = idx[(b + 1) % len(idx)]
            if segments_cross(pts[i], pts[(i + 1) % n], pts[j], pts[k]):
                hits.append((pts[i], pts[j]))
                if len(hits) >= limit:
                    return hits
    return hits


def canal_polygon(pts, hw):
    """沿中心线两侧各外扩 hw，生成闭合带（简单法向偏移，拐点处靠点密度吸收误差）。"""
    left, right = [], []
    n = len(pts)
    for i in range(n):
        if i == 0:
            dx, dz = pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]
        elif i == n - 1:
            dx, dz = pts[-1][0] - pts[-2][0], pts[-1][1] - pts[-2][1]
        else:
            dx, dz = pts[i + 1][0] - pts[i - 1][0], pts[i + 1][1] - pts[i - 1][1]
        L = math.hypot(dx, dz) or 1.0
        nx, nz = -dz / L, dx / L
        left.append([round(pts[i][0] + nx * hw, 2), round(pts[i][1] + nz * hw, 2)])
        right.append([round(pts[i][0] - nx * hw, 2), round(pts[i][1] - nz * hw, 2)])
    return left + right[::-1]


def overlay(items, path):
    from PIL import Image, ImageDraw
    bounds = json.load(open(SB, encoding='utf-8'))
    img = Image.open(SAT).convert('RGB')
    W, H = img.size
    d = ImageDraw.Draw(img)

    def to_px(x, z):
        lon = ORIG[0] + x / M_LNG
        lat = ORIG[1] - z / M_LAT
        return ((lon - bounds['west']) / (bounds['east'] - bounds['west']) * W,
                (bounds['north'] - lat) / (bounds['north'] - bounds['south']) * H)

    for kind, pts in items:
        color = (0, 230, 255) if kind == '水' else (255, 220, 0)
        d.line([to_px(x, z) for x, z in pts] + [to_px(*pts[0])], fill=color, width=3)
    img.thumbnail((2400, 2400))
    img.save(path, quality=88)
    print('叠图已出：%s' % path)


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 1
    src = sys.argv[1]
    out = None
    ov = None
    if '--out' in sys.argv:
        out = sys.argv[sys.argv.index('--out') + 1]
    if '--overlay' in sys.argv:
        ov = sys.argv[sys.argv.index('--overlay') + 1]
    data = json.load(open(src, encoding='utf-8'))
    polys, rings, problems, drawn = [], [], [], []

    def check(kind, name, pts):
        pts = [[round(float(p[0]), 2), round(float(p[1]), 2)] for p in pts]
        bad = []
        if len(pts) < 3:
            bad.append('点太少(%d)' % len(pts))
        if pts and pts[0] == pts[-1]:
            pts = pts[:-1]          # 引擎按未闭合环处理
        if len(pts) >= 3 and abs(area(pts)) < 1:
            bad.append('面积≈0，可能自交或退化')
        cross = self_intersections(pts) if len(pts) >= 4 else []
        if cross:
            bad.append('自交 %d 处' % len(cross))
        if bad:
            problems.append('%s「%s」：%s' % (kind, name, '、'.join(bad)))
        drawn.append(('水' if kind != '岛' else '岛', pts))
        return pts

    for w in data.get('waterPolys', []):
        rings.append(check('水面', w.get('name', '?'), w['pts']))
    for c in data.get('canals', []):
        poly = canal_polygon(c['pts'], float(c.get('hw', 2.0)))
        rings.append(check('水道', c.get('name', '?'), poly))
    for n, isl in enumerate(data.get('islands', [])):
        pts = isl['pts'] if isinstance(isl, dict) else isl
        name = isl.get('name', '岛%d' % (n + 1)) if isinstance(isl, dict) else '岛%d' % (n + 1)
        rings.append(check('洲岛', name, pts))

    js = ['// 由 tools/water_export_to_js.py 生成 —— 坐标已转为引擎点数组（去 name、水道展开为多边形）',
          'export const WATER_POLYS_LOCATED = %s;' % json.dumps(rings, ensure_ascii=False, indent=1).replace('\n', '\n'),
          '']
    if out:
        os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
        open(out, 'w', encoding='utf-8').write('\n'.join(js))
        print('JS 已写：%s' % out)
    else:
        print('\n'.join(js)[:2000])

    print('\n水面 %d / 水道 %d / 洲岛 %d' % (len(data.get('waterPolys', [])), len(data.get('canals', [])), len(data.get('islands', []))))
    print('体检：%s' % ('全部通过' if not problems else '\n  - ' + '\n  - '.join(problems)))
    if ov:
        overlay(drawn, ov)
    return 0


if __name__ == '__main__':
    sys.exit(main())
