#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ppt_layout_blocks.py
====================
Modular, battle-tested, zero-AI-slop commercial PPTX layout component library.
Extracted from our 9.5–9.6/10 blind-reviewed decks so each new client order only
writes ~120–180 lines of structured business data + component calls instead of
900+ lines of repetitive OOXML & coordinate math.

Hard guarantees built into every block:
- 0 rounded-rectangle bento walls, 0 embedded MP4 videos (static PNG/JPG only).
- 100% native editable text, native PPT Charts (Excel-backed), native PPT Tables
  with schema-valid 0.5pt OOXML hairline borders.
- Explicit tri-script font binding (`a:latin`, `a:ea`, `a:cs`) via `ppt_craft_kit`.
- `theme1.xml` brand color palette injection + named non-Blank Slide Master layouts
  + automatic `core_properties` sanitization (zero `Steve Canny` / `python-pptx`).
"""

from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Sequence

from lxml import etree
from PIL import Image
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION, XL_LEGEND_POSITION, XL_TICK_MARK
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.oxml.ns import nsdecls
from pptx.util import Inches, Pt

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from engine.craft_kit import (  # noqa: E402
    A_NS,
    MAIN_REPO_ROOT,
    SLIDE_H_IN,
    SLIDE_W_IN,
    add_hairline,
    add_rect,
    add_run,
    customize_theme_palette,
    new_clean_slide,
    rgb,
    sanitize_metadata,
    set_slide_bg,
)

MOTION_SCRIPTS = MAIN_REPO_ROOT / ".agents" / "skills" / "ppt-motion-vfx" / "scripts"
if MOTION_SCRIPTS.exists() and str(MOTION_SCRIPTS) not in sys.path:
    sys.path.insert(0, str(MOTION_SCRIPTS))

try:
    from pptx_motion_injector import inject_morph_transition  # noqa: E402
except Exception:
    def inject_morph_transition(slide, duration_ms: int = 1000, option: str = "byObject") -> None:
        return None

try:
    from ppt_icon_kit import add_icon as _add_cloud_icon  # noqa: E402
except Exception:
    def _add_cloud_icon(*_args, **_kwargs):
        return None


@dataclass(frozen=True)
class ThemeConfig:
    """Single source of truth for an order's locked aesthetic tokens."""
    name: str
    brand_cn: str
    brand_en: str
    deck_title: str
    footer_right: str
    # Colors (6-digit HEX without '#')
    dark_bg: str
    light_bg: str
    accent: str
    accent_on_dark: str
    accent_soft_bg: str
    ink_main: str
    ink_sub: str
    ink_muted: str
    light_text: str
    light_sub: str
    light_muted: str
    hairline: str
    hairline_dark: str
    table_head_bg: str
    table_alt_bg: str
    # Fonts (locally verified zero-fallback Windows fonts)
    font_heading: str = "Noto Serif SC"
    font_body: str = "Microsoft YaHei"
    font_num: str = "Bahnschrift"
    font_mono: str = "Consolas"
    # Margins
    margin_x: float = 0.78
    # Optional badge char for cover seal (1 CJK char or empty for Swiss bar)
    seal_char: str = ""
    author: str = ""
    # Anti-AI clean canvas default: NO top-left section eyebrow, NO subtitle stacked under main title,
    # NO page-number corner badge, and NO unrequested bottom footer bar unless explicitly enabled.
    show_chrome: bool = False


# ---------------------------------------------------------------------------
# Curated Anti-AI Starter Presets (Orders can copy & customize exact HEX)
# ---------------------------------------------------------------------------

PRESET_EDITORIAL_XUAN = ThemeConfig(
    name="Editorial Xuan Quiet Luxury",
    brand_cn="品牌名称",
    brand_en="EDITORIAL STUDIO",
    deck_title="商业合作提案",
    footer_right="2026 · 商业合作提案",
    dark_bg="162620",
    light_bg="F5F1E8",
    accent="A83B2B",
    accent_on_dark="E26A56",
    accent_soft_bg="EFE6DE",
    ink_main="1C2421",
    ink_sub="4B5752",
    ink_muted="76817C",
    light_text="F5F1E8",
    light_sub="D4DFD8",
    light_muted="A8B8AF",
    hairline="D8D0C1",
    hairline_dark="334840",
    table_head_bg="ECE6DA",
    table_alt_bg="FAF7F2",
    font_heading="Noto Serif SC",
    font_body="Microsoft YaHei",
    font_num="Bahnschrift",
    font_mono="Consolas",
    seal_char="",
)

PRESET_SWISS_PRECISION = ThemeConfig(
    name="Swiss International Precision",
    brand_cn="科技企业",
    brand_en="PRECISION SYSTEMS",
    deck_title="A 轮融资路演",
    footer_right="CONFIDENTIAL",
    dark_bg="0F1216",
    light_bg="F6F6F4",
    accent="0038A8",
    accent_on_dark="5B9BFF",
    accent_soft_bg="E8EFFD",
    ink_main="12161E",
    ink_sub="444D5C",
    ink_muted="737D8C",
    light_text="F4F6F9",
    light_sub="C6CFD9",
    light_muted="8D97A6",
    hairline="D4D7DD",
    hairline_dark="2A313D",
    table_head_bg="ECEFF4",
    table_alt_bg="FFFFFF",
    font_heading="Noto Serif SC",
    font_body="Microsoft YaHei",
    font_num="Bahnschrift",
    font_mono="Consolas",
    seal_char="",
)

# DEPRECATED CLICHE PRESET (retained only for backward compatibility; prefer Swiss/Editorial/Avant-Garde palettes)
PRESET_OBSIDIAN_GOLD = ThemeConfig(
    name="Obsidian Gold Executive",
    brand_cn="高定品牌",
    brand_en="EXECUTIVE PROPOSAL",
    deck_title="战略合作方案",
    footer_right="EXECUTIVE BRIEF",
    dark_bg="0D0E12",
    light_bg="F6F3EC",
    accent="9E721D",
    accent_on_dark="E4BC6E",
    accent_soft_bg="F3EAD7",
    ink_main="1B1814",
    ink_sub="524A40",
    ink_muted="82796D",
    light_text="F6F1E7",
    light_sub="CFC7B9",
    light_muted="978E80",
    hairline="DDD4C4",
    hairline_dark="383126",
    table_head_bg="EEE8DC",
    table_alt_bg="FCF9F4",
    font_heading="Noto Serif SC",
    font_body="Microsoft YaHei",
    font_num="Bahnschrift",
    font_mono="Consolas",
    seal_char="",
)

PRESET_GOV_RED_GOLD = ThemeConfig(
    name="Government Crimson & Gold",
    brand_cn="政务机构",
    brand_en="PUBLIC GOVERNANCE BRIEF",
    deck_title="年度工作总结与规划汇报",
    footer_right="政务汇报专用",
    dark_bg="5E1014",
    light_bg="FAF7F2",
    accent="A81C22",
    accent_on_dark="E8C170",
    accent_soft_bg="F7EAE8",
    ink_main="1F1918",
    ink_sub="524442",
    ink_muted="857572",
    light_text="FAF6EE",
    light_sub="E8D8D2",
    light_muted="C4ABA3",
    hairline="E2D7CE",
    hairline_dark="7F282C",
    table_head_bg="F2EAE3",
    table_alt_bg="FFFFFF",
    font_heading="Noto Serif SC",
    font_body="Microsoft YaHei",
    font_num="Bahnschrift",
    font_mono="Consolas",
    seal_char="",
)

PRESET_MEDICAL_CLEAN = ThemeConfig(
    name="Clinical Teal & Porcelain",
    brand_cn="医疗健康",
    brand_en="CLINICAL & LIFE SCIENCES",
    deck_title="临床研究与解决方案汇报",
    footer_right="MEDICAL & BIOTECH",
    dark_bg="0C2B33",
    light_bg="F4F8F9",
    accent="0B7A75",
    accent_on_dark="4FD1C5",
    accent_soft_bg="E3F2F1",
    ink_main="10242A",
    ink_sub="425C64",
    ink_muted="6F8890",
    light_text="F2F9FA",
    light_sub="C4DCE0",
    light_muted="8DB0B8",
    hairline="CFE0E4",
    hairline_dark="234A54",
    table_head_bg="E7F1F3",
    table_alt_bg="FFFFFF",
    font_heading="Microsoft YaHei",
    font_body="Microsoft YaHei",
    font_num="Bahnschrift",
    font_mono="Consolas",
    seal_char="",
)

PRESET_CONSULTING_MCK = ThemeConfig(
    name="MBB Strategic Consulting",
    brand_cn="战略咨询",
    brand_en="STRATEGY & OPERATIONS",
    deck_title="增长战略与经营复盘报告",
    footer_right="BOARD REVIEW · CONFIDENTIAL",
    dark_bg="0A1D37",
    light_bg="F7F8FA",
    accent="1450A3",
    accent_on_dark="6EA8FE",
    accent_soft_bg="E8F0FA",
    ink_main="0F1D2F",
    ink_sub="44546A",
    ink_muted="768599",
    light_text="F5F7FA",
    light_sub="C6D2E3",
    light_muted="8DA0B8",
    hairline="D5DCE5",
    hairline_dark="223A5C",
    table_head_bg="EBF0F6",
    table_alt_bg="FFFFFF",
    font_heading="Microsoft YaHei",
    font_body="Microsoft YaHei",
    font_num="Bahnschrift",
    font_mono="Consolas",
    seal_char="",
)

PRESET_CONSUMER_WARM = ThemeConfig(
    name="Modern Consumer Warm Editorial",
    brand_cn="新消费品牌",
    brand_en="CONSUMER & RETAIL",
    deck_title="全域增长与新品企划案",
    footer_right="BRAND GROWTH DECK",
    dark_bg="211814",
    light_bg="FBF7F1",
    accent="CC4B19",
    accent_on_dark="F59262",
    accent_soft_bg="F9EAE1",
    ink_main="221A16",
    ink_sub="5C4C44",
    ink_muted="8C7B72",
    light_text="FBF6EF",
    light_sub="DECFC3",
    light_muted="A8968A",
    hairline="E4D8CC",
    hairline_dark="42322B",
    table_head_bg="F3EAE0",
    table_alt_bg="FFFFFF",
    font_heading="Noto Serif SC",
    font_body="Microsoft YaHei",
    font_num="Bahnschrift",
    font_mono="Consolas",
    seal_char="",
)

PRESET_ACADEMIC_NAVY = ThemeConfig(
    name="Academic Thesis Defense",
    brand_cn="学术答辩",
    brand_en="ACADEMIC RESEARCH & DEFENSE",
    deck_title="学位论文开题与成果答辩",
    footer_right="THESIS DEFENSE · 2026",
    dark_bg="13243C",
    light_bg="F8F7F4",
    accent="1E4D8C",
    accent_on_dark="7FB3F5",
    accent_soft_bg="E9EFF7",
    ink_main="17202E",
    ink_sub="4A5568",
    ink_muted="7A8494",
    light_text="F7F8FA",
    light_sub="CBD5E1",
    light_muted="94A3B8",
    hairline="D8DCE2",
    hairline_dark="2C4261",
    table_head_bg="ECEFF4",
    table_alt_bg="FFFFFF",
    font_heading="Noto Serif SC",
    font_body="Microsoft YaHei",
    font_num="Bahnschrift",
    font_mono="Consolas",
    seal_char="",
)

STYLE_PRESETS: dict[str, ThemeConfig] = {
    "editorial_xuan": PRESET_EDITORIAL_XUAN,
    "swiss_precision": PRESET_SWISS_PRECISION,
    "obsidian_gold": PRESET_OBSIDIAN_GOLD,
    "gov_red_gold": PRESET_GOV_RED_GOLD,
    "medical_clean": PRESET_MEDICAL_CLEAN,
    "consulting_mck": PRESET_CONSULTING_MCK,
    "consumer_warm": PRESET_CONSUMER_WARM,
    "academic_navy": PRESET_ACADEMIC_NAVY,
}


# ---------------------------------------------------------------------------
# Internal Low-Level Primitives
# ---------------------------------------------------------------------------

def init_branded_presentation(theme: ThemeConfig) -> Presentation:
    """Create 16:9 presentation with brand theme1.xml palette, named layouts & clean metadata."""
    prs = Presentation()
    prs.slide_width = Inches(SLIDE_W_IN)
    prs.slide_height = Inches(SLIDE_H_IN)
    customize_theme_palette(
        prs,
        color_map={
            "dk1": theme.ink_main,
            "lt1": theme.light_bg,
            "dk2": theme.dark_bg,
            "lt2": theme.table_head_bg,
            "accent1": theme.accent,
            "accent2": theme.accent_on_dark,
            "accent3": theme.ink_sub,
            "accent4": theme.ink_muted,
            "accent5": theme.hairline,
            "accent6": theme.hairline_dark,
        },
        layout_names={
            0: f"{theme.brand_cn}_深底封面",
            1: f"{theme.brand_cn}_开放指标账本",
            2: f"{theme.brand_cn}_原生数据图表",
            3: f"{theme.brand_cn}_原生对照表格",
            4: f"{theme.brand_cn}_图文规格解析",
            5: f"{theme.brand_cn}_深底排期收尾",
        },
    )
    sanitize_metadata(prs, author=theme.author or theme.brand_cn, title=theme.deck_title)
    return prs


def _set_letter_spacing(run, spc_hundredths_pt: int) -> None:
    rPr = run._r.get_or_add_rPr()
    rPr.set("spc", str(int(spc_hundredths_pt)))


def _para(p, line_spacing: float = 1.25, space_before_pt: float = 0.0, space_after_pt: float = 0.0,
          align: PP_ALIGN = PP_ALIGN.LEFT):
    p.alignment = align
    p.line_spacing = line_spacing
    if space_before_pt:
        p.space_before = Pt(space_before_pt)
    if space_after_pt:
        p.space_after = Pt(space_after_pt)
    return p


def _textbox(slide, x: float, y: float, w: float, h: float, name: str = "文本框",
             valign: MSO_ANCHOR = MSO_ANCHOR.TOP, word_wrap: bool = True):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tb.name = name
    tf = tb.text_frame
    tf.word_wrap = word_wrap
    tf.vertical_anchor = valign
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    return tb, tf


def _set_notes(slide, notes: str) -> None:
    if notes:
        slide.notes_slide.notes_text_frame.text = notes.strip()


def _strip_table_preset(table) -> None:
    tblPr = table._tbl.tblPr
    if tblPr is not None:
        for attr in ("firstRow", "lastRow", "bandRow", "bandCol", "firstCol", "lastCol"):
            tblPr.set(attr, "0")
        sid = tblPr.find(f"{{{A_NS}}}tableStyleId")
        if sid is not None:
            tblPr.remove(sid)


def _style_cell(
    cell,
    fill_hex: str | None = None,
    border_top: tuple[str, float] | None = None,
    border_bottom: tuple[str, float] | None = None,
    margins: tuple[float, float, float, float] = (0.10, 0.10, 0.07, 0.07),
    valign: MSO_ANCHOR = MSO_ANCHOR.MIDDLE,
) -> None:
    cell.vertical_anchor = valign
    ml, mr, mt, mb = margins
    cell.margin_left = Inches(ml)
    cell.margin_right = Inches(mr)
    cell.margin_top = Inches(mt)
    cell.margin_bottom = Inches(mb)
    tcPr = cell._tc.get_or_add_tcPr()
    for tag in ("lnL", "lnR", "lnT", "lnB", "solidFill", "noFill"):
        old = tcPr.find(f"{{{A_NS}}}{tag}")
        if old is not None:
            tcPr.remove(old)

    specs = {"lnL": None, "lnR": None, "lnT": border_top, "lnB": border_bottom}
    ln_nodes = []
    for side in ("lnL", "lnR", "lnT", "lnB"):
        sp = specs[side]
        if sp is None:
            ln_nodes.append(parse_xml(f'<a:{side} {nsdecls("a")} w="0"><a:noFill/></a:{side}>'))
        else:
            col, pt_w = sp
            w_emu = int(round(pt_w * 12700))
            ln_nodes.append(
                parse_xml(
                    f'<a:{side} {nsdecls("a")} w="{w_emu}" cap="flat" cmpd="sng" algn="ctr">'
                    f'<a:solidFill><a:srgbClr val="{col.lstrip("#").upper()}"/></a:solidFill>'
                    f'</a:{side}>'
                )
            )
    for idx, node in enumerate(ln_nodes):
        tcPr.insert(idx, node)

    if fill_hex:
        tcPr.insert(4, parse_xml(f'<a:solidFill {nsdecls("a")}><a:srgbClr val="{fill_hex.lstrip("#").upper()}"/></a:solidFill>'))
    else:
        tcPr.insert(4, parse_xml(f'<a:noFill {nsdecls("a")}/>'))


def _add_light_chrome(
    slide,
    theme: ThemeConfig,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    footnote: str = "",
) -> float:
    """
    Render clean editorial/Swiss header + single main title. Returns content start Y.
    By default (`theme.show_chrome=False`), suppresses AI boilerplate chrome:
    zero top-left section eyebrow, zero corner page-number badge, and zero bottom footer bar.
    """
    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx

    if theme.show_chrome:
        add_rect(slide, mx, 0.44, 0.09, 0.09, fill=theme.accent, name="页眉锚点色块")
        _, tf_e = _textbox(slide, mx + 0.18, 0.38, 7.6, 0.24, name="章节眉标")
        pe = _para(tf_e.paragraphs[0], line_spacing=1.0)
        r1 = add_run(pe, f"{part_tag}  ", theme.font_num, 9.8, rgb(theme.accent), bold=True)
        _set_letter_spacing(r1, 80)
        add_run(pe, f"|  {part_sub}", theme.font_body, 9.5, rgb(theme.ink_muted))

        _, tf_p = _textbox(slide, SLIDE_W_IN - mx - 3.2, 0.38, 3.2, 0.24, name="页眉页码")
        pp = _para(tf_p.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.RIGHT)
        add_run(pp, f"{theme.brand_cn} · {theme.deck_title}   ", theme.font_body, 8.8, rgb(theme.ink_muted))
        add_run(pp, f"{page_idx:02d} / {total_pages:02d}", theme.font_num, 9.8, rgb(theme.ink_main), bold=True)

        add_hairline(slide, mx, 0.72, mx + cw, 0.72, theme.hairline, sw=0.5, name="页眉分割线")

        _, tf_t = _textbox(slide, mx, 0.84, cw, 0.62, name="结论主标题")
        pt = _para(tf_t.paragraphs[0], line_spacing=1.16)
        add_run(pt, title, theme.font_heading, 22.0, rgb(theme.ink_main), bold=True)

        add_hairline(slide, mx, 1.54, mx + cw, 1.54, theme.hairline, sw=0.75, name="标题底发丝线")
        add_hairline(slide, mx, 1.54, mx + 0.78, 1.54, theme.accent, sw=2.0, name="标题短强调线")

        add_hairline(slide, mx, 6.94, mx + cw, 6.94, theme.hairline, sw=0.5, name="页脚发丝线")
        if footnote:
            _, tf_fl = _textbox(slide, mx, 7.03, 8.2, 0.24, name="页脚数据口径")
            add_run(_para(tf_fl.paragraphs[0], line_spacing=1.0), footnote, theme.font_body, 8.2, rgb(theme.ink_muted))
        if theme.footer_right:
            _, tf_fr = _textbox(slide, SLIDE_W_IN - mx - 3.3, 7.03, 3.3, 0.24, name="页脚右标识")
            add_run(_para(tf_fr.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.RIGHT), theme.footer_right, theme.font_body, 8.2, rgb(theme.ink_muted))
        return 1.76

    # Default anti-AI clean header: single bold main title + subtle accent hairline, ZERO chrome clutter
    _, tf_t = _textbox(slide, mx, 0.52, cw, 0.68, name="页面主标题")
    pt = _para(tf_t.paragraphs[0], line_spacing=1.15)
    add_run(pt, title, theme.font_heading, 24.0, rgb(theme.ink_main), bold=True)

    add_hairline(slide, mx, 1.30, mx + cw, 1.30, theme.hairline, sw=0.75, name="标题底发丝线")
    add_hairline(slide, mx, 1.30, mx + 0.78, 1.30, theme.accent, sw=2.0, name="标题短强调线")

    if footnote:
        _, tf_fl = _textbox(slide, mx, 6.96, 8.8, 0.24, name="数据口径说明")
        add_run(_para(tf_fl.paragraphs[0], line_spacing=1.0), footnote, theme.font_body, 8.2, rgb(theme.ink_muted))
    return 1.56


def _add_picture_aspect_fit(slide, img_path: Path, left: float, top: float, max_w: float, max_h: float, name: str):
    """Place PNG/JPG strictly preserving aspect ratio without distortion."""
    with Image.open(img_path) as im:
        iw, ih = im.size
    ratio = iw / ih
    if max_w / max_h > ratio:
        h = max_h
        w = h * ratio
    else:
        w = max_w
        h = w / ratio
    x = left + (max_w - w) / 2.0
    y = top + (max_h - h) / 2.0
    pic = slide.shapes.add_picture(str(img_path), Inches(x), Inches(y), width=Inches(w), height=Inches(h))
    pic.name = name
    return pic, (x, y, w, h)


# ---------------------------------------------------------------------------
# 6 Battle-Tested Zero-AI High-Craft Slide Components
# ---------------------------------------------------------------------------

def slide_cover_editorial_split(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    eyebrow: str,
    title_line1: str,
    title_line2: str,
    subtitle: str,
    lead_lines: Sequence[str],
    metrics: Sequence[tuple[str, str, str]],
    bottom_meta: str,
    bg_image: str | Path | None = None,
    hero_image: str | Path | None = None,
    hero_caption: str = "",
    speaker_notes: str = "",
):
    """
    Layout 01: Dark high-craft split cover (left 48% pure safe zone + right static hero visual).
    Zero embedded MP4; 100% static crisp PNG/JPG background support.
    """
    slide = new_clean_slide(prs, layout_idx=0)
    set_slide_bg(slide, theme.dark_bg)

    if bg_image and Path(bg_image).exists():
        pic_bg = slide.shapes.add_picture(str(bg_image), 0, 0, width=prs.slide_width, height=prs.slide_height)
        pic_bg.name = "封面静态底图"

    lx = theme.margin_x
    safe_r = 6.26

    # Top brand seal / accent badge (eyebrow suppressed by default for clean anti-AI cover)
    if theme.show_chrome:
        if theme.seal_char:
            badge = add_rect(slide, lx, 0.56, 0.34, 0.34, fill=theme.accent, name="!!品牌印章")
            tf_b = badge.text_frame
            tf_b.margin_left = tf_b.margin_right = tf_b.margin_top = tf_b.margin_bottom = 0
            tf_b.vertical_anchor = MSO_ANCHOR.MIDDLE
            add_run(_para(tf_b.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.CENTER),
                    theme.seal_char, theme.font_heading, 13.0, rgb(theme.light_text), bold=True)
            eye_x = lx + 0.48
        else:
            add_rect(slide, lx, 0.65, 0.12, 0.12, fill=theme.accent, name="!!品牌锚点块")
            eye_x = lx + 0.24

        if eyebrow:
            _, tf_eye = _textbox(slide, eye_x, 0.60, safe_r - eye_x, 0.26, name="封面眉标")
            r_e = add_run(_para(tf_eye.paragraphs[0], line_spacing=1.0), eyebrow, theme.font_mono, 9.8, rgb(theme.light_sub), bold=True)
            _set_letter_spacing(r_e, 110)

        add_hairline(slide, lx, 1.12, safe_r, 1.12, theme.hairline_dark, sw=0.75, name="封面顶部发丝线")
        add_hairline(slide, lx, 1.12, lx + 0.80, 1.12, theme.accent, sw=2.0, name="!!封面短强调线")
        title_y = 1.48
    else:
        add_hairline(slide, lx, 1.62, lx + 0.88, 1.62, theme.accent, sw=2.4, name="!!封面短强调线")
        title_y = 1.94

    # Main Title (clean, spacious, zero stacked subtitle/eyebrow by default)
    _, tf_h = _textbox(slide, lx, title_y, 5.52, 2.28, name="封面主标题")
    r_t1 = add_run(_para(tf_h.paragraphs[0], line_spacing=1.08), title_line1, theme.font_heading, 44.0, rgb(theme.light_text), bold=True)
    _set_letter_spacing(r_t1, 80)
    if title_line2:
        r_t2 = add_run(_para(tf_h.add_paragraph(), line_spacing=1.18, space_before_pt=12),
                       title_line2, theme.font_heading, 28.0, rgb(theme.light_text), bold=True)
        _set_letter_spacing(r_t2, 50)

    # Subtitle & lead lines only when explicitly enabled via show_chrome=True
    if theme.show_chrome and (subtitle or lead_lines):
        _, tf_sub = _textbox(slide, lx, 3.64, 5.48, 1.32, name="封面定位说明")
        if subtitle:
            add_run(_para(tf_sub.paragraphs[0], line_spacing=1.35), subtitle, theme.font_body, 13.0, rgb(theme.light_text), bold=False)
        for idx, line_txt in enumerate(lead_lines[:2]):
            add_run(_para(tf_sub.add_paragraph(), line_spacing=1.42, space_before_pt=10 if idx == 0 else 3),
                    line_txt, theme.font_body, 10.2, rgb(theme.light_sub))

    # Bottom 3-metric open hairline strip
    strip_y = 5.24
    add_hairline(slide, lx, strip_y, safe_r, strip_y, theme.hairline_dark, sw=0.75, name="封面指标顶线")
    n_met = min(3, len(metrics))
    if n_met:
        step = (safe_r - lx) / n_met
        for i, (num_txt, unit_txt, cap_txt) in enumerate(metrics[:3]):
            mx_i = lx + i * step
            if i > 0:
                add_hairline(slide, mx_i - 0.12, strip_y + 0.16, mx_i - 0.12, strip_y + 0.96, theme.hairline_dark, sw=0.5, name=f"封面指标竖线{i}")
            _, tf_m = _textbox(slide, mx_i, strip_y + 0.16, step - 0.20, 0.92, name=f"封面指标{i+1}")
            p1 = _para(tf_m.paragraphs[0], line_spacing=1.05)
            add_run(p1, num_txt, theme.font_num, 23.0, rgb(theme.light_text), bold=True)
            add_run(p1, unit_txt, theme.font_body, 10.0, rgb(theme.light_sub))
            add_run(_para(tf_m.add_paragraph(), line_spacing=1.2, space_before_pt=5), cap_txt, theme.font_body, 9.2, rgb(theme.light_muted))

    # Bottom baseline
    add_hairline(slide, lx, 6.50, safe_r, 6.50, theme.hairline_dark, sw=0.5, name="!!封面底栏发丝线")
    _, tf_bm = _textbox(slide, lx, 6.64, safe_r - lx, 0.28, name="封面底部纪年")
    add_run(_para(tf_bm.paragraphs[0], line_spacing=1.0), bottom_meta, theme.font_body, 9.5, rgb(theme.light_sub))

    # Right hero visual panel (x = 6.72..12.55, y = 0.56..6.50)
    if hero_image and Path(hero_image).exists():
        _, (hx, hy, hw, hh) = _add_picture_aspect_fit(slide, Path(hero_image), 6.72, 0.56, 5.83, 5.94, name="封面右侧主视觉")
        if hero_caption:
            _, tf_hc = _textbox(slide, hx, 6.64, hw, 0.28, name="封面图注")
            add_run(_para(tf_hc.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.RIGHT),
                    hero_caption, theme.font_body, 8.8, rgb(theme.light_muted))

    _set_notes(slide, speaker_notes)
    return slide


def slide_kpi_ledger(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    kpis: Sequence[tuple[str, str, str, str, bool]],  # (label, big_num, unit, sub_note, highlight)
    table_title: str,
    table_sub: str,
    headers: Sequence[str],
    rows: Sequence[Sequence[str]],
    col_widths: Sequence[float],
    highlight_last_row: bool = True,
    bottom_notes: Sequence[tuple[str, str, str]] = (),  # (num, heading, body)
    footnote: str = "",
    speaker_notes: str = "",
):
    """
    Layout 02: Editorial open hairline KPI column (left) + native editable ledger Table & 2 notes (right).
    Zero rounded-rectangle cards.
    """
    slide = new_clean_slide(prs, layout_idx=1)
    set_slide_bg(slide, theme.light_bg)
    top_y = _add_light_chrome(slide, theme, part_tag, part_sub, title, page_idx, total_pages, footnote)

    mx = theme.margin_x
    left_w = 3.72
    sep_x = mx + left_w + 0.24
    right_x = sep_x + 0.26
    right_w = SLIDE_W_IN - mx - right_x

    # Vertical hairline divider
    add_hairline(slide, sep_x, top_y, sep_x, 6.66, theme.hairline, sw=0.75, name="左右中轴发丝线")

    # Left 3 giant Bahnschrift KPIs
    n_k = min(3, len(kpis))
    slot_h = (6.66 - top_y) / max(1, n_k)
    for i, (lbl, num_s, unit_s, note_s, is_hi) in enumerate(kpis[:3]):
        ky = top_y + i * slot_h
        if i > 0:
            add_hairline(slide, mx, ky - 0.10, mx + left_w, ky - 0.10, theme.hairline, sw=0.5, name=f"指标分隔线{i}")
        _, tf_k = _textbox(slide, mx, ky, left_w, slot_h - 0.14, name=f"核心指标{i+1}")
        add_run(_para(tf_k.paragraphs[0], line_spacing=1.0), lbl, theme.font_body, 9.5,
                rgb(theme.accent if is_hi else theme.ink_muted), bold=is_hi)
        p_num = _para(tf_k.add_paragraph(), line_spacing=1.02, space_before_pt=5)
        add_run(p_num, num_s, theme.font_num, 38.0, rgb(theme.accent if is_hi else theme.ink_main), bold=True)
        if unit_s:
            add_run(p_num, f" {unit_s}", theme.font_body, 11.5, rgb(theme.accent if is_hi else theme.ink_sub), bold=is_hi)
        add_run(_para(tf_k.add_paragraph(), line_spacing=1.3, space_before_pt=4), note_s, theme.font_body, 9.2, rgb(theme.ink_sub))

    # Right top: Native PPT Table
    _, tf_tt = _textbox(slide, right_x, top_y, right_w * 0.58, 0.28, name="右侧表格标题")
    add_run(_para(tf_tt.paragraphs[0], line_spacing=1.0), table_title, theme.font_heading, 13.0, rgb(theme.ink_main), bold=True)
    if table_sub:
        _, tf_ts = _textbox(slide, right_x + right_w * 0.58, top_y + 0.03, right_w * 0.42, 0.24, name="右侧表格副注")
        add_run(_para(tf_ts.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.RIGHT), table_sub, theme.font_body, 8.8, rgb(theme.ink_muted))

    n_rows = 1 + len(rows)
    n_cols = len(headers)
    tbl_h = min(3.05, 0.40 + len(rows) * 0.46)
    tbl_sh = slide.shapes.add_table(n_rows, n_cols, Inches(right_x), Inches(top_y + 0.36), Inches(right_w), Inches(tbl_h))
    tbl_sh.name = "原生核心账本表格"
    tbl = tbl_sh.table
    _strip_table_preset(tbl)
    total_w = sum(col_widths)
    for c_i, cw_val in enumerate(col_widths):
        tbl.columns[c_i].width = Inches(right_w * (cw_val / total_w))

    # Header row
    for c_i, h_txt in enumerate(headers):
        cell = tbl.cell(0, c_i)
        _style_cell(cell, fill_hex=theme.table_head_bg, border_top=(theme.ink_main, 1.25), border_bottom=(theme.ink_main, 0.75))
        align = PP_ALIGN.RIGHT if c_i in (1, 2) and n_cols >= 4 else PP_ALIGN.LEFT
        add_run(_para(cell.text_frame.paragraphs[0], line_spacing=1.0, align=align), h_txt, theme.font_body, 9.2, rgb(theme.ink_main), bold=True)

    # Data rows
    for r_i, row_vals in enumerate(rows, start=1):
        is_last = highlight_last_row and (r_i == len(rows))
        fill_c = theme.accent_soft_bg if is_last else (theme.table_alt_bg if r_i % 2 == 0 else None)
        b_top = (theme.accent, 1.0) if is_last else None
        b_bot = (theme.ink_main, 1.25) if r_i == len(rows) else (theme.hairline, 0.5)
        for c_i, val in enumerate(row_vals):
            cell = tbl.cell(r_i, c_i)
            ml = 0.22 if (c_i == n_cols - 1 and n_cols >= 4) else 0.10
            _style_cell(cell, fill_hex=fill_c, border_top=b_top, border_bottom=b_bot, margins=(ml, 0.10, 0.06, 0.06))
            align = PP_ALIGN.RIGHT if c_i in (1, 2) and n_cols >= 4 else PP_ALIGN.LEFT
            color = rgb(theme.accent if (is_last and c_i in (0, 1, 2)) else (theme.ink_main if c_i == 0 else theme.ink_sub))
            add_run(_para(cell.text_frame.paragraphs[0], line_spacing=1.12, align=align),
                    str(val), theme.font_body, 9.2, color, bold=(is_last or c_i == 0))

    # Bottom 2 open editorial notes below table
    if bottom_notes:
        ny = top_y + 0.36 + tbl_h + 0.28
        n_b = min(2, len(bottom_notes))
        bw = (right_w - 0.34 * (n_b - 1)) / n_b
        for i, (b_num, b_head, b_body) in enumerate(bottom_notes[:2]):
            bx = right_x + i * (bw + 0.34)
            if i > 0:
                add_hairline(slide, bx - 0.17, ny, bx - 0.17, 6.62, theme.hairline, sw=0.5, name="底部注脚竖线")
            _, tf_n = _textbox(slide, bx, ny, bw, 6.66 - ny, name=f"经营拆解注脚{i+1}")
            p1 = _para(tf_n.paragraphs[0], line_spacing=1.15)
            add_run(p1, f"{b_num}  ", theme.font_num, 10.0, rgb(theme.accent), bold=True)
            add_run(p1, b_head, theme.font_body, 10.5, rgb(theme.ink_main), bold=True)
            add_run(_para(tf_n.add_paragraph(), line_spacing=1.42, space_before_pt=6), b_body, theme.font_body, 9.0, rgb(theme.ink_sub))

    _set_notes(slide, speaker_notes)
    return slide


def slide_native_chart_split(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    chart_title: str,
    chart_sub: str,
    categories: Sequence[str],
    values: Sequence[float],
    series_name: str = "指标数值",
    highlight_index: int | None = None,
    number_format: str = "0.0",
    right_big_num: str = "",
    right_big_unit: str = "",
    right_big_caption: str = "",
    insights: Sequence[tuple[str, str, str]] = (),  # (num, heading, desc)
    footnote: str = "",
    speaker_notes: str = "",
):
    """
    Layout 03: Native editable PPT Column Chart (left 62%) + big delta metric & 3 hairline insights (right 35%).
    Double-clickable Excel sheet inside PowerPoint; zero PNG fake charts.
    """
    slide = new_clean_slide(prs, layout_idx=2)
    set_slide_bg(slide, theme.light_bg)
    top_y = _add_light_chrome(slide, theme, part_tag, part_sub, title, page_idx, total_pages, footnote)

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx
    left_w = cw * 0.60
    sep_x = mx + left_w + 0.24
    right_x = sep_x + 0.26
    right_w = SLIDE_W_IN - mx - right_x

    add_hairline(slide, sep_x, top_y, sep_x, 6.66, theme.hairline, sw=0.75, name="图表页中轴发丝线")

    # Left chart heading
    _, tf_ct = _textbox(slide, mx, top_y, left_w * 0.58, 0.28, name="图表标题")
    add_run(_para(tf_ct.paragraphs[0], line_spacing=1.0), chart_title, theme.font_heading, 13.0, rgb(theme.ink_main), bold=True)
    if chart_sub:
        _, tf_cs = _textbox(slide, mx + left_w * 0.55, top_y + 0.03, left_w * 0.45, 0.24, name="图表副注")
        add_run(_para(tf_cs.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.RIGHT), chart_sub, theme.font_body, 8.8, rgb(theme.ink_muted))

    # Native Column Chart
    chart_data = CategoryChartData()
    chart_data.categories = list(categories)
    chart_data.add_series(series_name, list(values))
    chart_sh = slide.shapes.add_chart(
        XL_CHART_TYPE.COLUMN_CLUSTERED,
        Inches(mx), Inches(top_y + 0.36), Inches(left_w), Inches(4.42),
        chart_data,
    )
    chart_sh.name = "原生可编辑数据柱状图"
    chart = chart_sh.chart
    chart.has_title = False
    chart.has_legend = False

    # Strip outer chart frame border
    cs = chart._chartSpace
    spPr = cs.find(f"{{{A_NS}}}spPr")
    if spPr is None:
        spPr = parse_xml(f'<c:spPr xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" {nsdecls("a")}><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>')
        cs.append(spPr)

    val_ax = chart.value_axis
    val_ax.has_major_gridlines = True
    val_ax.has_minor_gridlines = False
    val_ax.major_tick_mark = XL_TICK_MARK.NONE
    val_ax.format.line.fill.background()
    val_ax.tick_labels.font.name = theme.font_num
    val_ax.tick_labels.font.size = Pt(9.5)
    val_ax.tick_labels.font.color.rgb = rgb(theme.ink_muted)
    val_ax.major_gridlines.format.line.color.rgb = rgb(theme.hairline)
    val_ax.major_gridlines.format.line.width = Pt(0.5)

    cat_ax = chart.category_axis
    cat_ax.major_tick_mark = XL_TICK_MARK.NONE
    cat_ax.format.line.color.rgb = rgb(theme.ink_main)
    cat_ax.format.line.width = Pt(0.75)
    cat_ax.tick_labels.font.name = theme.font_body
    cat_ax.tick_labels.font.size = Pt(10.0)
    cat_ax.tick_labels.font.bold = True
    cat_ax.tick_labels.font.color.rgb = rgb(theme.ink_main)

    plot = chart.plots[0]
    plot.gap_width = 90
    plot.has_data_labels = True
    dlabels = plot.data_labels
    dlabels.show_value = True
    dlabels.position = XL_LABEL_POSITION.OUTSIDE_END
    dlabels.number_format = number_format
    dlabels.font.name = theme.font_num
    dlabels.font.size = Pt(10.5)
    dlabels.font.bold = True
    dlabels.font.color.rgb = rgb(theme.ink_main)

    series = chart.series[0]
    for idx in range(len(values)):
        pt = series.points[idx]
        pt.format.fill.solid()
        pt.format.fill.fore_color.rgb = rgb(theme.accent if idx == highlight_index else theme.dark_bg)
        pt.format.line.fill.background()

    # Right side: Giant Delta KPI + 3 Hairline Insights
    cur_y = top_y
    if right_big_num:
        _, tf_b = _textbox(slide, right_x, cur_y, right_w, 1.24, name="右侧大数字结论")
        pb = _para(tf_b.paragraphs[0], line_spacing=1.0)
        add_run(pb, right_big_num, theme.font_num, 44.0, rgb(theme.accent), bold=True)
        if right_big_unit:
            add_run(pb, f" {right_big_unit}", theme.font_num, 18.0, rgb(theme.accent), bold=True)
        if right_big_caption:
            add_run(_para(tf_b.add_paragraph(), line_spacing=1.35, space_before_pt=6),
                    right_big_caption, theme.font_body, 10.0, rgb(theme.ink_main), bold=True)
        cur_y += 1.38

    n_ins = min(3, len(insights))
    if n_ins:
        slot = (6.66 - cur_y) / n_ins
        for i, (i_num, i_head, i_desc) in enumerate(insights[:3]):
            iy = cur_y + i * slot
            add_hairline(slide, right_x, iy, right_x + right_w, iy, theme.hairline, sw=0.5, name=f"动作分割线{i+1}")
            _, tf_i = _textbox(slide, right_x, iy + 0.14, right_w, slot - 0.18, name=f"业务拆解{i+1}")
            pi1 = _para(tf_i.paragraphs[0], line_spacing=1.15)
            add_run(pi1, f"{i_num}  ", theme.font_num, 10.5, rgb(theme.accent), bold=True)
            add_run(pi1, i_head, theme.font_body, 11.2, rgb(theme.ink_main), bold=True)
            add_run(_para(tf_i.add_paragraph(), line_spacing=1.42, space_before_pt=5), i_desc, theme.font_body, 9.2, rgb(theme.ink_sub))

    _set_notes(slide, speaker_notes)
    return slide


def slide_comparison_table(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    headers: Sequence[str],
    rows: Sequence[Sequence[str]],
    col_widths: Sequence[float],
    highlight_last_row: bool = True,
    bottom_takeaways: Sequence[tuple[str, str, str]] = (),  # (num, heading, body)
    footnote: str = "",
    speaker_notes: str = "",
):
    """
    Layout 04: Full-width Swiss native comparison Table + 2 bottom decision takeaways.
    """
    slide = new_clean_slide(prs, layout_idx=3)
    set_slide_bg(slide, theme.light_bg)
    top_y = _add_light_chrome(slide, theme, part_tag, part_sub, title, page_idx, total_pages, footnote)

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx
    tbl_h = 3.55 if bottom_takeaways else 4.80
    n_rows = 1 + len(rows)
    n_cols = len(headers)

    tbl_sh = slide.shapes.add_table(n_rows, n_cols, Inches(mx), Inches(top_y), Inches(cw), Inches(tbl_h))
    tbl_sh.name = "原生商业对比矩阵表"
    tbl = tbl_sh.table
    _strip_table_preset(tbl)
    total_w = sum(col_widths)
    for c_i, cw_val in enumerate(col_widths):
        tbl.columns[c_i].width = Inches(cw * (cw_val / total_w))

    for c_i, h_txt in enumerate(headers):
        cell = tbl.cell(0, c_i)
        _style_cell(cell, fill_hex=theme.table_head_bg, border_top=(theme.ink_main, 1.5), border_bottom=(theme.ink_main, 0.75))
        add_run(_para(cell.text_frame.paragraphs[0], line_spacing=1.0), h_txt, theme.font_body, 9.8, rgb(theme.ink_main), bold=True)

    for r_i, row_vals in enumerate(rows, start=1):
        is_last = highlight_last_row and (r_i == len(rows))
        fill_c = theme.accent_soft_bg if is_last else (theme.table_alt_bg if r_i % 2 == 0 else None)
        b_top = (theme.accent, 1.0) if is_last else None
        b_bot = (theme.ink_main, 1.5) if r_i == len(rows) else (theme.hairline, 0.5)
        for c_i, val in enumerate(row_vals):
            cell = tbl.cell(r_i, c_i)
            _style_cell(cell, fill_hex=fill_c, border_top=b_top, border_bottom=b_bot, margins=(0.12, 0.12, 0.06, 0.06))
            col_rgb = rgb(theme.accent if (is_last and c_i > 0) else (theme.ink_main if c_i == 0 else theme.ink_sub))
            add_run(_para(cell.text_frame.paragraphs[0], line_spacing=1.18), str(val), theme.font_body, 9.4, col_rgb, bold=(is_last or c_i == 0))

    if bottom_takeaways:
        ny = top_y + tbl_h + 0.28
        n_b = min(2, len(bottom_takeaways))
        bw = (cw - 0.50 * (n_b - 1)) / n_b
        for i, (b_num, b_head, b_body) in enumerate(bottom_takeaways[:2]):
            bx = mx + i * (bw + 0.50)
            if i > 0:
                add_hairline(slide, bx - 0.25, ny, bx - 0.25, 6.68, theme.hairline, sw=0.5, name="底部决策中线")
            _, tf_n = _textbox(slide, bx, ny, bw, 6.72 - ny, name=f"核心决策结论{i+1}")
            p1 = _para(tf_n.paragraphs[0], line_spacing=1.15)
            add_run(p1, f"{b_num}  ", theme.font_num, 10.5, rgb(theme.accent), bold=True)
            add_run(p1, b_head, theme.font_body, 11.0, rgb(theme.ink_main), bold=True)
            add_run(_para(tf_n.add_paragraph(), line_spacing=1.42, space_before_pt=5), b_body, theme.font_body, 9.3, rgb(theme.ink_sub))

    _set_notes(slide, speaker_notes)
    return slide


def slide_visual_and_specs(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    visual_image: str | Path,
    visual_caption: str,
    spec_headers: Sequence[str],
    spec_rows: Sequence[Sequence[str]],
    spec_col_widths: Sequence[float],
    bottom_kpis: Sequence[tuple[str, str, str]] = (),  # (big_num, unit, desc)
    footnote: str = "",
    speaker_notes: str = "",
):
    """
    Layout 05: Asymmetric left high-res photo/2x UI visual + right native specification Table & 2 bottom KPIs.
    """
    slide = new_clean_slide(prs, layout_idx=4)
    set_slide_bg(slide, theme.light_bg)
    top_y = _add_light_chrome(slide, theme, part_tag, part_sub, title, page_idx, total_pages, footnote)

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx
    left_w = cw * 0.44
    right_x = mx + left_w + 0.34
    right_w = SLIDE_W_IN - mx - right_x

    if Path(visual_image).exists():
        _add_picture_aspect_fit(slide, Path(visual_image), mx, top_y, left_w, 4.54, name="左侧主视觉或界面示意")
    if visual_caption:
        _, tf_vc = _textbox(slide, mx, top_y + 4.62, left_w, 0.28, name="左侧图注")
        add_run(_para(tf_vc.paragraphs[0], line_spacing=1.0), visual_caption, theme.font_body, 8.6, rgb(theme.ink_muted))

    tbl_h = 3.62 if bottom_kpis else 4.78
    tbl_sh = slide.shapes.add_table(1 + len(spec_rows), len(spec_headers), Inches(right_x), Inches(top_y), Inches(right_w), Inches(tbl_h))
    tbl_sh.name = "原生核心规格参数表"
    tbl = tbl_sh.table
    _strip_table_preset(tbl)
    total_w = sum(spec_col_widths)
    for c_i, cw_val in enumerate(spec_col_widths):
        tbl.columns[c_i].width = Inches(right_w * (cw_val / total_w))

    for c_i, h_txt in enumerate(spec_headers):
        cell = tbl.cell(0, c_i)
        _style_cell(cell, fill_hex=theme.table_head_bg, border_top=(theme.accent, 1.5), border_bottom=(theme.ink_main, 0.75))
        add_run(_para(cell.text_frame.paragraphs[0], line_spacing=1.0), h_txt, theme.font_body, 9.5, rgb(theme.ink_main), bold=True)

    for r_i, row_vals in enumerate(spec_rows, start=1):
        b_bot = (theme.ink_main, 1.25) if r_i == len(spec_rows) else (theme.hairline, 0.5)
        for c_i, val in enumerate(row_vals):
            cell = tbl.cell(r_i, c_i)
            _style_cell(cell, fill_hex=theme.table_alt_bg if r_i % 2 == 0 else None, border_bottom=b_bot)
            col = rgb(theme.ink_muted if c_i == 0 else (theme.ink_main if c_i == 1 else theme.ink_sub))
            add_run(_para(cell.text_frame.paragraphs[0], line_spacing=1.18), str(val), theme.font_body, 9.3, col, bold=(c_i == 1))

    if bottom_kpis:
        ky = top_y + tbl_h + 0.20
        add_hairline(slide, right_x, ky, right_x + right_w, ky, theme.hairline, sw=0.5, name="底部指标顶线")
        n_k = min(2, len(bottom_kpis))
        kw = right_w / n_k
        for i, (num_s, unit_s, desc_s) in enumerate(bottom_kpis[:2]):
            kx = right_x + i * kw
            if i > 0:
                add_hairline(slide, kx - 0.14, ky + 0.12, kx - 0.14, 6.66, theme.hairline, sw=0.5, name="底部指标竖线")
            _, tf_k = _textbox(slide, kx, ky + 0.12, kw - 0.22, 0.96, name=f"规格底线指标{i+1}")
            pk = _para(tf_k.paragraphs[0], line_spacing=1.0)
            add_run(pk, num_s, theme.font_num, 26.0, rgb(theme.accent if i == 1 else theme.ink_main), bold=True)
            add_run(pk, f" {unit_s}", theme.font_body, 10.5, rgb(theme.accent if i == 1 else theme.ink_main), bold=True)
            add_run(_para(tf_k.add_paragraph(), line_spacing=1.2, space_before_pt=4), desc_s, theme.font_body, 8.8, rgb(theme.ink_muted))

    _set_notes(slide, speaker_notes)
    return slide


def slide_timeline_closing(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    timeline_heading: str,
    timeline_sub: str,
    milestones: Sequence[tuple[str, str, str, str]],  # (span, duration, heading, desc)
    left_big_summary: str,
    left_subline: str,
    left_note: str,
    contact_heading: str,
    contact_lines: Sequence[str],
    bg_image: str | Path | None = None,
    enable_morph: bool = True,
    speaker_notes: str = "",
):
    """
    Layout 06: Dark high-craft closing slide with 4-step milestone timeline + Morph transition.
    Zero embedded MP4; high-contrast accent_on_dark for WCAG legibility.
    """
    slide = new_clean_slide(prs, layout_idx=5)
    set_slide_bg(slide, theme.dark_bg)
    if enable_morph:
        inject_morph_transition(slide, duration_ms=1000, option="byObject")

    if bg_image and Path(bg_image).exists():
        pic_bg = slide.shapes.add_picture(str(bg_image), 0, 0, width=prs.slide_width, height=prs.slide_height)
        pic_bg.name = "收尾静态底图"

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx

    # Top header (clean single-title by default; chrome opt-in via theme.show_chrome)
    if theme.show_chrome:
        if theme.seal_char:
            badge = add_rect(slide, mx, 0.40, 0.32, 0.32, fill=theme.accent, name="!!品牌印章")
            tf_b = badge.text_frame
            tf_b.margin_left = tf_b.margin_right = tf_b.margin_top = tf_b.margin_bottom = 0
            tf_b.vertical_anchor = MSO_ANCHOR.MIDDLE
            add_run(_para(tf_b.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.CENTER),
                    theme.seal_char, theme.font_heading, 12.0, rgb(theme.light_text), bold=True)
            ex = mx + 0.44
        else:
            add_rect(slide, mx, 0.46, 0.10, 0.10, fill=theme.accent, name="!!品牌锚点块")
            ex = mx + 0.20

        _, tf_e = _textbox(slide, ex, 0.42, 7.2, 0.24, name="收尾眉标")
        pe = _para(tf_e.paragraphs[0], line_spacing=1.0)
        add_run(pe, f"{part_tag}  ", theme.font_num, 10.0, rgb(theme.accent_on_dark), bold=True)
        add_run(pe, f"|  {part_sub}", theme.font_body, 9.8, rgb(theme.light_sub))

        _, tf_pg = _textbox(slide, SLIDE_W_IN - mx - 2.6, 0.42, 2.6, 0.24, name="收尾页码")
        pp = _para(tf_pg.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.RIGHT)
        add_run(pp, f"{theme.brand_cn}   ", theme.font_body, 9.0, rgb(theme.light_muted))
        add_run(pp, f"{page_idx:02d} / {total_pages:02d}", theme.font_num, 10.0, rgb(theme.light_text), bold=True)

        add_hairline(slide, mx, 0.78, mx + cw, 0.78, theme.hairline_dark, sw=0.75, name="收尾页眉线")

        _, tf_t = _textbox(slide, mx, 0.92, cw, 0.64, name="收尾主标题")
        add_run(_para(tf_t.paragraphs[0], line_spacing=1.18), title, theme.font_heading, 22.5, rgb(theme.light_text), bold=True)

        add_hairline(slide, mx, 1.64, mx + cw, 1.64, theme.hairline_dark, sw=0.75, name="收尾标题底线")
        add_hairline(slide, mx, 1.64, mx + 0.80, 1.64, theme.accent, sw=2.0, name="!!封面短强调线")
    else:
        _, tf_t = _textbox(slide, mx, 0.56, cw, 0.68, name="收尾主标题")
        add_run(_para(tf_t.paragraphs[0], line_spacing=1.15), title, theme.font_heading, 24.0, rgb(theme.light_text), bold=True)

        add_hairline(slide, mx, 1.36, mx + cw, 1.36, theme.hairline_dark, sw=0.75, name="收尾标题底线")
        add_hairline(slide, mx, 1.36, mx + 0.80, 1.36, theme.accent, sw=2.0, name="!!封面短强调线")

    # Timeline header
    _, tf_tl = _textbox(slide, mx, 1.88, 5.5, 0.28, name="时间轴标题")
    add_run(_para(tf_tl.paragraphs[0], line_spacing=1.0), timeline_heading, theme.font_heading, 13.0, rgb(theme.light_text), bold=True)
    _, tf_tr = _textbox(slide, SLIDE_W_IN - mx - 4.4, 1.91, 4.4, 0.24, name="时间轴副注")
    add_run(_para(tf_tr.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.RIGHT), timeline_sub, theme.font_body, 9.2, rgb(theme.light_muted))

    axis_y = 2.64
    add_hairline(slide, mx, axis_y, mx + cw, axis_y, theme.hairline_dark, sw=1.0, name="里程碑横向主轴")

    n_ms = min(4, len(milestones))
    col_step = cw / max(1, n_ms)
    for idx, (span, dur, m_head, m_desc) in enumerate(milestones[:4]):
        ms_x = mx + idx * col_step
        ms_w = col_step - 0.26
        _, tf_d = _textbox(slide, ms_x, 2.28, ms_w, 0.26, name=f"节点周期{idx+1}")
        pd = _para(tf_d.paragraphs[0], line_spacing=1.0)
        add_run(pd, span, theme.font_num, 12.2, rgb(theme.accent_on_dark if idx == n_ms - 1 else theme.light_text), bold=True)
        if dur:
            add_run(pd, f"  ({dur})", theme.font_body, 9.0, rgb(theme.light_muted))
        add_rect(slide, ms_x, axis_y - 0.055, 0.11, 0.11, fill=theme.accent, name=f"时间轴方点{idx+1}")
        _, tf_m = _textbox(slide, ms_x, axis_y + 0.22, ms_w, 1.40, name=f"里程碑描述{idx+1}")
        add_run(_para(tf_m.paragraphs[0], line_spacing=1.2), m_head, theme.font_heading, 11.8, rgb(theme.light_text), bold=True)
        add_run(_para(tf_m.add_paragraph(), line_spacing=1.42, space_before_pt=7), m_desc, theme.font_body, 9.2, rgb(theme.light_sub))

    # Lower split: Left highlight + Right contact box
    lower_y = 4.52
    add_hairline(slide, mx, lower_y, mx + cw, lower_y, theme.hairline_dark, sw=0.75, name="收尾下栏顶线")
    split_x = 7.42
    add_hairline(slide, split_x, lower_y + 0.18, split_x, 6.34, theme.hairline_dark, sw=0.5, name="收尾下栏中线")

    _, tf_ls = _textbox(slide, mx, lower_y + 0.20, 6.35, 1.66, name="收尾核心诉求")
    add_run(_para(tf_ls.paragraphs[0], line_spacing=1.05), left_big_summary, theme.font_num, 36.0, rgb(theme.accent_on_dark), bold=True)
    add_run(_para(tf_ls.add_paragraph(), line_spacing=1.25, space_before_pt=8), left_subline, theme.font_heading, 12.5, rgb(theme.light_text), bold=True)
    add_run(_para(tf_ls.add_paragraph(), line_spacing=1.35, space_before_pt=6), left_note, theme.font_body, 9.4, rgb(theme.light_muted))

    _, tf_ct = _textbox(slide, split_x + 0.34, lower_y + 0.22, SLIDE_W_IN - mx - split_x - 0.34, 1.64, name="收尾对接信息")
    add_run(_para(tf_ct.paragraphs[0], line_spacing=1.1), contact_heading, theme.font_heading, 13.0, rgb(theme.light_text), bold=True)
    for idx, cline in enumerate(contact_lines[:4]):
        add_run(_para(tf_ct.add_paragraph(), line_spacing=1.45, space_before_pt=8 if idx == 0 else 4),
                cline, theme.font_body, 9.6, rgb(theme.light_sub))

    # Bottom footer (suppressed by default for clean anti-AI canvas)
    if theme.show_chrome:
        add_hairline(slide, mx, 6.72, mx + cw, 6.72, theme.hairline_dark, sw=0.5, name="!!封面底栏发丝线")
        _, tf_fl = _textbox(slide, mx, 6.84, 7.5, 0.24, name="收尾左下标识")
        add_run(_para(tf_fl.paragraphs[0], line_spacing=1.0), f"{theme.brand_cn}  ·  {theme.deck_title}", theme.font_body, 8.6, rgb(theme.light_muted))
        if theme.footer_right:
            _, tf_fr = _textbox(slide, SLIDE_W_IN - mx - 3.6, 6.84, 3.6, 0.24, name="收尾右下标识")
            add_run(_para(tf_fr.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.RIGHT), theme.footer_right, theme.font_body, 8.6, rgb(theme.light_muted))

    _set_notes(slide, speaker_notes)
    return slide


# ---------------------------------------------------------------------------
# 9 Additional High-Frequency Commercial Layouts (v2.0: Total 15 Layouts)
# ---------------------------------------------------------------------------

def slide_section_divider(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    section_num: str,
    section_en: str,
    title: str,
    subtitle: str,
    agenda_items: Sequence[tuple[str, str]],
    active_index: int = 0,
    dark_mode: bool = True,
    bg_image: str | Path | None = None,
    speaker_notes: str = "",
):
    """Layout 07: High-craft Section Divider / Chapter Interlude."""
    slide = new_clean_slide(prs, layout_idx=0)
    bg_c = theme.dark_bg if dark_mode else theme.light_bg
    txt_main = theme.light_text if dark_mode else theme.ink_main
    txt_sub = theme.light_sub if dark_mode else theme.ink_sub
    txt_muted = theme.light_muted if dark_mode else theme.ink_muted
    acc = theme.accent_on_dark if dark_mode else theme.accent
    hl = theme.hairline_dark if dark_mode else theme.hairline

    set_slide_bg(slide, bg_c)
    if bg_image and Path(bg_image).exists():
        pic_bg = slide.shapes.add_picture(str(bg_image), 0, 0, width=prs.slide_width, height=prs.slide_height)
        pic_bg.name = "章节幕封静态底图"

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx

    if theme.show_chrome:
        add_rect(slide, mx, 0.56, 0.10, 0.10, fill=theme.accent, name="章节锚点色块")
        _, tf_top = _textbox(slide, mx + 0.22, 0.51, 6.2, 0.24, name="章节顶部标识")
        rt = add_run(_para(tf_top.paragraphs[0], line_spacing=1.0), f"{theme.brand_en}  ·  {section_en}", theme.font_mono, 9.5, rgb(txt_muted), bold=True)
        _set_letter_spacing(rt, 90)
        add_hairline(slide, mx, 0.90, mx + cw, 0.90, hl, sw=0.5, name="章节顶线")

    _, tf_num = _textbox(slide, mx, 1.56, 3.2, 1.85, name="章节大号编号")
    add_run(_para(tf_num.paragraphs[0], line_spacing=0.95), section_num, theme.font_num, 96.0, rgb(acc), bold=True)

    add_hairline(slide, mx, 3.58, mx + 0.95, 3.58, acc, sw=2.25, name="章节短强调线")

    _, tf_t = _textbox(slide, mx, 3.84, 6.30, 1.48, name="章节大标题")
    add_run(_para(tf_t.paragraphs[0], line_spacing=1.15), title, theme.font_heading, 34.0, rgb(txt_main), bold=True)

    if theme.show_chrome and subtitle:
        _, tf_s = _textbox(slide, mx, 5.26, 6.15, 1.15, name="章节导语")
        add_run(_para(tf_s.paragraphs[0], line_spacing=1.45), subtitle, theme.font_body, 11.5, rgb(txt_sub))

    split_x = 7.45
    add_hairline(slide, split_x, 1.40, split_x, 6.38, hl, sw=0.75, name="章节左右中轴线")

    rx = split_x + 0.42
    rw = SLIDE_W_IN - mx - rx
    _, tf_ah = _textbox(slide, rx, 1.42, rw, 0.28, name="目录导航标题")
    r_ah = add_run(_para(tf_ah.paragraphs[0], line_spacing=1.0), "章节目录", theme.font_body, 10.5, rgb(txt_muted), bold=True)
    _set_letter_spacing(r_ah, 80)

    n_ag = min(6, len(agenda_items))
    if n_ag:
        step = min(0.84, 4.45 / n_ag)
        for i, (a_num, a_lbl) in enumerate(agenda_items[:6]):
            ay = 1.92 + i * step
            is_act = (i == active_index)
            add_hairline(slide, rx, ay, rx + rw, ay, acc if is_act else hl, sw=1.5 if is_act else 0.5, name=f"目录分隔线{i+1}")
            _, tf_ai = _textbox(slide, rx, ay + 0.14, rw, step - 0.18, name=f"目录项{i+1}")
            pa = _para(tf_ai.paragraphs[0], line_spacing=1.15)
            add_run(pa, f"{a_num}   ", theme.font_num, 13.0 if is_act else 11.0, rgb(acc if is_act else txt_muted), bold=True)
            add_run(pa, a_lbl, theme.font_heading if is_act else theme.font_body, 13.5 if is_act else 11.0,
                    rgb(txt_main if is_act else txt_muted), bold=is_act)

    if theme.show_chrome:
        add_hairline(slide, mx, 6.78, mx + cw, 6.78, hl, sw=0.5, name="章节底线")
        _, tf_f = _textbox(slide, mx, 6.90, cw, 0.24, name="章节页脚")
        add_run(_para(tf_f.paragraphs[0], line_spacing=1.0), f"{theme.brand_cn}  ·  {theme.deck_title}", theme.font_body, 8.6, rgb(txt_muted))

    _set_notes(slide, speaker_notes)
    return slide


def slide_three_pillars(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    pillars: Sequence[dict[str, Any]],
    bottom_banner: str = "",
    footnote: str = "",
    speaker_notes: str = "",
):
    """Layout 08: 3-Column Open Hairline Strategic Pillars with optional recolored cloud vector icons."""
    slide = new_clean_slide(prs, layout_idx=1)
    set_slide_bg(slide, theme.light_bg)
    top_y = _add_light_chrome(slide, theme, part_tag, part_sub, title, page_idx, total_pages, footnote)

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx
    n = min(3, max(1, len(pillars)))
    gap = 0.42
    col_w = (cw - gap * (n - 1)) / n
    bot_limit = 5.96 if bottom_banner else 6.66

    for idx, p in enumerate(pillars[:3]):
        cx = mx + idx * (col_w + gap)
        if idx > 0:
            add_hairline(slide, cx - gap / 2.0, top_y, cx - gap / 2.0, bot_limit, theme.hairline, sw=0.5, name=f"支柱竖线{idx}")

        add_hairline(slide, cx, top_y, cx + col_w, top_y, theme.hairline, sw=0.75, name=f"支柱顶发丝线{idx+1}")
        add_hairline(slide, cx, top_y, cx + 0.85, top_y, theme.accent, sw=2.5, name=f"支柱短色条{idx+1}")

        icon_q = p.get("icon", "")
        hx = cx
        if icon_q:
            ic = _add_cloud_icon(slide, icon_q, cx, top_y + 0.18, size_in=0.32, color_hex=theme.accent, name=f"支柱图标{idx+1}")
            if ic is not None:
                hx = cx + 0.44

        _, tf_num = _textbox(slide, hx, top_y + 0.19, col_w - (hx - cx), 0.30, name=f"支柱编号{idx+1}")
        pn = _para(tf_num.paragraphs[0], line_spacing=1.0)
        add_run(pn, f"PILLAR {p.get('num', f'{idx+1:02d}')}", theme.font_num, 10.5, rgb(theme.accent), bold=True)

        _, tf_h = _textbox(slide, cx, top_y + 0.60, col_w, 0.56, name=f"支柱标题{idx+1}")
        add_run(_para(tf_h.paragraphs[0], line_spacing=1.18), p.get("heading", ""), theme.font_heading, 15.0, rgb(theme.ink_main), bold=True)

        cur_y = top_y + 1.24
        if p.get("metric"):
            _, tf_m = _textbox(slide, cx, cur_y, col_w, 0.72, name=f"支柱量化指标{idx+1}")
            pm = _para(tf_m.paragraphs[0], line_spacing=1.0)
            add_run(pm, str(p["metric"]), theme.font_num, 30.0, rgb(theme.accent if idx == 0 else theme.ink_main), bold=True)
            if p.get("metric_unit"):
                add_run(pm, f"  {p['metric_unit']}", theme.font_body, 10.0, rgb(theme.ink_muted))
            cur_y += 0.78

        add_hairline(slide, cx, cur_y, cx + col_w, cur_y, theme.hairline, sw=0.5, name=f"支柱中分线{idx+1}")
        cur_y += 0.16

        _, tf_b = _textbox(slide, cx, cur_y, col_w, bot_limit - cur_y, name=f"支柱正文{idx+1}")
        first = True
        if p.get("summary"):
            add_run(_para(tf_b.paragraphs[0], line_spacing=1.38), p["summary"], theme.font_body, 9.8, rgb(theme.ink_main), bold=True)
            first = False
        for b_txt in p.get("bullets", [])[:3]:
            para = tf_b.paragraphs[0] if first else tf_b.add_paragraph()
            first = False
            pb = _para(para, line_spacing=1.42, space_before_pt=7)
            add_run(pb, "▪  ", theme.font_num, 9.0, rgb(theme.accent), bold=True)
            add_run(pb, b_txt, theme.font_body, 9.3, rgb(theme.ink_sub))

    if bottom_banner:
        add_rect(slide, mx, 6.14, cw, 0.56, fill=theme.accent_soft_bg, name="底部定调色带")
        add_rect(slide, mx, 6.14, 0.08, 0.56, fill=theme.accent, name="底部定调左色条")
        _, tf_bb = _textbox(slide, mx + 0.24, 6.18, cw - 0.40, 0.48, name="底部定调结论", valign=MSO_ANCHOR.MIDDLE)
        add_run(_para(tf_bb.paragraphs[0], line_spacing=1.2), bottom_banner, theme.font_body, 10.2, rgb(theme.ink_main), bold=True)

    _set_notes(slide, speaker_notes)
    return slide


def slide_versus_pk(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    left_badge: str,
    left_heading: str,
    left_items: Sequence[tuple[str, str]],
    right_badge: str,
    right_heading: str,
    right_items: Sequence[tuple[str, str]],
    bottom_delta: tuple[str, str] | None = None,
    footnote: str = "",
    speaker_notes: str = "",
):
    """Layout 09: Left (Status Quo / Pain) vs Right (New Solution / Lift) PK Comparison."""
    slide = new_clean_slide(prs, layout_idx=3)
    set_slide_bg(slide, theme.light_bg)
    top_y = _add_light_chrome(slide, theme, part_tag, part_sub, title, page_idx, total_pages, footnote)

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx
    gap = 0.46
    col_w = (cw - gap) / 2.0
    rx = mx + col_w + gap
    panel_h = 4.18 if bottom_delta else 4.86

    add_rect(slide, mx, top_y, col_w, 0.54, fill=theme.table_head_bg, name="旧方案顶栏")
    add_hairline(slide, mx, top_y, mx + col_w, top_y, theme.ink_muted, sw=1.5, name="旧方案顶线")
    _, tf_lh = _textbox(slide, mx + 0.16, top_y + 0.06, col_w - 0.32, 0.42, name="旧方案标题", valign=MSO_ANCHOR.MIDDLE)
    pl = _para(tf_lh.paragraphs[0], line_spacing=1.0)
    add_run(pl, f"{left_badge}  |  ", theme.font_num, 9.5, rgb(theme.ink_muted), bold=True)
    add_run(pl, left_heading, theme.font_heading, 12.5, rgb(theme.ink_sub), bold=True)

    add_rect(slide, rx, top_y, col_w, 0.54, fill=theme.dark_bg, name="新方案顶栏")
    add_hairline(slide, rx, top_y, rx + col_w, top_y, theme.accent, sw=2.0, name="新方案顶强调线")
    _, tf_rh = _textbox(slide, rx + 0.16, top_y + 0.06, col_w - 0.32, 0.42, name="新方案标题", valign=MSO_ANCHOR.MIDDLE)
    pr = _para(tf_rh.paragraphs[0], line_spacing=1.0)
    add_run(pr, f"{right_badge}  |  ", theme.font_num, 9.5, rgb(theme.accent_on_dark), bold=True)
    add_run(pr, right_heading, theme.font_heading, 12.5, rgb(theme.light_text), bold=True)

    mid_x = mx + col_w + gap / 2.0
    add_hairline(slide, mid_x, top_y + 0.54, mid_x, top_y + panel_h, theme.hairline, sw=0.75, name="对照中轴竖线")
    vs_box = add_rect(slide, mid_x - 0.17, top_y + 0.10, 0.34, 0.34, fill=theme.accent, name="VS标识块")
    vs_tf = vs_box.text_frame
    vs_tf.margin_left = vs_tf.margin_right = vs_tf.margin_top = vs_tf.margin_bottom = 0
    vs_tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    add_run(_para(vs_tf.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.CENTER), "VS", theme.font_num, 10.0, rgb(theme.light_text), bold=True)

    n_rows = min(4, max(len(left_items), len(right_items)))
    row_h = (panel_h - 0.64) / max(1, n_rows)
    for i in range(n_rows):
        ry = top_y + 0.64 + i * row_h
        if i > 0:
            add_hairline(slide, mx, ry, mx + col_w, ry, theme.hairline, sw=0.5, name=f"左对照横线{i}")
            add_hairline(slide, rx, ry, rx + col_w, ry, theme.hairline, sw=0.5, name=f"右对照横线{i}")
        if i < len(left_items):
            ldim, ldesc = left_items[i]
            _, tf_li = _textbox(slide, mx + 0.12, ry + 0.10, col_w - 0.22, row_h - 0.16, name=f"旧痛点{i+1}")
            p1 = _para(tf_li.paragraphs[0], line_spacing=1.12)
            add_run(p1, "×  ", theme.font_num, 10.5, rgb(theme.ink_muted), bold=True)
            add_run(p1, ldim, theme.font_body, 10.5, rgb(theme.ink_sub), bold=True)
            add_run(_para(tf_li.add_paragraph(), line_spacing=1.35, space_before_pt=4), ldesc, theme.font_body, 9.2, rgb(theme.ink_muted))
        if i < len(right_items):
            rdim, rdesc = right_items[i]
            add_rect(slide, rx, ry + 0.12, 0.04, row_h - 0.26, fill=theme.accent, name=f"新方案左竖条{i+1}")
            _, tf_ri = _textbox(slide, rx + 0.16, ry + 0.10, col_w - 0.22, row_h - 0.16, name=f"新解法{i+1}")
            p2 = _para(tf_ri.paragraphs[0], line_spacing=1.12)
            add_run(p2, "✓  ", theme.font_num, 10.5, rgb(theme.accent), bold=True)
            add_run(p2, rdim, theme.font_body, 10.5, rgb(theme.ink_main), bold=True)
            add_run(_para(tf_ri.add_paragraph(), line_spacing=1.35, space_before_pt=4), rdesc, theme.font_body, 9.2, rgb(theme.ink_sub))

    if bottom_delta:
        by = top_y + panel_h + 0.16
        add_rect(slide, mx, by, cw, 0.62, fill=theme.accent_soft_bg, name="底部收益色带")
        add_rect(slide, mx, by, 0.10, 0.62, fill=theme.accent, name="底部收益锚条")
        _, tf_bd = _textbox(slide, mx + 0.26, by + 0.06, cw - 0.42, 0.50, name="底部收益跃升", valign=MSO_ANCHOR.MIDDLE)
        pbd = _para(tf_bd.paragraphs[0], line_spacing=1.15)
        add_run(pbd, f"{bottom_delta[0]}   ", theme.font_num, 14.5, rgb(theme.accent), bold=True)
        add_run(pbd, bottom_delta[1], theme.font_body, 10.2, rgb(theme.ink_main), bold=True)

    _set_notes(slide, speaker_notes)
    return slide


def slide_process_flow(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    steps: Sequence[dict[str, Any]],
    summary_bar: str = "",
    footnote: str = "",
    speaker_notes: str = "",
):
    """Layout 10: 4 or 5-Step Horizontal Commercial Workflow / Delivery Pipeline."""
    slide = new_clean_slide(prs, layout_idx=4)
    set_slide_bg(slide, theme.light_bg)
    top_y = _add_light_chrome(slide, theme, part_tag, part_sub, title, page_idx, total_pages, footnote)

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx
    n = min(5, max(3, len(steps)))
    gap = 0.24
    step_w = (cw - gap * (n - 1)) / n

    spine_y = top_y + 0.56
    add_hairline(slide, mx, spine_y, mx + cw, spine_y, theme.hairline, sw=1.25, name="流程横向主轴")
    body_bot = 5.92 if summary_bar else 6.62

    for i, st in enumerate(steps[:5]):
        sx = mx + i * (step_w + gap)
        is_last = (i == n - 1)

        badge_fill = theme.accent if is_last else theme.dark_bg
        b_sh = add_rect(slide, sx, top_y + 0.24, 0.64, 0.34, fill=badge_fill, name=f"步骤号块{i+1}")
        btf = b_sh.text_frame
        btf.margin_left = btf.margin_right = btf.margin_top = btf.margin_bottom = 0
        btf.vertical_anchor = MSO_ANCHOR.MIDDLE
        add_run(_para(btf.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.CENTER),
                st.get("num", f"{i+1:02d}"), theme.font_num, 11.5, rgb(theme.light_text), bold=True)

        if st.get("duration"):
            _, tf_du = _textbox(slide, sx + 0.72, top_y + 0.28, step_w - 0.74, 0.26, name=f"步骤周期{i+1}")
            add_run(_para(tf_du.paragraphs[0], line_spacing=1.0), st["duration"], theme.font_num, 9.2, rgb(theme.ink_muted), bold=True)

        if not is_last:
            _, tf_ar = _textbox(slide, sx + step_w + 0.01, spine_y - 0.16, gap - 0.02, 0.30, name=f"流程箭头{i+1}", word_wrap=False)
            add_run(_para(tf_ar.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.CENTER), "›", theme.font_num, 15.0, rgb(theme.accent), bold=True)

        cy = spine_y + 0.22
        if st.get("icon"):
            ic = _add_cloud_icon(slide, st["icon"], sx, cy, size_in=0.32, color_hex=theme.accent if is_last else theme.dark_bg, name=f"步骤图标{i+1}")
            if ic is not None:
                cy += 0.44

        _, tf_st = _textbox(slide, sx, cy, step_w, body_bot - cy - 0.78, name=f"步骤内容{i+1}")
        add_run(_para(tf_st.paragraphs[0], line_spacing=1.18), st.get("stage", ""), theme.font_heading, 13.0, rgb(theme.ink_main), bold=True)
        add_run(_para(tf_st.add_paragraph(), line_spacing=1.42, space_before_pt=8), st.get("desc", ""), theme.font_body, 9.2, rgb(theme.ink_sub))

        if st.get("deliverable"):
            dy = body_bot - 0.68
            add_rect(slide, sx, dy, step_w, 0.62, fill=theme.accent_soft_bg if is_last else theme.table_head_bg, name=f"交付物底条{i+1}")
            add_hairline(slide, sx, dy, sx + step_w, dy, theme.accent if is_last else theme.ink_muted, sw=1.25, name=f"交付物顶线{i+1}")
            _, tf_dv = _textbox(slide, sx + 0.10, dy + 0.06, step_w - 0.20, 0.50, name=f"交付物文案{i+1}", valign=MSO_ANCHOR.MIDDLE)
            add_run(_para(tf_dv.paragraphs[0], line_spacing=1.22), st["deliverable"], theme.font_body, 8.6,
                    rgb(theme.accent if is_last else theme.ink_main), bold=True)

    if summary_bar:
        add_hairline(slide, mx, 6.08, mx + cw, 6.08, theme.hairline, sw=0.5, name="流程总结顶线")
        _, tf_sb = _textbox(slide, mx, 6.18, cw, 0.50, name="流程总控说明", valign=MSO_ANCHOR.MIDDLE)
        add_run(_para(tf_sb.paragraphs[0], line_spacing=1.25), summary_bar, theme.font_body, 9.8, rgb(theme.ink_main), bold=True)

    _set_notes(slide, speaker_notes)
    return slide


def slide_quadrant_matrix(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    x_axis_left: str,
    x_axis_right: str,
    y_axis_top: str,
    y_axis_bottom: str,
    quadrants: Sequence[dict[str, Any]],
    footnote: str = "",
    speaker_notes: str = "",
):
    """Layout 11: 2x2 Strategic Quadrant / SWOT / Priority Matrix with Hairline Cross Axes."""
    slide = new_clean_slide(prs, layout_idx=3)
    set_slide_bg(slide, theme.light_bg)
    top_y = _add_light_chrome(slide, theme, part_tag, part_sub, title, page_idx, total_pages, footnote)

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx
    gx0 = mx + 0.54
    gx1 = mx + cw - 0.12
    gy0 = top_y + 0.30
    gy1 = 6.46
    mid_x = (gx0 + gx1) / 2.0
    mid_y = (gy0 + gy1) / 2.0

    _, tf_yt = _textbox(slide, mid_x - 1.8, top_y - 0.02, 3.6, 0.26, name="纵轴顶标")
    add_run(_para(tf_yt.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.CENTER), f"▲  {y_axis_top}", theme.font_body, 9.0, rgb(theme.accent), bold=True)
    _, tf_yb = _textbox(slide, mid_x - 1.8, gy1 + 0.06, 3.6, 0.24, name="纵轴底标")
    add_run(_para(tf_yb.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.CENTER), f"▼  {y_axis_bottom}", theme.font_body, 8.8, rgb(theme.ink_muted))

    _, tf_xl = _textbox(slide, mx, mid_y - 0.14, 0.50, 0.28, name="横轴左标")
    add_run(_para(tf_xl.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.RIGHT), x_axis_left, theme.font_body, 8.6, rgb(theme.ink_muted), bold=True)
    _, tf_xr = _textbox(slide, gx1 - 2.6, gy0 - 0.26, 2.60, 0.24, name="横轴右标", word_wrap=False)
    add_run(_para(tf_xr.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.RIGHT), f"{x_axis_right}  ▸", theme.font_body, 8.8, rgb(theme.accent), bold=True)

    add_hairline(slide, gx0, gy0, gx1, gy0, theme.hairline, sw=0.5, name="矩阵上框线")
    add_hairline(slide, gx0, gy1, gx1, gy1, theme.hairline, sw=0.5, name="矩阵下框线")
    add_hairline(slide, gx0, gy0, gx0, gy1, theme.hairline, sw=0.5, name="矩阵左框线")
    add_hairline(slide, gx1, gy0, gx1, gy1, theme.hairline, sw=0.5, name="矩阵右框线")
    add_hairline(slide, mid_x, gy0, mid_x, gy1, theme.ink_main, sw=1.25, name="矩阵纵中轴")
    add_hairline(slide, gx0, mid_y, gx1, mid_y, theme.ink_main, sw=1.25, name="矩阵横中轴")

    coords = [
        (gx0, gy0, mid_x - gx0, mid_y - gy0),
        (mid_x, gy0, gx1 - mid_x, mid_y - gy0),
        (gx0, mid_y, mid_x - gx0, gy1 - mid_y),
        (mid_x, mid_y, gx1 - mid_x, gy1 - mid_y),
    ]
    for idx, q in enumerate(quadrants[:4]):
        qx, qy, qw, qh = coords[idx]
        is_hi = bool(q.get("highlight", False))
        pad = 0.22
        if is_hi:
            add_rect(slide, qx + 0.02, qy + 0.02, qw - 0.04, qh - 0.04, fill=theme.accent_soft_bg, name=f"象限高亮底{idx+1}")
            add_rect(slide, qx + 0.02, qy + 0.02, 0.07, qh - 0.04, fill=theme.accent, name=f"象限左色条{idx+1}")

        _, tf_q = _textbox(slide, qx + pad, qy + 0.16, qw - 2 * pad, qh - 0.30, name=f"象限内容{idx+1}")
        ptag = _para(tf_q.paragraphs[0], line_spacing=1.0)
        add_run(ptag, q.get("tag", f"Q{idx+1}"), theme.font_num, 9.5, rgb(theme.accent if is_hi else theme.ink_muted), bold=True)
        add_run(_para(tf_q.add_paragraph(), line_spacing=1.18, space_before_pt=5),
                q.get("heading", ""), theme.font_heading, 13.5, rgb(theme.ink_main), bold=True)
        add_run(_para(tf_q.add_paragraph(), line_spacing=1.38, space_before_pt=6),
                q.get("desc", ""), theme.font_body, 9.2, rgb(theme.ink_sub))
        if q.get("action"):
            add_run(_para(tf_q.add_paragraph(), line_spacing=1.2, space_before_pt=8),
                    q["action"], theme.font_body, 9.2, rgb(theme.accent if is_hi else theme.ink_main), bold=True)

    _set_notes(slide, speaker_notes)
    return slide


def slide_pricing_tiers(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    tiers: Sequence[dict[str, Any]],
    footnote: str = "",
    speaker_notes: str = "",
):
    """Layout 12: 3-Tier Commercial Pricing / Cooperation Package Matrix."""
    slide = new_clean_slide(prs, layout_idx=3)
    set_slide_bg(slide, theme.light_bg)
    top_y = _add_light_chrome(slide, theme, part_tag, part_sub, title, page_idx, total_pages, footnote)

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx
    n = min(3, max(2, len(tiers)))
    gap = 0.34
    tw = (cw - gap * (n - 1)) / n
    th = 4.92

    for idx, t in enumerate(tiers[:3]):
        tx = mx + idx * (tw + gap)
        rec = bool(t.get("recommended", False))

        if rec:
            add_rect(slide, tx, top_y, tw, th, fill=theme.dark_bg, name=f"推荐报价底板{idx+1}")
            add_rect(slide, tx, top_y, tw, 0.08, fill=theme.accent, name=f"推荐报价顶条{idx+1}")
            c_badge, c_head, c_price = theme.accent_on_dark, theme.light_text, theme.accent_on_dark
            c_sub, c_body, c_hl = theme.light_sub, theme.light_text, theme.hairline_dark
            c_cta_bg, c_cta_txt = theme.accent, theme.light_text
        else:
            add_rect(slide, tx, top_y, tw, th, fill=theme.table_alt_bg, stroke=theme.hairline, sw=0.75, name=f"标准报价框{idx+1}")
            add_rect(slide, tx, top_y, tw, 0.05, fill=theme.ink_main, name=f"标准报价顶线{idx+1}")
            c_badge, c_head, c_price = theme.ink_muted, theme.ink_main, theme.ink_main
            c_sub, c_body, c_hl = theme.ink_sub, theme.ink_sub, theme.hairline
            c_cta_bg, c_cta_txt = theme.table_head_bg, theme.ink_main

        px = tx + 0.24
        pw = tw - 0.48
        _, tf_top = _textbox(slide, px, top_y + 0.22, pw, 0.80, name=f"方案名称{idx+1}")
        add_run(_para(tf_top.paragraphs[0], line_spacing=1.0), t.get("badge", f"TIER 0{idx+1}"), theme.font_mono, 9.2, rgb(c_badge), bold=True)
        add_run(_para(tf_top.add_paragraph(), line_spacing=1.18, space_before_pt=6),
                t.get("name", ""), theme.font_heading, 15.0, rgb(c_head), bold=True)

        _, tf_pr = _textbox(slide, px, top_y + 1.08, pw, 0.96, name=f"方案价格{idx+1}")
        pp = _para(tf_pr.paragraphs[0], line_spacing=1.0)
        add_run(pp, str(t.get("price", "")), theme.font_num, 32.0, rgb(c_price), bold=True)
        if t.get("unit"):
            add_run(pp, f" {t['unit']}", theme.font_body, 10.5, rgb(c_sub))
        if t.get("subtitle"):
            add_run(_para(tf_pr.add_paragraph(), line_spacing=1.28, space_before_pt=5), t["subtitle"], theme.font_body, 9.0, rgb(c_sub))

        add_hairline(slide, px, top_y + 2.12, px + pw, top_y + 2.12, c_hl, sw=0.75, name=f"报价分割线{idx+1}")

        _, tf_ft = _textbox(slide, px, top_y + 2.26, pw, 1.98, name=f"方案权益{idx+1}")
        for f_i, feat in enumerate(t.get("features", [])[:5]):
            pf = _para(tf_ft.paragraphs[0] if f_i == 0 else tf_ft.add_paragraph(), line_spacing=1.38, space_before_pt=0 if f_i == 0 else 6)
            add_run(pf, "✓  ", theme.font_num, 9.5, rgb(c_badge), bold=True)
            add_run(pf, feat, theme.font_body, 9.3, rgb(c_body))

        if t.get("cta"):
            cy = top_y + th - 0.56
            cta_sh = add_rect(slide, px, cy, pw, 0.38, fill=c_cta_bg, name=f"方案底部条{idx+1}")
            ctf = cta_sh.text_frame
            ctf.margin_left = ctf.margin_right = ctf.margin_top = ctf.margin_bottom = 0
            ctf.vertical_anchor = MSO_ANCHOR.MIDDLE
            add_run(_para(ctf.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.CENTER), t["cta"], theme.font_body, 9.5, rgb(c_cta_txt), bold=True)

    _set_notes(slide, speaker_notes)
    return slide


def slide_multi_series_chart(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    chart_title: str,
    chart_sub: str,
    categories: Sequence[str],
    series_list: Sequence[tuple[str, Sequence[float]]],
    chart_kind: str = "column",
    number_format: str = "0",
    right_kpis: Sequence[tuple[str, str, str]] = (),
    insights: Sequence[tuple[str, str, str]] = (),
    footnote: str = "",
    speaker_notes: str = "",
):
    """Layout 13: Native Multi-Series Column or Line Chart (left 61%) + Dual KPI & Insights (right 35%)."""
    slide = new_clean_slide(prs, layout_idx=2)
    set_slide_bg(slide, theme.light_bg)
    top_y = _add_light_chrome(slide, theme, part_tag, part_sub, title, page_idx, total_pages, footnote)

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx
    left_w = cw * 0.61
    sep_x = mx + left_w + 0.24
    right_x = sep_x + 0.26
    right_w = SLIDE_W_IN - mx - right_x

    add_hairline(slide, sep_x, top_y, sep_x, 6.66, theme.hairline, sw=0.75, name="双系列图表竖线")

    _, tf_ct = _textbox(slide, mx, top_y, left_w * 0.58, 0.28, name="双系列图表标题")
    add_run(_para(tf_ct.paragraphs[0], line_spacing=1.0), chart_title, theme.font_heading, 13.0, rgb(theme.ink_main), bold=True)
    if chart_sub:
        _, tf_cs = _textbox(slide, mx + left_w * 0.56, top_y + 0.03, left_w * 0.44, 0.24, name="双系列图表副注")
        add_run(_para(tf_cs.paragraphs[0], line_spacing=1.0, align=PP_ALIGN.RIGHT), chart_sub, theme.font_body, 8.8, rgb(theme.ink_muted))

    chart_data = CategoryChartData()
    chart_data.categories = list(categories)
    for s_name, s_vals in series_list[:3]:
        chart_data.add_series(s_name, list(s_vals))

    xl_type = XL_CHART_TYPE.LINE_MARKERS if chart_kind == "line" else XL_CHART_TYPE.COLUMN_CLUSTERED
    chart_sh = slide.shapes.add_chart(xl_type, Inches(mx), Inches(top_y + 0.36), Inches(left_w), Inches(4.46), chart_data)
    chart_sh.name = "原生多系列趋势图表"
    chart = chart_sh.chart
    chart.has_title = False
    chart.has_legend = True
    chart.legend.position = XL_LEGEND_POSITION.TOP
    chart.legend.include_in_layout = False
    chart.legend.font.name = theme.font_body
    chart.legend.font.size = Pt(9.5)
    chart.legend.font.color.rgb = rgb(theme.ink_sub)

    cs = chart._chartSpace
    if cs.find(f"{{{A_NS}}}spPr") is None:
        cs.append(parse_xml(f'<c:spPr xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" {nsdecls("a")}><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>'))

    val_ax = chart.value_axis
    val_ax.has_major_gridlines = True
    val_ax.has_minor_gridlines = False
    val_ax.major_tick_mark = XL_TICK_MARK.NONE
    val_ax.format.line.fill.background()
    val_ax.tick_labels.font.name = theme.font_num
    val_ax.tick_labels.font.size = Pt(9.0)
    val_ax.tick_labels.font.color.rgb = rgb(theme.ink_muted)
    val_ax.major_gridlines.format.line.color.rgb = rgb(theme.hairline)
    val_ax.major_gridlines.format.line.width = Pt(0.5)

    cat_ax = chart.category_axis
    cat_ax.major_tick_mark = XL_TICK_MARK.NONE
    cat_ax.format.line.color.rgb = rgb(theme.ink_main)
    cat_ax.format.line.width = Pt(0.75)
    cat_ax.tick_labels.font.name = theme.font_body
    cat_ax.tick_labels.font.size = Pt(9.5)
    cat_ax.tick_labels.font.bold = True
    cat_ax.tick_labels.font.color.rgb = rgb(theme.ink_main)

    palette = [theme.dark_bg, theme.accent, theme.ink_muted]
    plot = chart.plots[0]
    plot.has_data_labels = True
    dl = plot.data_labels
    dl.show_value = True
    dl.number_format = number_format
    dl.font.name = theme.font_num
    dl.font.size = Pt(9.0)
    dl.font.bold = True
    dl.font.color.rgb = rgb(theme.ink_main)
    if chart_kind != "line":
        plot.gap_width = 85
        dl.position = XL_LABEL_POSITION.OUTSIDE_END

    for s_i, ser in enumerate(chart.series):
        col = rgb(palette[s_i % len(palette)])
        if chart_kind == "line":
            ser.format.line.color.rgb = col
            ser.format.line.width = Pt(2.25)
            ser.smooth = False
        else:
            ser.format.fill.solid()
            ser.format.fill.fore_color.rgb = col
            ser.format.line.fill.background()

    cur_y = top_y
    if right_kpis:
        n_rk = min(2, len(right_kpis))
        rkw = right_w / n_rk
        for i, (num_s, unit_s, lbl_s) in enumerate(right_kpis[:2]):
            kx = right_x + i * rkw
            if i > 0:
                add_hairline(slide, kx - 0.10, cur_y, kx - 0.10, cur_y + 1.05, theme.hairline, sw=0.5, name="右KPI竖线")
            _, tf_k = _textbox(slide, kx, cur_y, rkw - 0.14, 1.12, name=f"双系列右侧指标{i+1}")
            pk = _para(tf_k.paragraphs[0], line_spacing=1.0)
            add_run(pk, num_s, theme.font_num, 28.0, rgb(theme.accent if i == 1 else theme.ink_main), bold=True)
            add_run(pk, f" {unit_s}", theme.font_body, 10.0, rgb(theme.accent if i == 1 else theme.ink_sub), bold=True)
            add_run(_para(tf_k.add_paragraph(), line_spacing=1.25, space_before_pt=5), lbl_s, theme.font_body, 9.0, rgb(theme.ink_muted))
        cur_y += 1.24

    n_ins = min(3, len(insights))
    if n_ins:
        slot = (6.66 - cur_y) / n_ins
        for i, (i_num, i_head, i_desc) in enumerate(insights[:3]):
            iy = cur_y + i * slot
            add_hairline(slide, right_x, iy, right_x + right_w, iy, theme.hairline, sw=0.5, name=f"趋势拆解线{i+1}")
            _, tf_i = _textbox(slide, right_x, iy + 0.12, right_w, slot - 0.16, name=f"趋势拆解{i+1}")
            pi1 = _para(tf_i.paragraphs[0], line_spacing=1.15)
            add_run(pi1, f"{i_num}  ", theme.font_num, 10.2, rgb(theme.accent), bold=True)
            add_run(pi1, i_head, theme.font_body, 10.8, rgb(theme.ink_main), bold=True)
            add_run(_para(tf_i.add_paragraph(), line_spacing=1.38, space_before_pt=4), i_desc, theme.font_body, 9.0, rgb(theme.ink_sub))

    _set_notes(slide, speaker_notes)
    return slide


def slide_architecture_layers(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    layers: Sequence[dict[str, Any]],
    side_pillar: tuple[str, Sequence[str]] | None = None,
    footnote: str = "",
    speaker_notes: str = "",
):
    """Layout 14: Enterprise 3-4 Tier System / Business Architecture Diagram + Optional Vertical Governance Rail."""
    slide = new_clean_slide(prs, layout_idx=4)
    set_slide_bg(slide, theme.light_bg)
    top_y = _add_light_chrome(slide, theme, part_tag, part_sub, title, page_idx, total_pages, footnote)

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx
    rail_w = 1.62 if side_pillar else 0.0
    rail_gap = 0.24 if side_pillar else 0.0
    main_w = cw - rail_w - rail_gap

    n_lay = min(4, max(3, len(layers)))
    v_gap = 0.18
    total_h = 4.92
    lay_h = (total_h - v_gap * (n_lay - 1)) / n_lay
    label_w = 2.05
    mod_x0 = mx + label_w + 0.16
    mod_total_w = main_w - label_w - 0.16

    for idx, lay in enumerate(layers[:4]):
        ly = top_y + idx * (lay_h + v_gap)
        is_hi = bool(lay.get("highlight", False))

        l_fill = theme.accent if is_hi else (theme.dark_bg if idx == 0 else theme.table_head_bg)
        l_txt = theme.light_text if (is_hi or idx == 0) else theme.ink_main
        l_code = theme.light_sub if (is_hi or idx == 0) else theme.accent

        add_rect(slide, mx, ly, label_w, lay_h, fill=l_fill, name=f"架构层级标签{idx+1}")
        _, tf_l = _textbox(slide, mx + 0.16, ly + 0.08, label_w - 0.30, lay_h - 0.16, name=f"架构层级文字{idx+1}", valign=MSO_ANCHOR.MIDDLE)
        add_run(_para(tf_l.paragraphs[0], line_spacing=1.0), lay.get("code", f"L{n_lay-idx}"), theme.font_mono, 9.2, rgb(l_code), bold=True)
        add_run(_para(tf_l.add_paragraph(), line_spacing=1.18, space_before_pt=4), lay.get("name", ""), theme.font_heading, 12.0, rgb(l_txt), bold=True)

        mods = lay.get("modules", [])[:4]
        nm = max(1, len(mods))
        mgap = 0.14
        mw = (mod_total_w - mgap * (nm - 1)) / nm
        for m_i, (m_head, m_sub) in enumerate(mods):
            mx_i = mod_x0 + m_i * (mw + mgap)
            add_rect(slide, mx_i, ly, mw, lay_h,
                     fill=theme.accent_soft_bg if is_hi else theme.table_alt_bg,
                     stroke=theme.accent if is_hi else theme.hairline,
                     sw=0.85 if is_hi else 0.5,
                     name=f"架构模块_{idx+1}_{m_i+1}")
            _, tf_m = _textbox(slide, mx_i + 0.14, ly + 0.08, mw - 0.26, lay_h - 0.16, name=f"模块文字_{idx+1}_{m_i+1}", valign=MSO_ANCHOR.MIDDLE)
            add_run(_para(tf_m.paragraphs[0], line_spacing=1.12), m_head, theme.font_body, 10.2,
                    rgb(theme.accent if is_hi else theme.ink_main), bold=True)
            if m_sub:
                add_run(_para(tf_m.add_paragraph(), line_spacing=1.26, space_before_pt=4), m_sub, theme.font_body, 8.5, rgb(theme.ink_sub))

    if side_pillar:
        rx = mx + main_w + rail_gap
        add_rect(slide, rx, top_y, rail_w, total_h, fill=theme.dark_bg, name="右侧治理贯穿栏")
        add_rect(slide, rx, top_y, rail_w, 0.08, fill=theme.accent, name="治理栏顶条")
        _, tf_sr = _textbox(slide, rx + 0.14, top_y + 0.22, rail_w - 0.28, total_h - 0.36, name="治理贯穿内容")
        add_run(_para(tf_sr.paragraphs[0], line_spacing=1.18), side_pillar[0], theme.font_heading, 11.8, rgb(theme.accent_on_dark), bold=True)
        for item in side_pillar[1][:6]:
            ps = _para(tf_sr.add_paragraph(), line_spacing=1.35, space_before_pt=10)
            add_run(ps, "▪ ", theme.font_num, 8.8, rgb(theme.accent_on_dark), bold=True)
            add_run(ps, item, theme.font_body, 8.8, rgb(theme.light_sub))

    _set_notes(slide, speaker_notes)
    return slide


def slide_team_or_cases(
    prs: Presentation,
    theme: ThemeConfig,
    *,
    part_tag: str,
    part_sub: str,
    title: str,
    page_idx: int,
    total_pages: int,
    cards: Sequence[dict[str, Any]],
    footnote: str = "",
    speaker_notes: str = "",
):
    """Layout 15: Core Team Leadership / Benchmark Case Studies 3-4 Column Editorial Grid."""
    slide = new_clean_slide(prs, layout_idx=4)
    set_slide_bg(slide, theme.light_bg)
    top_y = _add_light_chrome(slide, theme, part_tag, part_sub, title, page_idx, total_pages, footnote)

    mx = theme.margin_x
    cw = SLIDE_W_IN - 2 * mx
    n = min(4, max(3, len(cards)))
    gap = 0.28
    col_w = (cw - gap * (n - 1)) / n
    bot_y = 6.68

    for idx, card in enumerate(cards[:4]):
        cx = mx + idx * (col_w + gap)
        if idx > 0:
            add_hairline(slide, cx - gap / 2.0, top_y, cx - gap / 2.0, bot_y, theme.hairline, sw=0.5, name=f"卡片竖线{idx}")

        cur_y = top_y
        img_p = card.get("image")
        if img_p and Path(img_p).exists():
            _add_picture_aspect_fit(slide, Path(img_p), cx, cur_y, col_w, 1.75, name=f"人物或案例图{idx+1}")
            cur_y += 1.88
        else:
            add_rect(slide, cx, cur_y, col_w, 1.18, fill=theme.dark_bg if idx == 0 else theme.table_head_bg, name=f"背书标头底{idx+1}")
            add_rect(slide, cx, cur_y, col_w, 0.06, fill=theme.accent if idx == 0 else theme.ink_main, name=f"背书顶线{idx+1}")
            c_m = theme.accent_on_dark if idx == 0 else theme.accent
            c_u = theme.light_sub if idx == 0 else theme.ink_sub
            _, tf_hd = _textbox(slide, cx + 0.16, cur_y + 0.16, col_w - 0.30, 0.90, name=f"核心背书数字{idx+1}", valign=MSO_ANCHOR.MIDDLE)
            add_run(_para(tf_hd.paragraphs[0], line_spacing=1.0), str(card.get("metric", f"0{idx+1}")), theme.font_num, 26.0, rgb(c_m), bold=True)
            add_run(_para(tf_hd.add_paragraph(), line_spacing=1.2, space_before_pt=4),
                    card.get("metric_unit", ""), theme.font_body, 9.0, rgb(c_u))
            cur_y += 1.32

        _, tf_nm = _textbox(slide, cx, cur_y, col_w, 0.72, name=f"名称与头衔{idx+1}")
        add_run(_para(tf_nm.paragraphs[0], line_spacing=1.0), card.get("tag", ""), theme.font_body, 8.8, rgb(theme.accent), bold=True)
        add_run(_para(tf_nm.add_paragraph(), line_spacing=1.18, space_before_pt=5), card.get("name", ""), theme.font_heading, 14.5, rgb(theme.ink_main), bold=True)

        cur_y += 0.76
        add_hairline(slide, cx, cur_y, cx + col_w, cur_y, theme.hairline, sw=0.5, name=f"履历分隔线{idx+1}")
        cur_y += 0.14

        _, tf_bio = _textbox(slide, cx, cur_y, col_w, bot_y - cur_y, name=f"履历正文{idx+1}")
        first = True
        if card.get("bio"):
            add_run(_para(tf_bio.paragraphs[0], line_spacing=1.38), card["bio"], theme.font_body, 9.2, rgb(theme.ink_main), bold=True)
            first = False
        for hl_txt in card.get("highlights", [])[:3]:
            p_hl = _para(tf_bio.paragraphs[0] if first else tf_bio.add_paragraph(), line_spacing=1.40, space_before_pt=7)
            first = False
            add_run(p_hl, "▪  ", theme.font_num, 8.8, rgb(theme.accent), bold=True)
            add_run(p_hl, hl_txt, theme.font_body, 8.9, rgb(theme.ink_sub))

    _set_notes(slide, speaker_notes)
    return slide
