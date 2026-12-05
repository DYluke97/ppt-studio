from __future__ import annotations

import argparse
import re
from pathlib import Path
from pptx import Presentation
from pptx.enum.shapes import MSO_SHAPE

AI_BUZZWORDS = [
    "赋能",
    "闭环",
    "生态",
    "数字底座",
    "技术底座",
    "能力底座",
    "破界",
    "全维",
    "全链路",
    "抓手",
    "沉浸式",
    "矩阵",
    "高频触达",
    "强强联合",
    "千人千面",
    "数字化转型",
]

TECH_LEAK_TERMS = [
    "python-pptx",
    "ooxml",
    "<p:grpsp>",
    "alpha feathering",
    "steve canny",
]


def audit_pptx(pptx_path: Path, clean_metadata: bool = False, author: str = "") -> int:
    prs = Presentation(str(pptx_path))
    cp = prs.core_properties

    print(f"=== De-AI Audit: {pptx_path.name} ({len(prs.slides)} slides) ===")
    issues = 0

    # 1. Core metadata check
    meta_author = cp.author or ""
    meta_last = cp.last_modified_by or ""
    meta_comments = cp.comments or ""
    if "steve canny" in meta_last.lower() or "python-pptx" in meta_comments.lower():
        issues += 1
        print(
            f"[FAIL][Metadata] Default python-pptx signature found: "
            f"last_modified_by={meta_last!r}, comments={meta_comments!r}"
        )
        if clean_metadata:
            cp.author = author
            cp.last_modified_by = author
            cp.comments = ""
            prs.save(str(pptx_path))
            print(f"[FIXED][Metadata] Updated author/last_modified_by={author!r}, cleared comments.")
    else:
        print(f"[PASS][Metadata] author={meta_author!r}, last_modified_by={meta_last!r}, comments={meta_comments!r}")

    # 2. Layout diversity & rounded-card overuse check
    blank_count = 0
    total_round_rects = 0
    chart_count = 0
    table_count = 0
    buzzword_hits: dict[str, list[int]] = {}
    tech_leaks: list[tuple[int, str]] = []

    for idx, slide in enumerate(prs.slides, start=1):
        layout_name = (slide.slide_layout.name or "").lower()
        if "blank" in layout_name or "空白" in layout_name:
            blank_count += 1

        slide_texts: list[str] = []
        round_rects_on_slide = 0

        def walk_shapes(shapes):
            nonlocal round_rects_on_slide, chart_count, table_count
            for sh in shapes:
                if sh.shape_type == 6:  # GROUP
                    walk_shapes(sh.shapes)
                    continue
                if getattr(sh, "has_chart", False):
                    chart_count += 1
                if getattr(sh, "has_table", False):
                    table_count += 1
                try:
                    if sh.auto_shape_type == MSO_SHAPE.ROUNDED_RECTANGLE:
                        round_rects_on_slide += 1
                except Exception:
                    pass
                if getattr(sh, "has_text_frame", False):
                    slide_texts.append(sh.text_frame.text)

        walk_shapes(slide.shapes)
        total_round_rects += round_rects_on_slide

        if slide.has_notes_slide:
            slide_texts.append(slide.notes_slide.notes_text_frame.text)

        joined = "\n".join(slide_texts)
        joined_lower = joined.lower()

        for bw in AI_BUZZWORDS:
            if bw in joined:
                buzzword_hits.setdefault(bw, []).append(idx)

        for tl in TECH_LEAK_TERMS:
            if re.search(re.escape(tl), joined_lower):
                tech_leaks.append((idx, tl))

    if len(prs.slides) >= 3 and blank_count == len(prs.slides):
        issues += 1
        print(f"[WARN][Master] All {len(prs.slides)} slides use Blank layout (consider bespoke Slide Master layouts).")
    else:
        print(f"[INFO][Master] Blank-layout slides: {blank_count}/{len(prs.slides)}")

    avg_rr = total_round_rects / max(1, len(prs.slides))
    if avg_rr >= 3.0 and len(prs.slides) >= 3:
        issues += 1
        print(f"[WARN][Bento] High rounded-rectangle density ({avg_rr:.1f}/slide); vary with open grid / dividers.")
    else:
        print(f"[INFO][Layout] Rounded rectangles: {total_round_rects} ({avg_rr:.1f}/slide), native charts: {chart_count}, native tables: {table_count}")

    if buzzword_hits:
        issues += 1
        summary = ", ".join(f"{k}(P{','.join(map(str, v))})" for k, v in buzzword_hits.items())
        print(f"[WARN][Copywriting] AI cliché terms detected: {summary}")
    else:
        print("[PASS][Copywriting] Zero AI cliché buzzwords detected.")

    if tech_leaks:
        issues += 1
        print(f"[FAIL][TechLeak] Engineering terms in visible text/notes: {tech_leaks}")
    else:
        print("[PASS][TechLeak] Zero engineering/code terms leaked in slides or notes.")

    return 1 if (issues > 0 and not clean_metadata) else 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Audit and optionally clean AI tells from a PPTX file.")
    parser.add_argument("--input", required=True, help="Path to target .pptx file")
    parser.add_argument("--clean-metadata", action="store_true", help="Strip default python-pptx metadata")
    parser.add_argument("--author", default="", help="Author / last_modified_by string when cleaning")
    args = parser.parse_args()

    raise SystemExit(audit_pptx(Path(args.input), clean_metadata=args.clean_metadata, author=args.author))


if __name__ == "__main__":
    main()
