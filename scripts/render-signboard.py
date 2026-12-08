#!/usr/bin/env python3
"""Render high-resolution Chinese signboard PNG textures from JSON specs on stdin."""

import base64
import io
import json
import os
import sys
from PIL import Image, ImageDraw, ImageFont


FONT_CANDIDATES = [
    ("/System/Library/Fonts/Supplemental/Songti.ttc", 1),
    ("/System/Library/Fonts/Supplemental/Songti.ttc", 4),
    ("/System/Library/Fonts/STHeiti Medium.ttc", 1),
]


def load_font(size: int):
    for path, index in FONT_CANDIDATES:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size, index=index)
            except Exception:
                continue
    return ImageFont.load_default()


def parse_hex_color(value: str, fallback=(34, 19, 14)):
    s = (value or "").strip().lstrip("#")
    if len(s) == 3:
        s = "".join(c * 2 for c in s)
    if len(s) != 6:
        return fallback
    try:
        return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))
    except ValueError:
        return fallback


def luminance(rgb):
    r, g, b = rgb
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255.0


def lerp_rgb(a, b, t: float):
    return (
        int(round(a[0] + (b[0] - a[0]) * t)),
        int(round(a[1] + (b[1] - a[1]) * t)),
        int(round(a[2] + (b[2] - a[2]) * t)),
    )


def render_one(spec: dict) -> str:
    title = str(spec.get("title", "") or "")
    subtitle = str(spec.get("subtitle", "") or "")
    width = float(spec.get("width", 4.0) or 4.0)
    height = float(spec.get("height", 1.5) or 1.5)
    bg_hex = str(spec.get("bgColor", "#22130e") or "#22130e")
    border_hex = str(spec.get("borderColor", "#e2b857") or "#e2b857")
    text_hex = str(spec.get("textColor", "#ffea9f") or "#ffea9f")
    vertical = bool(spec.get("vertical", False))
    seal = str(spec.get("seal", "明湖") if spec.get("seal") is not None else "明湖")
    craft = str(spec.get("craft", "lacquer") or "lacquer")
    flip_y = bool(spec.get("flipY", True))

    is_cloisonne = craft == "cloisonne"
    is_stele = craft == "stele"
    is_frieze = craft == "frieze"
    is_hero = width >= 6.4 or height >= 4.4 or is_cloisonne
    out_scale = 0.22 if is_stele else (0.28 if is_frieze else (0.50 if is_hero else (0.32 if width <= 2.6 else 0.375)))

    vw = 256 if vertical else (512 if is_stele else 1024)
    vh = 1024 if vertical else (384 if not is_stele else 384)

    bg_rgb = parse_hex_color(bg_hex, (34, 19, 14))
    border_rgb = parse_hex_color(border_hex, (226, 184, 87))
    text_rgb = parse_hex_color(text_hex, (255, 234, 159))
    is_light_stone = (not is_cloisonne and not is_stele and not is_frieze) and luminance(bg_rgb) > 0.42

    # Draw at virtual canvas resolution and downsample cleanly with LANCZOS.
    img = Image.new("RGBA", (vw, vh), (*bg_rgb, 255))
    draw = ImageDraw.Draw(img, "RGBA")

    if is_stele:
        # 古碑青墨石拓片质感：温润墨石底 + 细石纹 + 双细阴刻框 + 竖列/横排雅致碑文
        c0 = (54, 60, 66)
        c1 = (38, 43, 49)
        for y in range(vh):
            col = lerp_rgb(c0, c1, y / max(1, vh - 1))
            draw.line([(0, y), (vw - 1, y)], fill=(*col, 255))
        for y in range(12, vh - 12, 9):
            alpha = 16 if (y % 27 == 0) else 8
            draw.line([(16, y), (vw - 16, y)], fill=(195, 200, 198, alpha))
        draw.rectangle([10, 10, vw - 10, vh - 10], outline=(142, 148, 146, 220), width=6)
        draw.rectangle([22, 22, vw - 22, vh - 22], outline=(176, 182, 178, 185), width=2)
        title_font = load_font(44)
        draw.text((vw / 2, 68), title, font=title_font, fill=(224, 226, 218, 245), anchor="mm")
        draw.line([(56, 102), (vw - 56, 102)], fill=(176, 182, 178, 160), width=2)
        body = subtitle or "济南第一庭院遐园宣统元年构筑泉石清华书香绵延"
        body_chars = list(body)
        cols = 9
        rows = 5
        body_font = load_font(28)
        pad_x, pad_y = 54, 134
        step_x = (vw - pad_x * 2) / max(1, cols - 1)
        step_y = (vh - pad_y - 44) / max(1, rows - 1)
        for idx, ch in enumerate(body_chars[: cols * rows]):
            ci = idx // rows
            ri = idx % rows
            cx_pos = vw - pad_x - ci * step_x
            cy_pos = pad_y + ri * step_y
            draw.text((cx_pos, cy_pos), ch, font=body_font, fill=(208, 212, 204, 220), anchor="mm")
        out_w = max(64, int(round(vw * out_scale)))
        out_h = max(64, int(round(vh * out_scale)))
        img = img.resize((out_w, out_h), Image.Resampling.LANCZOS).convert("RGB").quantize(colors=48)
        if flip_y:
            img = img.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        buf = io.BytesIO()
        img.save(buf, format="PNG", optimize=True)
        return base64.b64encode(buf.getvalue()).decode("ascii")

    if is_frieze:
        # 苏式蓝绿金彩画额枋（浩然亭专用：青绿箍头 + 群青底 + 金线回纹包袱心）
        for x in range(vw):
            t = abs((x / max(1, vw - 1)) - 0.5) * 2.0
            col = lerp_rgb((24, 72, 128), (22, 104, 86), min(1.0, t * 1.15))
            draw.line([(x, 0), (x, vh - 1)], fill=(*col, 255))
        draw.rectangle([10, 14, vw - 10, vh - 14], outline=(218, 182, 92, 240), width=10)
        draw.rectangle([28, 34, vw - 28, vh - 34], outline=(238, 218, 152, 200), width=4)
        # 两侧绿底云纹方框
        for bx0, bx1 in [(44, 210), (vw - 210, vw - 44)]:
            draw.rectangle([bx0, 56, bx1, vh - 56], fill=(24, 114, 88, 255), outline=(228, 198, 118, 230), width=5)
            draw.ellipse([bx0 + 28, 92, bx1 - 28, vh - 92], outline=(242, 234, 210, 210), width=4)
        # 中央苏式包袱心（淡青底 + 山水/祥云线）
        draw.rounded_rectangle([240, 48, vw - 240, vh - 48], radius=48, fill=(224, 232, 226, 245), outline=(216, 178, 86, 255), width=7)
        draw.arc([310, 120, 560, 340], 190, 350, fill=(44, 98, 84, 220), width=8)
        draw.arc([470, 100, 720, 340], 190, 350, fill=(32, 78, 118, 220), width=8)
        if title:
            f = load_font(96)
            draw.text((vw / 2, vh / 2), title, font=f, fill=(34, 54, 74, 240), anchor="mm")
        out_w = max(64, int(round(vw * out_scale)))
        out_h = max(64, int(round(vh * out_scale)))
        img = img.resize((out_w, out_h), Image.Resampling.LANCZOS).convert("RGB").quantize(colors=48)
        if flip_y:
            img = img.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        buf = io.BytesIO()
        img.save(buf, format="PNG", optimize=True)
        return base64.b64encode(buf.getvalue()).decode("ascii")

    if is_cloisonne:
        c0, c1 = (22, 58, 112), (9, 25, 54)
    elif is_light_stone:
        c0 = bg_rgb
        c1 = tuple(max(0, int(c * 0.84)) for c in bg_rgb)
    else:
        c0 = bg_rgb
        c1 = (18, 11, 9)

    for x in range(vw):
        col = lerp_rgb(c0, c1, x / max(1, vw - 1))
        draw.line([(x, 0), (x, vh - 1)], fill=(*col, 255))

    if not is_cloisonne:
        for y in range(0, vh, 6):
            draw.rectangle([0, y, vw, y + 1], fill=(255, 224, 150, 9))

    # Double border
    outer_w = 18 if is_cloisonne else 14
    draw.rectangle([12, 12, vw - 12, vh - 12], outline=(*border_rgb, 255), width=outer_w)
    inner_border = (255, 222, 122, 230) if is_cloisonne else (255, 234, 159, 184)
    draw.rectangle([32, 32, vw - 32, vh - 32], outline=inner_border, width=5 if is_cloisonne else 4)

    # Four corner frets
    for cx, cy, sx, sy in [
        (36, 36, 1, 1),
        (vw - 36, 36, -1, 1),
        (36, vh - 36, 1, -1),
        (vw - 36, vh - 36, -1, -1),
    ]:
        pts = [
            (cx, cy),
            (cx + sx * 32, cy),
            (cx + sx * 32, cy + sy * 18),
            (cx + sx * 14, cy + sy * 18),
            (cx + sx * 14, cy + sy * 32),
            (cx, cy + sy * 32),
        ]
        draw.line(pts, fill=(*border_rgb, 255), width=5)

    shadow_col = (255, 255, 255, 140) if is_light_stone else (0, 0, 0, 215)
    shadow_dx, shadow_dy = (2, 2) if is_light_stone else (3, 4)

    if vertical:
        chars = list(title)
        pad_y = 92
        step = (vh - pad_y * 2) / max(1, len(chars))
        font_size = min(104, int(step * 0.82))
        font = load_font(max(24, font_size))
        for idx, ch in enumerate(chars):
            cy = pad_y + step * (idx + 0.5)
            draw.text((vw / 2 + shadow_dx, cy + shadow_dy), ch, font=font, fill=shadow_col, anchor="mm")
            draw.text((vw / 2, cy), ch, font=font, fill=(*text_rgb, 255), anchor="mm")
    else:
        char_len = max(1, len(title))
        if subtitle:
            base_main = min(156, 840 // char_len)
        elif char_len <= 3:
            base_main = 198
        elif char_len == 4:
            base_main = 174
        else:
            base_main = 820 // char_len

        font = load_font(max(28, base_main))
        max_title_w = vw - 128
        bbox = draw.textbbox((0, 0), title, font=font)
        measured_w = bbox[2] - bbox[0]
        if measured_w > max_title_w and measured_w > 0:
            base_main = max(28, int(base_main * (max_title_w / measured_w)))
            font = load_font(base_main)

        title_y = vh * (0.43 if subtitle else 0.52)
        draw.text((vw / 2 + shadow_dx, title_y + shadow_dy), title, font=font, fill=shadow_col, anchor="mm")
        draw.text((vw / 2, title_y), title, font=font, fill=(*text_rgb, 255), anchor="mm")

        if subtitle:
            sub_size = 52
            sub_font = load_font(sub_size)
            max_sub_w = (vw - 220) if seal else (vw - 128)
            sb = draw.textbbox((0, 0), subtitle, font=sub_font)
            sw = sb[2] - sb[0]
            if sw > max_sub_w and sw > 0:
                sub_size = max(22, int(sub_size * (max_sub_w / sw)))
                sub_font = load_font(sub_size)
            sub_y = vh * 0.78
            draw.text((vw / 2 + 2, sub_y + 3), subtitle, font=sub_font, fill=(0, 0, 0, 190), anchor="mm")
            draw.text((vw / 2, sub_y), subtitle, font=sub_font, fill=(255, 240, 194, 235), anchor="mm")

        if seal:
            sx, sy, sw, sh = vw - 108, vh - 104, 52, 52
            draw.rectangle([sx, sy, sx + sw, sy + sh], fill=(185, 43, 39, 255))
            draw.rectangle([sx + 4, sy + 4, sx + sw - 4, sy + sh - 4], outline=(255, 223, 217, 255), width=2)
            seal_font = load_font(20)
            draw.text((sx + sw / 2, sy + sh / 2), seal[:2], font=seal_font, fill=(255, 243, 238, 255), anchor="mm")

    out_w = max(64, int(round(vw * out_scale)))
    out_h = max(64, int(round(vh * out_scale)))
    img = img.resize((out_w, out_h), Image.Resampling.LANCZOS).convert("RGB")
    if not is_hero:
        img = img.quantize(colors=128)
    if flip_y:
        img = img.transpose(Image.Transpose.FLIP_TOP_BOTTOM)

    buf = io.BytesIO()
    img.save(buf, format="PNG", optimize=True)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def main():
    specs = json.load(sys.stdin)
    results = [render_one(spec) for spec in specs]
    json.dump(results, sys.stdout)


if __name__ == "__main__":
    main()
