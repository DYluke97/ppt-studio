#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ppt_precheck.py
===============
Zero-Token Local Static Pre-Checker & Compact Review-Grid Generator for PPTX Decks.
Runs in < 0.5s BEFORE invoking multimodal vision models so 80% of layout/overflow/
de-AI/video mistakes are caught for FREE without burning vision tokens!

Checks:
1. Zero embedded videos (`ppt/media/*.mp4|mov|avi|wmv|m4v|webm`), unless `--allow-video`.
2. Core metadata & tech-term leak check (Steve Canny / python-pptx / OOXML).
3. AI buzzword & rounded-rectangle density & Blank-layout & native Chart/Table counts.
4. Slide canvas out-of-bounds geometry check (flags shapes leaking past 13.333x7.5 in).
5. Pairwise text-box overlap detection (flags colliding editable text frames).
6. CJK/Latin text capacity overflow heuristic (flags text boxes likely overflowing height).
7. Optional `manifest.json` `missingFonts` check + compact 2x2 / 3x2 contact sheet stitching.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
import zipfile
from pathlib import Path

from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))
from engine.craft_kit import build_contact_sheet  # noqa: E402

EMU_PER_IN = 914400.0
EMU_PER_PT = 12700.0
VIDEO_EXTS = (".mp4", ".mov", ".avi", ".wmv", ".m4v", ".webm")

AI_BUZZWORDS = [
    "赋能", "闭环", "生态", "数字底座", "技术底座", "能力底座",
    "破界", "全维", "全链路", "抓手", "沉浸式", "矩阵",
    "高频触达", "强强联合", "千人千面", "数字化转型",
]
TECH_LEAKS = ["python-pptx", "ooxml", "<p:grpsp>", "alpha feathering", "steve canny"]


def _box_in(sh) -> tuple[float, float, float, float]:
    return (
        sh.left / EMU_PER_IN,
        sh.top / EMU_PER_IN,
        (sh.left + sh.width) / EMU_PER_IN,
        (sh.top + sh.height) / EMU_PER_IN,
    )


def _overlap_ratio(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> float:
    ix1, iy1 = max(a[0], b[0]), max(a[1], b[1])
    ix2, iy2 = min(a[2], b[2]), min(a[3], b[3])
    if ix2 <= ix1 or iy2 <= iy1:
        return 0.0
    inter = (ix2 - ix1) * (iy2 - iy1)
    area_a = max(1e-6, (a[2] - a[0]) * (a[3] - a[1]))
    area_b = max(1e-6, (b[2] - b[0]) * (b[3] - b[1]))
    return inter / min(area_a, area_b)


def _estimate_text_height_in(sh) -> tuple[float, float] | None:
    """Heuristic height check for wrapped text boxes; returns (estimated_h_in, box_h_in)."""
    if not getattr(sh, "has_text_frame", False):
        return None
    tf = sh.text_frame
    text_all = tf.text.strip()
    if not text_all or not tf.word_wrap:
        return None
    box_w_pt = max(12.0, (sh.width - (tf.margin_left or 0) - (tf.margin_right or 0)) / EMU_PER_PT)
    box_h_in = sh.height / EMU_PER_IN
    if box_h_in <= 0.12:
        return None

    total_pt = 0.0
    for p in tf.paragraphs:
        txt = p.text or ""
        if not txt:
            total_pt += 8.0
            continue
        p_default_pt = (p.font.size / EMU_PER_PT) if p.font.size else 12.0
        char_w_pt = 0.0
        max_f_pt = p_default_pt
        runs = list(p.runs)
        if runs:
            for r in runs:
                rf = (r.font.size / EMU_PER_PT) if r.font.size else p_default_pt
                max_f_pt = max(max_f_pt, rf)
                for ch in (r.text or ""):
                    if ord(ch) > 127:
                        char_w_pt += rf * 1.04
                    elif ch == " ":
                        char_w_pt += rf * 0.32
                    else:
                        char_w_pt += rf * 0.58
        else:
            for ch in txt:
                char_w_pt += p_default_pt * (1.04 if ord(ch) > 127 else (0.32 if ch == " " else 0.58))
        lines = max(1, math.ceil(char_w_pt / max(max_f_pt, box_w_pt * 0.96)))
        ls = p.line_spacing if isinstance(p.line_spacing, (int, float)) and p.line_spacing > 0.5 else 1.25
        sb = (p.space_before / EMU_PER_PT) if p.space_before else 0.0
        sa = (p.space_after / EMU_PER_PT) if p.space_after else 0.0
        total_pt += sb + lines * max_f_pt * ls + sa

    return (total_pt / 72.0, box_h_in)


def _shape_font_stats(sh) -> tuple[float, list[tuple[float, str]]]:
    """Return (max_font_pt, [(para_max_pt, para_text), ...]) for a shape with text_frame."""
    paras: list[tuple[float, str]] = []
    max_all = 0.0
    if not getattr(sh, "has_text_frame", False):
        return 0.0, paras
    for p in sh.text_frame.paragraphs:
        txt = (p.text or "").strip()
        if not txt:
            continue
        p_pt = (p.font.size / EMU_PER_PT) if p.font.size else 0.0
        for r in p.runs:
            if (r.text or "").strip() and r.font.size:
                p_pt = max(p_pt, r.font.size / EMU_PER_PT)
        if p_pt <= 0.0:
            p_pt = 12.0
        max_all = max(max_all, p_pt)
        paras.append((p_pt, txt))
    return max_all, paras


_PAGE_NUM_EXACT_RE = re.compile(
    r"^(?:P?\d{1,2}\s*/\s*\d{1,2}|第\s*\d{1,2}\s*页(?:\s*/\s*共\s*\d{1,2}\s*页)?|P\d{2}|PAGE\s*\d{1,2})$",
    re.IGNORECASE,
)
_PAGE_NUM_TAIL_RE = re.compile(
    r"(?:\s|^)(?:0?\d{1,2}\s*/\s*\d{2}|第\s*\d{1,2}\s*页|P\d{2})\s*$",
    re.IGNORECASE,
)


def _detect_slide_ai_chrome(
    s_idx: int,
    slide,
    slide_w: float,
    slide_h: float,
) -> tuple[list[str], list[str], list[str]]:
    """
    Detect banned AI boilerplate chrome on a slide:
    1. Page-number tags/badges in top/bottom corners (`03 / 12`, `第 3 页`, `P03`, etc.)
    2. Top-left chapter/section eyebrow tags above the main title
    3. Subtitles / explanatory lead lines stacked directly beneath the main title
    """
    pagenum_issues: list[str] = []
    eyebrow_issues: list[str] = []
    subtitle_issues: list[str] = []

    items: list[dict] = []
    for sh in slide.shapes:
        if not getattr(sh, "has_text_frame", False):
            continue
        txt = sh.text_frame.text.strip()
        if not txt:
            continue
        b = _box_in(sh)
        max_pt, paras = _shape_font_stats(sh)
        items.append({
            "name": sh.name or "",
            "name_l": (sh.name or "").lower(),
            "b": b,
            "w": b[2] - b[0],
            "h": b[3] - b[1],
            "max_pt": max_pt,
            "paras": paras,
            "txt": txt,
            "shape_type": sh.shape_type,
        })

    if not items:
        return pagenum_issues, eyebrow_issues, subtitle_issues

    if s_idx == 1:
        title_cands = [it for it in items if it["b"][1] < 3.60 and it["max_pt"] >= 24.0]
        main_title = max(title_cands, key=lambda it: (it["max_pt"], -it["b"][1])) if title_cands else None
    else:
        top_title_cands = [it for it in items if it["b"][1] < 1.50 and it["max_pt"] >= 18.0 and it["w"] >= 3.2]
        if top_title_cands:
            main_title = min(top_title_cands, key=lambda it: (it["b"][1], -it["max_pt"]))
        else:
            fallback_cands = [it for it in items if it["b"][1] < 2.05 and it["max_pt"] >= 18.0 and it["w"] >= 3.2]
            main_title = min(fallback_cands, key=lambda it: (it["b"][1], -it["max_pt"])) if fallback_cands else None

    for it in items:
        x1, y1, x2, y2 = it["b"]
        in_top_or_bottom = (y1 < 1.05) or (y2 > slide_h - 0.95)
        if not in_top_or_bottom:
            continue
        one_line = re.sub(r"\s+", " ", it["txt"]).strip()
        name_hit = any(k in it["name_l"] for k in ("页码", "页号", "pagenum", "page_num", "page-num"))
        text_hit = (
            (len(one_line) <= 24 and bool(_PAGE_NUM_EXACT_RE.match(one_line)))
            or (it["max_pt"] <= 13.5 and (x1 > slide_w * 0.55 or x1 < 2.2) and bool(_PAGE_NUM_TAIL_RE.search(one_line)))
        )
        if name_hit or text_hit:
            pagenum_issues.append(f"P{s_idx:02d} `{it['name']}` (文本={one_line[:22]!r})")

    for it in items:
        if it is main_title:
            continue
        x1, y1, x2, y2 = it["b"]
        one_line = re.sub(r"\s+", " ", it["txt"]).strip()
        name_hit = any(k in it["name_l"] for k in ("眉标", "章节标", "章节顶部", "eyebrow", "kicker", "section_tag"))
        geom_hit = (
            main_title is not None
            and y1 < 0.95
            and x1 < 4.8
            and it["h"] < 0.65
            and it["max_pt"] <= 14.5
            and y2 <= main_title["b"][1] + 0.14
            and y1 < main_title["b"][1] - 0.12
            and len(one_line) <= 36
        )
        if name_hit or geom_hit:
            eyebrow_issues.append(f"P{s_idx:02d} `{it['name']}` (y={y1:.2f}\", 文本={one_line[:24]!r})")

    if main_title is not None:
        mt_x1, mt_y1, mt_x2, mt_y2 = main_title["b"]
        if s_idx >= 2 and len(main_title["paras"]) >= 2:
            p0_pt, _ = main_title["paras"][0]
            p1_pt, p1_txt = main_title["paras"][1]
            if p0_pt >= 19.0 and p1_pt <= 15.0 and p1_pt <= p0_pt * 0.74:
                subtitle_issues.append(f"P{s_idx:02d} `{main_title['name']}` 主标题框内嵌套副标题 ({p1_pt:.0f}pt: {p1_txt[:22]!r})")

        for it in items:
            if it is main_title:
                continue
            x1, y1, x2, y2 = it["b"]
            one_line = re.sub(r"\s+", " ", it["txt"]).strip()
            name_hit = any(k in it["name_l"] for k in ("副标题", "定位说明", "标题说明", "章节导语", "subtitle", "lead"))
            geom_hit = (
                s_idx >= 2
                and it["shape_type"] == 17
                and y1 >= mt_y1 + 0.30
                and y1 <= min(2.15, mt_y2 + 0.42)
                and abs(x1 - mt_x1) <= 0.85
                and it["w"] >= max(4.2, main_title["w"] * 0.42)
                and it["h"] <= 0.72
                and it["max_pt"] <= min(15.5, main_title["max_pt"] * 0.75)
                and len(one_line) >= 6
            )
            if name_hit or geom_hit:
                subtitle_issues.append(f"P{s_idx:02d} `{it['name']}` (y={y1:.2f}\", 文本={one_line[:24]!r})")

    return pagenum_issues, eyebrow_issues, subtitle_issues


def run_precheck(
    pptx_path: Path,
    preview_dir: Path | None = None,
    sheet_out: Path | None = None,
    sheet_cols: int = 3,
    allow_video: bool = False,
    allow_footer: bool = False,
    allow_notes: bool = False,
    allow_chrome: bool = False,
) -> int:
    prs = Presentation(str(pptx_path))
    slide_w = prs.slide_width / EMU_PER_IN
    slide_h = prs.slide_height / EMU_PER_IN
    n_slides = len(prs.slides)

    print(f"=== 0-Token 本地静态预检: {pptx_path.name} ({n_slides} slides, {slide_w:.2f}x{slide_h:.2f} in) ===")
    fails = 0
    warns = 0

    # 1. Embedded video & PowerPoint comments check
    with zipfile.ZipFile(pptx_path, "r") as zf:
        znames = zf.namelist()
        vids = [n for n in znames if n.lower().startswith("ppt/media/") and n.lower().endswith(VIDEO_EXTS)]
        comment_parts = [n for n in znames if n.lower().startswith("ppt/comments/") and n.lower().endswith(".xml")]
    if vids and not allow_video:
        fails += 1
        print(f"[FAIL][Media] 存在默认禁用嵌入式视频: {vids}")
    else:
        print(f"[PASS][Media] 零嵌入式视频残留 (allow_video={allow_video})")

    # 2. Metadata check
    cp = prs.core_properties
    if "steve canny" in (cp.last_modified_by or "").lower() or "python-pptx" in (cp.comments or "").lower():
        fails += 1
        print(f"[FAIL][Metadata] 残留 python-pptx/Steve Canny 元数据")
    else:
        print(f"[PASS][Metadata] author={cp.author!r}, last_modified_by={cp.last_modified_by!r}")

    # 3. Per-slide geometry, overlap, overflow, de-AI, native widgets, and 3 iron aesthetic rules
    blank_count = 0
    total_rr = 0
    chart_count = 0
    table_count = 0
    buzz_hits: dict[str, list[int]] = {}
    tech_leaks: list[tuple[int, str]] = []
    bounds_issues: list[str] = []
    overlap_issues: list[str] = []
    overflow_issues: list[str] = []
    all_fonts: set[str] = set()
    footer_issues: list[str] = []
    notes_issues: list[str] = []
    pagenum_issues: list[str] = []
    eyebrow_issues: list[str] = []
    subtitle_issues: list[str] = []
    cover_chars = 0
    cover_nonempty_tbs = 0

    LATIN_NUM_FONTS = {
        "georgia", "bahnschrift", "arial", "consolas", "calibri",
        "bodoni mt", "times new roman", "playfair display", "cinzel",
        "lato", "roboto", "inter", "jetbrains mono", "segoe ui",
    }

    for s_idx, slide in enumerate(prs.slides, start=1):
        lname = (slide.slide_layout.name or "").lower()
        if "blank" in lname or "空白" in lname:
            blank_count += 1

        text_boxes: list[tuple[str, tuple[float, float, float, float]]] = []
        slide_texts: list[str] = []

        for sh in slide.shapes:
            if getattr(sh, "has_chart", False):
                chart_count += 1
            if getattr(sh, "has_table", False):
                table_count += 1
                for row in sh.table.rows:
                    for cell in row.cells:
                        for p in cell.text_frame.paragraphs:
                            for r in p.runs:
                                if (r.text or "").strip() and r.font.name:
                                    all_fonts.add(r.font.name)
            try:
                if sh.auto_shape_type == MSO_SHAPE.ROUNDED_RECTANGLE:
                    total_rr += 1
            except Exception:
                pass

            b = _box_in(sh)
            is_full_bg = (b[2] - b[0] >= slide_w * 0.95 and b[3] - b[1] >= slide_h * 0.95)
            # Canvas bounds check (skip intentional full-bleed backgrounds & connectors)
            if not is_full_bg and (b[0] < -0.06 or b[1] < -0.06 or b[2] > slide_w + 0.08 or b[3] > slide_h + 0.08):
                bounds_issues.append(f"P{s_idx:02d} `{sh.name}` 越界 ({b[0]:.2f},{b[1]:.2f}..{b[2]:.2f},{b[3]:.2f})")

            if getattr(sh, "has_text_frame", False):
                txt = sh.text_frame.text.strip()
                if txt:
                    slide_texts.append(txt)
                    for p in sh.text_frame.paragraphs:
                        for r in p.runs:
                            if (r.text or "").strip() and r.font.name:
                                all_fonts.add(r.font.name)
                    if s_idx == 1:
                        cover_chars += len(re.sub(r"\s+", "", txt))
                        cover_nonempty_tbs += 1
                    elif not allow_footer and (b[1] >= 6.85 or any(k in (sh.name or "").lower() for k in ("页脚", "footer", "底部注释"))):
                        footer_issues.append(f"P{s_idx:02d} `{sh.name}` (y={b[1]:.2f}\", 文本={txt[:18]!r})")
                    # Only track non-tiny standalone textboxes for collision/overflow
                    if sh.shape_type == 17:  # TEXT_BOX
                        text_boxes.append((sh.name, b))
                    est = _estimate_text_height_in(sh)
                    if est is not None:
                        est_h, box_h = est
                        if est_h > box_h * 1.22 and (est_h - box_h) > 0.14:
                            overflow_issues.append(
                                f"P{s_idx:02d} `{sh.name}` 预估文本高 {est_h:.2f}\" > 框高 {box_h:.2f}\" (样本: {txt[:24]!r})"
                            )

        # Pairwise textbox overlap check
        for i in range(len(text_boxes)):
            for j in range(i + 1, len(text_boxes)):
                ratio = _overlap_ratio(text_boxes[i][1], text_boxes[j][1])
                if ratio > 0.12:
                    overlap_issues.append(
                        f"P{s_idx:02d} `{text_boxes[i][0]}` 与 `{text_boxes[j][0]}` 框体交叠 {ratio*100:.0f}%"
                    )

        if slide.has_notes_slide:
            nt = slide.notes_slide.notes_text_frame.text.strip()
            if nt:
                slide_texts.append(nt)
                if not allow_notes:
                    notes_issues.append(f"P{s_idx:02d} 存在备注/批注 ({len(nt)}字: {nt[:16]!r})")

        if not allow_chrome:
            pn_i, eb_i, sub_i = _detect_slide_ai_chrome(s_idx, slide, slide_w, slide_h)
            pagenum_issues.extend(pn_i)
            eyebrow_issues.extend(eb_i)
            subtitle_issues.extend(sub_i)
        joined = "\n".join(slide_texts)
        for bw in AI_BUZZWORDS:
            if bw in joined:
                buzz_hits.setdefault(bw, []).append(s_idx)
        for tl in TECH_LEAKS:
            if re.search(re.escape(tl), joined.lower()):
                tech_leaks.append((s_idx, tl))

    print(f"[INFO][Structure] Blank页={blank_count}/{n_slides}, 圆角框={total_rr} ({total_rr/max(1,n_slides):.1f}/页), 原生Chart={chart_count}, 原生Table={table_count}")
    if blank_count == n_slides and n_slides >= 3:
        warns += 1
        print("[WARN][Master] 全篇使用 Blank 版式，建议命名品牌母版。")
    if total_rr / max(1, n_slides) >= 3.0 and n_slides >= 3:
        warns += 1
        print("[WARN][Bento] 圆角矩形密度偏高，请改用开放发丝线网格。")

    if buzz_hits:
        warns += 1
        print("[WARN][Copywriting] 命中 AI 八股词: " + ", ".join(f"{k}(P{','.join(map(str,v))})" for k, v in buzz_hits.items()))
    else:
        print("[PASS][Copywriting] 零 AI 八股词。")

    if tech_leaks:
        fails += 1
        print(f"[FAIL][TechLeak] 页面或备注泄露工程词: {tech_leaks}")
    else:
        print("[PASS][TechLeak] 零工程词泄露。")

    if bounds_issues:
        warns += len(bounds_issues)
        print("[WARN][Bounds] " + " | ".join(bounds_issues[:8]))
    else:
        print("[PASS][Bounds] 全页元素零画布越界。")

    if overlap_issues:
        warns += len(overlap_issues)
        print("[WARN][Overlap] " + " | ".join(overlap_issues[:8]))
    else:
        print("[PASS][Overlap] 独立文本框零重叠碰撞。")

    if overflow_issues:
        warns += len(overflow_issues)
        print("[WARN][Overflow] " + " | ".join(overflow_issues[:8]))
    else:
        print("[PASS][Overflow] 文本容量预估全部在框高安全区内。")

    # Iron Rule Checks: Font Unity (CJK <= 2), Minimal Cover, Zero Unrequested Bottom Footer
    cjk_fonts = sorted(f for f in all_fonts if f.lower() not in LATIN_NUM_FONTS)
    if len(cjk_fonts) > 2 or len(all_fonts) > 3:
        warns += 1
        print(f"[WARN][FontUnity] 字体种类过多 (中文={cjk_fonts}, 全部={sorted(all_fonts)})；铁律要求中文字体 <= 2 种！")
    else:
        print(f"[PASS][FontUnity] 字体克制统一: {sorted(all_fonts)} (中文字体 {len(cjk_fonts)} 种)")

    if cover_chars > 105 or cover_nonempty_tbs > 6:
        warns += 1
        print(f"[WARN][CoverMinimal] P01 首页字数/文本框偏多 (字数={cover_chars}, 文本框={cover_nonempty_tbs})；铁律要求封面极简留白！")
    else:
        print(f"[PASS][CoverMinimal] P01 首页精炼留白 (字数={cover_chars}, 文本框={cover_nonempty_tbs})")

    if footer_issues:
        warns += len(footer_issues)
        print("[WARN][BottomFooter] 检测到 PPT 下方多余页脚/注释文字（铁律默认严禁添加）: " + " | ".join(footer_issues[:6]))
    else:
        print("[PASS][BottomFooter] 零多余底部页脚注释条。")

    if not allow_notes and (notes_issues or comment_parts):
        fails += 1
        detail = " | ".join(notes_issues[:6])
        if comment_parts:
            detail = (detail + " | " if detail else "") + f"comments={comment_parts}"
        print(f"[FAIL][NotesBan] 铁律严禁写入 PPT 批注/底部备注栏（notes_slide/comments）: {detail}")
    else:
        print(f"[PASS][NotesBan] 零 PPT 批注与下方演讲备注残留 (allow_notes={allow_notes})")

    if not allow_chrome and pagenum_issues:
        fails += 1
        print("[FAIL][PageNumBadge] 铁律严禁放置页码签/角标页码（请删除页码标）: " + " | ".join(pagenum_issues[:6]))
    else:
        print(f"[PASS][PageNumBadge] 零多余页码签 (allow_chrome={allow_chrome})")

    if not allow_chrome and eyebrow_issues:
        fails += 1
        print("[FAIL][TopLeftSection] 铁律严禁在左上角/标题上方放置章节标题或眉标: " + " | ".join(eyebrow_issues[:6]))
    else:
        print(f"[PASS][TopLeftSection] 零左上角章节眉标 (allow_chrome={allow_chrome})")

    if not allow_chrome and subtitle_issues:
        fails += 1
        print("[FAIL][SubtitleUnderTitle] 铁律严禁在主标题下方堆砌副标题或导语说明: " + " | ".join(subtitle_issues[:6]))
    else:
        print(f"[PASS][SubtitleUnderTitle] 零主标题下方冗余副标题 (allow_chrome={allow_chrome})")

    # 4. Preview manifest font check + compact review sheet generation
    if preview_dir and preview_dir.exists():
        mf = preview_dir / "manifest.json"
        if mf.exists():
            mdata = json.loads(mf.read_text(encoding="utf-8"))
            missing = mdata.get("missingFonts") or []
            if missing:
                fails += 1
                print(f"[FAIL][Fonts] LibreOffice 缺失字体回退: {missing}")
            else:
                print("[PASS][Fonts] missingFonts=[] (零字体回退)")

        if sheet_out:
            pngs = sorted(preview_dir.glob("page-*.png"))
            if pngs:
                out_p = build_contact_sheet(pngs, sheet_out, cols=sheet_cols, tile_w=860)
                print(f"[OK][ReviewSheet] 已拼合低 Token 审核总览图: {out_p} ({len(pngs)} 页 -> 1 张图)")

    print(f"=== 预检汇总: FAIL={fails}, WARN={warns} ===")
    return 1 if fails > 0 else 0


def main() -> int:
    parser = argparse.ArgumentParser(description="0-Token 本地 PPTX 几何/溢出/去AI/零视频预检与拼图器")
    parser.add_argument("--input", required=True, help="目标 .pptx 路径")
    parser.add_argument("--preview-dir", default="", help="可选：144 DPI 逐页预览目录（校验 missingFonts）")
    parser.add_argument("--sheet-out", default="", help="可选：输出紧凑审核总览图路径（如 review_grid.jpg）")
    parser.add_argument("--cols", type=int, default=3, help="审核总览图列数（默认 3）")
    parser.add_argument("--allow-video", action="store_true", help="允许嵌入式视频")
    parser.add_argument("--allow-footer", action="store_true", help="显式允许底部页脚注释条（默认禁用）")
    parser.add_argument("--allow-notes", action="store_true", help="显式允许写入 PPT 备注/批注栏（默认硬禁）")
    parser.add_argument("--allow-chrome", action="store_true", help="显式允许主标题下副标题/页码签/左上角章节标（默认硬禁）")
    args = parser.parse_args()

    return run_precheck(
        Path(args.input),
        preview_dir=Path(args.preview_dir) if args.preview_dir else None,
        sheet_out=Path(args.sheet_out) if args.sheet_out else None,
        sheet_cols=args.cols,
        allow_video=args.allow_video,
        allow_footer=args.allow_footer,
        allow_notes=args.allow_notes,
        allow_chrome=args.allow_chrome,
    )


if __name__ == "__main__":
    raise SystemExit(main())
