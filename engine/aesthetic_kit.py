#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
ppt_aesthetic_kit.py
====================
Modular, zero-AI-slop, programmatic Graphic & Editorial Aesthetic Design Elements
toolkit for commercial PPTX production on Windows.

Pairs seamlessly with `ppt_font_kit.py` + `ppt_layout_blocks.py` + `ppt_icon_kit.py`.
Every element follows strict anti-AI rules:
- 0 rounded-rectangle bento cards, 0 cheap glowing neon blobs, 0 embedded MP4s.
- All vector frames/lines/badges stay 100% natively editable in PowerPoint & WPS;
  raster components (seals, delicate dot grids, organic ink mist, arched/quatrefoil
  photo masks, crisp paper grain backdrops) use 2x–3x supersampled transparent PNGs.
"""

from __future__ import annotations

import argparse
import io
import json
import math
import sys
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt

SCRIPT_DIR = Path(__file__).resolve().parent
MAIN_REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from engine.craft_kit import (  # noqa: E402
    add_hairline,
    add_rect,
    add_run,
    cover_crop,
    make_quatrefoil_mask,
    rgb,
)
from engine.font_kit import resolve_font  # noqa: E402


def _hex_to_rgb(hex_str: str) -> tuple[int, int, int]:
    h = hex_str.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _find_font_file(font_name: str) -> str:
    """Resolve font name to a real .ttf/.otf/.ttc file for Pillow supersampled raster elements."""
    import os

    fam = resolve_font(font_name, default=font_name)
    candidates = [
        Path(os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\Fonts")),
        Path(r"C:\Windows\Fonts"),
    ]
    needles = [fam.lower(), font_name.lower(), fam.replace(" ", "").lower()]
    for d in candidates:
        if not d.exists():
            continue
        for fp in d.iterdir():
            if fp.suffix.lower() in (".ttf", ".otf", ".ttc"):
                st = fp.stem.lower()
                if any(n in st or st in n for n in needles):
                    return str(fp)
    # Reliable installed CJK fallbacks
    for fallback in (
        Path(os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\Fonts\思源宋体 CN Heavy.OTF")),
        Path(os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\Fonts\LXGWWenKaiGB-Regular.ttf")),
        Path(os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\Windows\Fonts\MaShanZheng-Regular.ttf")),
        Path(r"C:\Windows\Fonts\msyh.ttc"),
    ):
        if fallback.exists():
            return str(fallback)
    return r"C:\Windows\Fonts\msyh.ttc"


def _add_pil_png(slide, im: Image.Image, left_in: float, top_in: float, w_in: float, h_in: float, name: str):
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    buf.seek(0)
    pic = slide.shapes.add_picture(buf, Inches(left_in), Inches(top_in), width=Inches(w_in), height=Inches(h_in))
    pic.name = name
    return pic


# ---------------------------------------------------------------------------
# 1. Oriental / Cultural Elements (印章 / 宣纸肌理 / 新中式折角 / 竖排金句 / 墨韵融边)
# ---------------------------------------------------------------------------

def add_seal_stamp(
    slide,
    text: str,
    left_in: float,
    top_in: float,
    size_in: float = 0.48,
    color_hex: str = "A61F24",
    style: str = "yin",
    font_name: str = "Noto Serif SC",
    name: str | None = None,
):
    """
    Insert a 3x supersampled traditional Chinese seal stamp (朱文/阳文 `yang` or 白文/阴文 `yin`).
    Supports 1, 2 (vertical), or 4 (2x2 traditional square) characters cleanly.
    """
    ss = 3
    px = int(round(size_in * 192 * ss))
    col = _hex_to_rgb(color_hex)
    img = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad = int(px * 0.04)
    rad = int(px * 0.08)
    stroke_w = max(4, int(px * 0.075))
    chars = list(text.strip())[:4] or ["印"]

    if style == "yin":
        draw.rounded_rectangle((pad, pad, px - pad, px - pad), radius=rad, fill=(*col, 245))
        text_rgba = (252, 249, 244, 245)
    else:
        draw.rounded_rectangle((pad, pad, px - pad, px - pad), radius=rad, outline=(*col, 245), width=stroke_w)
        text_rgba = (*col, 245)

    fpath = _find_font_file(font_name)
    if len(chars) == 1:
        f = ImageFont.truetype(fpath, int(px * 0.58))
        draw.text((px / 2, px / 2), chars[0], fill=text_rgba, font=f, anchor="mm")
    elif len(chars) == 2:
        f = ImageFont.truetype(fpath, int(px * 0.36))
        draw.text((px / 2, px * 0.31), chars[0], fill=text_rgba, font=f, anchor="mm")
        draw.text((px / 2, px * 0.69), chars[1], fill=text_rgba, font=f, anchor="mm")
    else:
        while len(chars) < 4:
            chars.append("印")
        f = ImageFont.truetype(fpath, int(px * 0.33))
        coords = [(px * 0.69, px * 0.31), (px * 0.69, px * 0.69), (px * 0.31, px * 0.31), (px * 0.31, px * 0.69)]
        for ch, (cx, cy) in zip(chars, coords):
            draw.text((cx, cy), ch, fill=text_rgba, font=f, anchor="mm")

    # Subtle authentic cinnabar ink texture inside opaque pixels only
    arr = np.array(img, dtype=np.float32)
    rng = np.random.default_rng(sum(ord(c) for c in text) + 97)
    noise = rng.uniform(0.82, 1.0, size=(px, px))
    mask = arr[:, :, 3] > 20
    arr[mask, 3] = np.clip(arr[mask, 3] * noise[mask], 0, 255)
    out = Image.fromarray(arr.astype(np.uint8), mode="RGBA").resize((px // ss, px // ss), Image.Resampling.LANCZOS)
    return _add_pil_png(slide, out, left_in, top_in, size_in, size_in, name or f"东方印章_{text}")


def make_paper_texture_bg(
    out_path: str | Path,
    base_hex: str = "FAF7F2",
    mode: str = "xuan",
    accent_hex: str = "C99A49",
    width: int = 1920,
    height: int = 1080,
) -> Path:
    """Generate a high-craft 16:9 static backdrop (xuan / silk / obsidian / crimson) with zero harsh bands."""
    W, H = width, height
    br, bg, bb = _hex_to_rgb(base_hex)
    ar, ag, ab = _hex_to_rgb(accent_hex)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    cx, cy = W * 0.74, H * 0.46
    dist = np.sqrt(((xx - cx) / 1020.0) ** 2 + ((yy - cy) / 760.0) ** 2)
    rng = np.random.default_rng(42026)

    if mode in ("obsidian", "crimson"):
        vig = np.clip(1.0 - 0.16 * np.clip(dist, 0.0, 1.45), 0.78, 1.04)
        grain = rng.normal(0.0, 1.15, size=(H, W, 1)).astype(np.float32)
        base = np.array([br, bg, bb], dtype=np.float32)[None, None, :]
        arr = np.clip(base * vig[:, :, None] + grain, 0, 255).astype(np.uint8)
        im = Image.fromarray(arr, mode="RGB").convert("RGBA")
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        dr = ImageDraw.Draw(ov)
        ocx, ocy = int(W * 0.80), int(H * 0.50)
        for idx, r in enumerate((340, 450, 560, 680)):
            alpha = 18 if idx % 2 == 0 else 10
            dr.arc((ocx - r, ocy - r, ocx + r, ocy + r), start=-75, end=95, fill=(ar, ag, ab, alpha), width=2 if idx % 2 == 0 else 1)
        im = Image.alpha_composite(im, ov).convert("RGB")
    else:
        # Light organic rice-paper or silk texture (safe luminance)
        grain = rng.normal(0.0, 1.6, size=(H, W, 1)).astype(np.float32)
        # Long delicate vertical/horizontal paper fibers
        fiber_x = np.sin(xx * 0.015 + yy * 0.004) * 1.1
        shade = np.clip(1.0 - 0.025 * np.clip(dist, 0.0, 1.3), 0.96, 1.01)
        base = np.array([br, bg, bb], dtype=np.float32)[None, None, :]
        arr = np.clip(base * shade[:, :, None] + grain + fiber_x[:, :, None], 0, 255).astype(np.uint8)
        im = Image.fromarray(arr, mode="RGB")

    out_p = Path(out_path).resolve()
    out_p.parent.mkdir(parents=True, exist_ok=True)
    im.save(out_p, quality=95)
    return out_p


def add_chinese_corner_frame(
    slide,
    left_in: float,
    top_in: float,
    w_in: float,
    h_in: float,
    color_hex: str = "9E721D",
    corner_len: float = 0.22,
    sw: float = 1.25,
    double: bool = False,
    name_prefix: str = "中式折角框",
) -> None:
    """Draw editable New-Chinese architectural L-brackets at 4 corners (optional inner frame line)."""
    if double:
        add_rect(slide, left_in, top_in, w_in, h_in, fill=None, stroke=color_hex, sw=0.5, name=f"{name_prefix}_外框")
    x1, y1, x2, y2 = left_in, top_in, left_in + w_in, top_in + h_in
    cl = min(corner_len, w_in * 0.25, h_in * 0.25)
    segs = [
        (x1, y1, x1 + cl, y1), (x1, y1, x1, y1 + cl),
        (x2 - cl, y1, x2, y1), (x2, y1, x2, y1 + cl),
        (x1, y2, x1 + cl, y2), (x1, y2 - cl, x1, y2),
        (x2 - cl, y2, x2, y2), (x2, y2 - cl, x2, y2),
    ]
    for i, (ax1, ay1, ax2, ay2) in enumerate(segs):
        add_hairline(slide, ax1, ay1, ax2, ay2, color_hex, sw=sw, name=f"{name_prefix}_角{i+1}")


def add_vertical_poem_bar(
    slide,
    text: str,
    x_center_in: float,
    y_top_in: float,
    step_in: float = 0.42,
    font_name: str = "Ma Shan Zheng",
    font_size: float = 24.0,
    color_hex: str = "1E1917",
    name_prefix: str = "竖排诗句",
) -> None:
    """Render overlap-free vertical CJK characters (`word_wrap=False`, safe box width)."""
    fam = resolve_font(font_name, default=font_name)
    chars = [ch for ch in text.strip() if ch not in ("\n", "\r", "\t")]
    box_w = max(0.50, step_in * 0.96)
    box_h = max(0.36, step_in * 0.96)
    for idx, ch in enumerate(chars):
        tb = slide.shapes.add_textbox(
            Inches(x_center_in - box_w / 2.0),
            Inches(y_top_in + idx * step_in),
            Inches(box_w),
            Inches(box_h),
        )
        tb.name = f"{name_prefix}_{idx+1}_{ch}"
        tf = tb.text_frame
        tf.word_wrap = False
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.alignment = PP_ALIGN.CENTER
        p.line_spacing = 1.0
        add_run(p, ch, fam, font_size, rgb(color_hex), bold=False)


def add_ink_mist_overlay(
    slide,
    left_in: float,
    top_in: float,
    w_in: float,
    h_in: float,
    color_hex: str = "FAF7F2",
    direction: str = "left",
    max_alpha: int = 235,
    name: str | None = None,
):
    """Soft linear alpha mist gradient overlay for seamless photo edge integration."""
    W = max(120, int(round(w_in * 96)))
    H = max(120, int(round(h_in * 96)))
    r, g, b = _hex_to_rgb(color_hex)
    arr = np.zeros((H, W, 4), dtype=np.uint8)
    arr[:, :, 0] = r
    arr[:, :, 1] = g
    arr[:, :, 2] = b
    if direction == "left":
        grad = np.linspace(max_alpha, 0, W, dtype=np.float32) ** 1.0
        grad = (np.linspace(1.0, 0.0, W, dtype=np.float32) ** 1.35 * max_alpha)[None, :]
        arr[:, :, 3] = np.broadcast_to(grad, (H, W)).astype(np.uint8)
    elif direction == "right":
        grad = (np.linspace(0.0, 1.0, W, dtype=np.float32) ** 1.35 * max_alpha)[None, :]
        arr[:, :, 3] = np.broadcast_to(grad, (H, W)).astype(np.uint8)
    elif direction == "top":
        grad = (np.linspace(1.0, 0.0, H, dtype=np.float32) ** 1.35 * max_alpha)[:, None]
        arr[:, :, 3] = np.broadcast_to(grad, (H, W)).astype(np.uint8)
    else:
        grad = (np.linspace(0.0, 1.0, H, dtype=np.float32) ** 1.35 * max_alpha)[:, None]
        arr[:, :, 3] = np.broadcast_to(grad, (H, W)).astype(np.uint8)
    im = Image.fromarray(arr, mode="RGBA")
    return _add_pil_png(slide, im, left_in, top_in, w_in, h_in, name or f"宣纸融边雾化_{direction}")


# ---------------------------------------------------------------------------
# 2. Swiss & Editorial Magazine Elements (瑞士点阵 / 杂志大引号 / 水印大字 / 高定分隔线)
# ---------------------------------------------------------------------------

def add_swiss_dot_grid(
    slide,
    left_in: float,
    top_in: float,
    w_in: float,
    h_in: float,
    dot_hex: str = "A8B0BC",
    spacing_in: float = 0.20,
    radius_px: int = 2,
    alpha: int = 125,
    name: str | None = None,
):
    """Swiss International restrained background dot matrix pattern (crisp transparent PNG)."""
    dpi = 144
    W = max(64, int(round(w_in * dpi)))
    H = max(64, int(round(h_in * dpi)))
    step = max(12, int(round(spacing_in * dpi)))
    r, g, b = _hex_to_rgb(dot_hex)
    im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    for y in range(step // 2, H - radius_px, step):
        for x in range(step // 2, W - radius_px, step):
            dr.ellipse((x - radius_px, y - radius_px, x + radius_px, y + radius_px), fill=(r, g, b, alpha))
    return _add_pil_png(slide, im, left_in, top_in, w_in, h_in, name or "瑞士点阵网格")


def add_editorial_quote_block(
    slide,
    left_in: float,
    top_in: float,
    w_in: float,
    h_in: float,
    quote_text: str,
    attribution: str = "",
    accent_hex: str = "A61F24",
    ink_hex: str = "1E1917",
    muted_hex: str = "78706A",
    heading_font: str = "LXGW Neo ZhiSong",
    body_font: str = "Microsoft YaHei",
    quote_font: str = "DM Serif Display",
    name_prefix: str = "杂志引言块",
) -> None:
    """Editorial quote block with left crimson spine bar, giant serif open quote, & attribution."""
    q_fam = resolve_font(quote_font, default=quote_font)
    h_fam = resolve_font(heading_font, default=heading_font)
    b_fam = resolve_font(body_font, default=body_font)

    add_rect(slide, left_in, top_in + 0.04, 0.06, h_in - 0.08, fill=accent_hex, name=f"{name_prefix}_左锚条")
    # Decorative left open quote positioned cleanly above quote body (zero bounding-box overlap)
    tb_q = slide.shapes.add_textbox(Inches(left_in + 0.16), Inches(top_in - 0.04), Inches(0.54), Inches(0.42))
    tb_q.name = f"{name_prefix}_巨型引号"
    tf_q = tb_q.text_frame
    tf_q.word_wrap = False
    tf_q.margin_left = tf_q.margin_right = tf_q.margin_top = tf_q.margin_bottom = 0
    add_run(tf_q.paragraphs[0], "“", q_fam, 40.0, rgb(accent_hex), bold=False)

    tb_t = slide.shapes.add_textbox(Inches(left_in + 0.22), Inches(top_in + 0.42), Inches(w_in - 0.28), Inches(h_in - 0.44))
    tb_t.name = f"{name_prefix}_引文"
    tf_t = tb_t.text_frame
    tf_t.word_wrap = True
    tf_t.margin_left = tf_t.margin_right = tf_t.margin_top = tf_t.margin_bottom = 0
    p0 = tf_t.paragraphs[0]
    p0.line_spacing = 1.36
    add_run(p0, quote_text, h_fam, 13.5, rgb(ink_hex), bold=True)
    if attribution:
        p1 = tf_t.add_paragraph()
        p1.space_before = Pt(8)
        p1.line_spacing = 1.15
        add_run(p1, f"—— {attribution}", b_fam, 9.2, rgb(muted_hex))


def add_giant_watermark_glyph(
    slide,
    glyph: str,
    left_in: float,
    top_in: float,
    w_in: float,
    h_in: float,
    font_name: str = "Bebas Neue",
    font_size: float = 120.0,
    color_hex: str = "ECE4DA",
    align: PP_ALIGN = PP_ALIGN.RIGHT,
    name: str | None = None,
):
    """Low-contrast background display glyph or huge chapter numeral (avoid overlapping text)."""
    fam = resolve_font(font_name, default=font_name)
    tb = slide.shapes.add_textbox(Inches(left_in), Inches(top_in), Inches(w_in), Inches(h_in))
    tb.name = name or f"水印大字_{glyph}"
    tf = tb.text_frame
    tf.word_wrap = False
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = align
    p.line_spacing = 0.95
    add_run(p, glyph, fam, font_size, rgb(color_hex), bold=False)
    return tb


def add_ornament_divider(
    slide,
    x1_in: float,
    x2_in: float,
    y_in: float,
    color_hex: str = "DFD6CB",
    accent_hex: str = "A61F24",
    style: str = "diamond",
    name_prefix: str = "高定分隔线",
) -> None:
    """Delicate architectural divider: `diamond` center dot, `double` rule, or `anchor` bar."""
    if style == "double":
        add_hairline(slide, x1_in, y_in - 0.025, x2_in, y_in - 0.025, accent_hex, sw=1.25, name=f"{name_prefix}_上")
        add_hairline(slide, x1_in, y_in + 0.025, x2_in, y_in + 0.025, color_hex, sw=0.5, name=f"{name_prefix}_下")
    elif style == "anchor":
        add_hairline(slide, x1_in, y_in, x2_in, y_in, color_hex, sw=0.75, name=f"{name_prefix}_主线")
        add_hairline(slide, x1_in, y_in, min(x2_in, x1_in + 0.78), y_in, accent_hex, sw=2.25, name=f"{name_prefix}_短锚")
    else:
        mid = (x1_in + x2_in) / 2.0
        add_hairline(slide, x1_in, y_in, mid - 0.14, y_in, color_hex, sw=0.75, name=f"{name_prefix}_左")
        add_hairline(slide, mid + 0.14, y_in, x2_in, y_in, color_hex, sw=0.75, name=f"{name_prefix}_右")
        dm = add_rect(slide, mid - 0.04, y_in - 0.04, 0.08, 0.08, fill=accent_hex, name=f"{name_prefix}_中菱块")
        dm.rotation = 45.0


# ---------------------------------------------------------------------------
# 3. Hard-Tech / Architectural Blueprint Elements (蓝图准星 / 精密参数铭牌)
# ---------------------------------------------------------------------------

def add_blueprint_crosshairs(
    slide,
    left_in: float,
    top_in: float,
    w_in: float,
    h_in: float,
    color_hex: str = "3B82F6",
    tick_len: float = 0.14,
    sw: float = 0.85,
    label: str = "",
    mono_font: str = "Share Tech Mono",
    name_prefix: str = "蓝图准星",
) -> None:
    """Architectural blueprint crosshairs + L-corner reticles + crisp coordinate caption."""
    x1, y1, x2, y2 = left_in, top_in, left_in + w_in, top_in + h_in
    cl = min(tick_len, w_in * 0.2, h_in * 0.2)
    segs = [
        (x1, y1, x1 + cl, y1), (x1, y1, x1, y1 + cl),
        (x2 - cl, y1, x2, y1), (x2, y1, x2, y1 + cl),
        (x1, y2, x1 + cl, y2), (x1, y2 - cl, x1, y2),
        (x2 - cl, y2, x2, y2), (x2, y2 - cl, x2, y2),
    ]
    for idx, (sx1, sy1, sx2, sy2) in enumerate(segs):
        add_hairline(slide, sx1, sy1, sx2, sy2, color_hex, sw=sw, name=f"{name_prefix}_角{idx+1}")
    # Tiny top-center "+" crosshair
    mx = (x1 + x2) / 2.0
    add_hairline(slide, mx - 0.06, y1, mx + 0.06, y1, color_hex, sw=0.75, name=f"{name_prefix}_横")
    add_hairline(slide, mx, y1 - 0.06, mx, y1 + 0.06, color_hex, sw=0.75, name=f"{name_prefix}_竖")
    if label:
        m_fam = resolve_font(mono_font, default=mono_font)
        tb = slide.shapes.add_textbox(Inches(x1 + 0.10), Inches(y1 - 0.22), Inches(min(w_in, 2.8)), Inches(0.20))
        tb.name = f"{name_prefix}_坐标字"
        tf = tb.text_frame
        tf.word_wrap = False
        tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
        add_run(tf.paragraphs[0], label, m_fam, 8.2, rgb(color_hex), bold=True)


def add_tech_spec_badge(
    slide,
    left_in: float,
    top_in: float,
    label: str,
    value: str,
    bg_hex: str = "161D28",
    accent_hex: str = "0055CC",
    text_hex: str = "F4F6F9",
    mono_font: str = "JetBrains Mono",
    body_font: str = "Microsoft YaHei",
    label_w_in: float = 1.10,
    val_w_in: float = 1.45,
    h_in: float = 0.28,
    name_prefix: str = "精密参数铭牌",
) -> None:
    """Two-tone sharp rectangular spec badge (left accent tag + right value)."""
    b_fam = resolve_font(body_font, default=body_font)
    m_fam = resolve_font(mono_font, default=mono_font)

    s1 = add_rect(slide, left_in, top_in, label_w_in, h_in, fill=accent_hex, name=f"{name_prefix}_标头")
    tf1 = s1.text_frame
    tf1.margin_left = tf1.margin_right = tf1.margin_top = tf1.margin_bottom = 0
    tf1.vertical_anchor = MSO_ANCHOR.MIDDLE
    p1 = tf1.paragraphs[0]
    p1.alignment = PP_ALIGN.CENTER
    add_run(p1, label, b_fam, 8.2, rgb("FFFFFF"), bold=True)

    s2 = add_rect(slide, left_in + label_w_in, top_in, val_w_in, h_in, fill=bg_hex, name=f"{name_prefix}_值块")
    tf2 = s2.text_frame
    tf2.margin_left = Inches(0.08)
    tf2.margin_right = Inches(0.06)
    tf2.margin_top = tf2.margin_bottom = 0
    tf2.vertical_anchor = MSO_ANCHOR.MIDDLE
    p2 = tf2.paragraphs[0]
    p2.alignment = PP_ALIGN.CENTER
    add_run(p2, value, m_fam, 8.6, rgb(text_hex), bold=True)


# ---------------------------------------------------------------------------
# 4. Break-Frame Shaped Photo Windows (拱窗 / 海棠四叶窗 / 椭圆杂志窗)
# ---------------------------------------------------------------------------

def add_window_framed_photo(
    slide,
    img_path: str | Path,
    left_in: float,
    top_in: float,
    w_in: float,
    h_in: float,
    shape: str = "arch",
    border_hex: str | None = "C8BFA8",
    focus: tuple[float, float] = (0.5, 0.45),
    name: str | None = None,
):
    """
    Place a real photo inside a supersampled architectural window cutout (`arch`, `quatrefoil`, `oval`).
    Zero square monotony; crisp alpha anti-aliasing.
    """
    src_p = Path(img_path)
    if not src_p.exists():
        raise FileNotFoundError(f"Window photo source not found: {src_p}")
    dpi = 160
    W = max(160, int(round(w_in * dpi)))
    H = max(160, int(round(h_in * dpi)))
    ss = 2
    with Image.open(src_p) as raw:
        photo = cover_crop(raw, W, H, focus=focus).convert("RGBA")

    if shape == "quatrefoil":
        mask = make_quatrefoil_mask(W, H, cx=W * 0.5, cy=H * 0.5, rx=W * 0.44, ry=H * 0.44, ss=ss)
    elif shape == "oval":
        m_hi = Image.new("L", (W * ss, H * ss), 0)
        ImageDraw.Draw(m_hi).ellipse((8, 8, W * ss - 8, H * ss - 8), fill=255)
        mask = m_hi.resize((W, H), Image.Resampling.LANCZOS)
    else:  # "arch": semicircular Chinese/editorial arch top + flat base
        m_hi = Image.new("L", (W * ss, H * ss), 0)
        dr = ImageDraw.Draw(m_hi)
        mw, mh = W * ss - 12, H * ss - 12
        r = mw // 2
        dr.ellipse((6, 6, 6 + mw, 6 + mw), fill=255)
        dr.rectangle((6, 6 + r, 6 + mw, 6 + mh), fill=255)
        mask = m_hi.resize((W, H), Image.Resampling.LANCZOS)

    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    out.paste(photo, (0, 0), mask)

    if border_hex:
        br, bg, bb = _hex_to_rgb(border_hex)
        # Draw delicate 1.5px outline right along mask edge
        edge = Image.new("RGBA", (W * ss, H * ss), (0, 0, 0, 0))
        edr = ImageDraw.Draw(edge)
        lw = 3
        if shape == "oval":
            edr.ellipse((8, 8, W * ss - 8, H * ss - 8), outline=(br, bg, bb, 220), width=lw)
        elif shape == "arch":
            mw, mh = W * ss - 12, H * ss - 12
            r = mw // 2
            edr.arc((6, 6, 6 + mw, 6 + mw), start=180, end=360, fill=(br, bg, bb, 220), width=lw)
            edr.line((6, 6 + r, 6, 6 + mh), fill=(br, bg, bb, 220), width=lw)
            edr.line((6 + mw, 6 + r, 6 + mw, 6 + mh), fill=(br, bg, bb, 220), width=lw)
            edr.line((6, 6 + mh, 6 + mw, 6 + mh), fill=(br, bg, bb, 220), width=lw)
        edge_sm = edge.resize((W, H), Image.Resampling.LANCZOS)
        out = Image.alpha_composite(out, edge_sm)

    return _add_pil_png(slide, out, left_in, top_in, w_in, h_in, name or f"破框窗景_{shape}")


# ---------------------------------------------------------------------------
# 5. Curated Aesthetic Packs (Directional User Selection Lookup)
# ---------------------------------------------------------------------------

AESTHETIC_PACKS: dict[str, dict[str, Any]] = {
    "oriental_seal": {
        "name_cn": "东方宣纸闲章套件",
        "keywords": ["宣纸", "闲章", "印章", "东方", "茶室", "静奢"],
        "elements": ["make_paper_texture_bg(xuan)", "add_seal_stamp(朱文/白文)", "add_chinese_corner_frame", "add_ornament_divider(diamond)"],
        "recommended_font_recipe": "oriental_editorial",
    },
    "guofeng_ink": {
        "name_cn": "国风书法拱窗套件",
        "keywords": ["国风", "长恨歌", "水墨", "竖排", "拱窗", "海棠窗", "非遗", "文旅"],
        "elements": ["add_seal_stamp", "add_vertical_poem_bar", "add_ink_mist_overlay", "add_window_framed_photo(arch/quatrefoil)"],
        "recommended_font_recipe": "guofeng_shufa",
    },
    "swiss_grid": {
        "name_cn": "瑞士点阵发丝线套件",
        "keywords": ["瑞士", "点阵", "咨询", "精密", "网格", "极简"],
        "elements": ["add_swiss_dot_grid", "add_ornament_divider(anchor)", "add_giant_watermark_glyph"],
        "recommended_font_recipe": "swiss_consulting",
    },
    "magazine_editorial": {
        "name_cn": "电子杂志大引号套件",
        "keywords": ["杂志", "引语", "黑金", "画报", "高端", "故事"],
        "elements": ["add_editorial_quote_block", "add_ornament_divider(double)", "add_window_framed_photo(oval)"],
        "recommended_font_recipe": "luxury_magazine",
    },
    "blueprint_tech": {
        "name_cn": "硬核蓝图坐标准星套件",
        "keywords": ["蓝图", "科技", "机甲", "工业", "新能源", "准星", "参数"],
        "elements": ["add_blueprint_crosshairs", "add_tech_spec_badge", "add_swiss_dot_grid"],
        "recommended_font_recipe": "hardtech_industrial",
    },
    "consumer_pop": {
        "name_cn": "新消费大字潮酷套件",
        "keywords": ["消费", "发布会", "得意黑", "潮牌", "海报", "餐饮"],
        "elements": ["add_giant_watermark_glyph", "add_tech_spec_badge", "add_ornament_divider(anchor)"],
        "recommended_font_recipe": "trend_launch",
    },
}


def get_aesthetic_pack(keyword: str) -> dict[str, Any]:
    q = keyword.strip().lower()
    if q in AESTHETIC_PACKS:
        return AESTHETIC_PACKS[q]
    for pk, pv in AESTHETIC_PACKS.items():
        hay = " ".join([pk, pv["name_cn"], " ".join(pv["keywords"])]).lower()
        if q in hay:
            return pv
    return AESTHETIC_PACKS["swiss_grid"]


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(description="PPT Studio 美学设计元素组件与套件目录")
    sub = p.add_subparsers(dest="cmd", required=True)
    sub.add_parser("packs", help="列出全部 6 大美学元素套件与对应字体配方")
    sub.add_parser("list", help="列出全部 12 项可编程美学元素 API")
    p_res = sub.add_parser("resolve", help="按中文关键词匹配推荐美学套件与字体配方")
    p_res.add_argument("query")
    return p


def main() -> int:
    args = build_parser().parse_args()
    if args.cmd == "packs":
        print("=== 6 大美学设计元素套件 ===")
        for k, v in AESTHETIC_PACKS.items():
            print(f"  [{k:18s}] {v['name_cn']:16s} | 推荐字体配方={v['recommended_font_recipe']:20s} | 构件={', '.join(v['elements'])}")
    elif args.cmd == "list":
        apis = [
            ("add_seal_stamp", "朱文/白文传统篆刻印章（1-4字，3x抗锯齿）"),
            ("make_paper_texture_bg", "16:9 宣纸/真丝/曜石/深红高定静态底图"),
            ("add_chinese_corner_frame", "新中式折角/双线画框（原生可改色矢量线）"),
            ("add_vertical_poem_bar", "零重叠竖排书法金句/章节题签"),
            ("add_ink_mist_overlay", "宣纸水墨四向羽化融边渐变蒙版"),
            ("add_swiss_dot_grid", "瑞士国际主义点阵纹理区块"),
            ("add_editorial_quote_block", "杂志级巨型衬线引号+竖线引文排版块"),
            ("add_giant_watermark_glyph", "背景超大号低对比字母/书法数字水印"),
            ("add_ornament_divider", "菱形/双线/短锚三种高定分隔线"),
            ("add_blueprint_crosshairs", "建筑蓝图/科技摄影四角准星与等宽坐标标"),
            ("add_tech_spec_badge", "双段式精密工业参数铭牌签"),
            ("add_window_framed_photo", "拱窗/海棠四叶窗/椭圆破框摄影容器"),
        ]
        print("=== 12 项美学设计元素可编程构件 ===")
        for fn, desc in apis:
            print(f"  {fn:28s} : {desc}")
    elif args.cmd == "resolve":
        pk = get_aesthetic_pack(args.query)
        print(json.dumps(pk, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
