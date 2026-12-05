#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Generate a 100% original, sanitized 3-slide demo project (`projects/demo-nebula-product-launch/`)
using PPT Studio OSS's own native `engine/layout_blocks.py` and `engine/craft_kit.py`.

All text, numbers, and synthetic cover artwork are fictional demonstration data.
"""

from __future__ import annotations

import json
import sys
from dataclasses import replace
from pathlib import Path

from PIL import Image, ImageDraw

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

from engine.craft_kit import strip_spellcheck_squiggles
from engine.layout_blocks import (
    PRESET_SWISS_PRECISION,
    init_branded_presentation,
    slide_cover_editorial_split,
    slide_kpi_ledger,
    slide_native_chart_split,
)
from engine.precheck import run_precheck


def _generate_synthetic_cover_art(out_path: Path) -> Path:
    """Create a clean dark Swiss architectural geometric visual (no external assets)."""
    w, h = 1166, 1188
    img = Image.new("RGB", (w, h), (15, 23, 42))
    draw = ImageDraw.Draw(img)

    # Subtle architectural grid dots
    for gx in range(56, w - 40, 48):
        for gy in range(56, h - 40, 48):
            draw.ellipse((gx - 1, gy - 1, gx + 1, gy + 1), fill=(48, 66, 98))

    # Layered translucent-feel structural geometry blocks (solid tonal planes)
    draw.rectangle((110, 140, 1050, 1040), outline=(42, 72, 128), width=2)
    draw.rectangle((170, 220, 990, 960), fill=(21, 34, 62), outline=(56, 98, 168), width=2)
    draw.polygon([(210, 860), (620, 320), (950, 860)], fill=(20, 80, 163))
    draw.polygon([(460, 860), (740, 460), (950, 860)], fill=(0, 163, 196))
    draw.ellipse((550, 250, 830, 530), outline=(226, 232, 240), width=3)
    draw.line((170, 860, 990, 860), fill=(226, 232, 240), width=3)
    draw.line((170, 610, 990, 610), fill=(71, 85, 105), width=1)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="PNG")
    return out_path


def build_demo() -> int:
    proj_dir = REPO_ROOT / "projects" / "demo-nebula-product-launch"
    raw_dir = proj_dir / "00_客户原稿"
    assets_dir = proj_dir / "01_图片素材"
    sample_dir = proj_dir / "02_样稿"
    full_dir = proj_dir / "03_成稿"
    rev_dir = proj_dir / "04_修改记录"
    for d in (raw_dir, assets_dir, sample_dir, full_dir, rev_dir):
        d.mkdir(parents=True, exist_ok=True)

    hero_img = _generate_synthetic_cover_art(assets_dir / "cover_geometry.png")

    theme = replace(
        PRESET_SWISS_PRECISION,
        brand_cn="星云数据",
        brand_en="NEBULA DATA",
        deck_title="2026 年度产品增长与营收复盘",
        footer_right="",
        author="PPT Studio OSS",
    )

    prs = init_branded_presentation(theme)

    # Slide 1: Minimal Dark Editorial Split Cover (<= 105 chars, <= 6 textboxes)
    slide_cover_editorial_split(
        prs,
        theme,
        eyebrow="星云数据 · 2026 年度汇报",
        title_line1="核心指标稳步抬升",
        title_line2="交付效率同比翻倍",
        subtitle="PPT Studio 开源引擎原生可编辑演示样例",
        lead_lines=[],
        metrics=[],
        bottom_meta="星云数据产品部 · 2026 年 12 月",
        hero_image=hero_img,
        hero_caption="",
        speaker_notes="",
    )

    # Slide 2: KPI Ledger + Native Editable Table
    slide_kpi_ledger(
        prs,
        theme,
        part_tag="经营盘点",
        part_sub="三大业务线完成度",
        title="企业版订阅贡献超过六成收入，续费率稳定在九成以上",
        page_idx=2,
        total_pages=3,
        kpis=[
            ("年度净留存率", "118", "%", "大客户增购带动客单价提升", True),
            ("企业客户总数", "246", "家", "全年净新增付费企业 68 家", False),
            ("交付按时率", "96.4", "%", "较去年同期提高 9.2 个百分点", False),
        ],
        table_title="分产品线营收与增长明细",
        table_sub="单位：万元（示例数据）",
        headers=["产品线", "2025 年", "2026 年", "同比增速", "毛利率"],
        rows=[
            ["企业版工作台订阅", "2,180", "3,040", "+39.4%", "78%"],
            ["私有化部署套件", "890", "1,220", "+37.1%", "66%"],
            ["定制实施与培训", "410", "560", "+36.6%", "52%"],
            ["合计", "3,480", "4,820", "+38.5%", "72%"],
        ],
        col_widths=[2.40, 1.30, 1.30, 1.30, 1.25],
        highlight_last_row=True,
        bottom_notes=[
            ("01", "标准化交付见效", "私有化版本通过容器镜像打包，单次现场部署工时由 5 天压至 1 天。"),
            ("02", "续费节奏提前", "客户成功团队在到期前 60 天启动季度复盘，续费审批周期明显缩短。"),
        ],
        footnote="",
        speaker_notes="",
    )

    # Slide 3: Native Editable Column Chart Split
    slide_native_chart_split(
        prs,
        theme,
        part_tag="季度趋势",
        part_sub="逐季签约表现",
        title="下半年新版本上线后，第四季度单季签约创全年新高",
        page_idx=3,
        total_pages=3,
        chart_title="2026 年各季度签约额走势",
        chart_sub="原生可双击编辑柱状图（单位：万元）",
        categories=["第一季度", "第二季度", "第三季度", "第四季度"],
        values=[920.0, 1110.0, 1280.0, 1510.0],
        series_name="季度签约额",
        highlight_index=3,
        number_format="#,##0",
        right_big_num="+64.1",
        right_big_unit="%",
        right_big_caption="第四季度较第一季度签约增幅",
        insights=[
            ("01", "新版工作台拉动转化", "第三季度上线自动化质检后，试用转付费比例由 18% 升至 27%。"),
            ("02", "渠道伙伴贡献扩大", "区域集成商在第四季度带来 340 万元新增订单，占比达 22.5%。"),
            ("03", "明年一季度重点", "继续扩充开放接口文档与行业母版，缩短客户初次上手时间。"),
        ],
        footnote="",
        speaker_notes="",
    )

    out_pptx = full_dir / "demo_nebula_deck.pptx"
    prs.save(str(out_pptx))
    strip_spellcheck_squiggles(out_pptx)

    skeleton = {
        "version": 1,
        "title": "2026 年度产品增长与营收复盘（开源示例）",
        "targetPageCount": 3,
        "storyline": "开篇呈现核心业绩总览 → 拆解三条产品线营收与毛利 → 展示逐季增长曲线与明年重点",
        "selectedSamplePages": [1, 2, 3],
        "updatedAt": "2026-12-05 22:00",
        "slides": [
            {
                "page": 1,
                "section": "封面",
                "pageType": "封面页",
                "title": "核心指标稳步抬升，产品交付效率同比翻倍",
                "summary": "年度签约 4,820 万元，同比增长 38.6%，平均交付周期缩短至 14 天。",
                "points": ["年度签约 4,820 万元", "同比增速 38.6%", "平均交付周期 14 天"],
                "visualIdea": "左文右图深色瑞士建筑几何分割封面",
                "tone": "dark",
            },
            {
                "page": 2,
                "section": "经营盘点",
                "pageType": "对比分析页",
                "title": "企业版订阅贡献超过六成收入，续费率稳定在九成以上",
                "summary": "展示三大产品线两年对比表与净留存率指标。",
                "points": ["净留存率 118%", "企业客户 246 家", "交付按时率 96.4%"],
                "visualIdea": "左侧三指标竖排 + 右侧原生可编辑财务明细表",
                "tone": "light",
            },
            {
                "page": 3,
                "section": "季度趋势",
                "pageType": "数据图表页",
                "title": "下半年新版本上线后，第四季度单季签约创全年新高",
                "summary": "Q1 到 Q4 签约额由 920 万元增长至 1,510 万元。",
                "points": ["第四季度较第一季度增长 64.1%", "试用转付费升至 27%", "渠道订单占比 22.5%"],
                "visualIdea": "左侧原生 Excel 柱状图 + 右侧大数字与三条要点",
                "tone": "light",
            },
        ],
    }
    (proj_dir / "02_skeleton.json").write_text(
        json.dumps(skeleton, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    order_meta = {
        "slug": "demo-nebula-product-launch",
        "client": "星云数据（开源示例）",
        "topic": "2026 年度产品增长与营收复盘",
        "brief": "PPT Studio OSS 自带 3 页原生可编辑演示样例，展示瑞士精密网格皮肤、原生图表、原生表格与零拼写红线工艺。",
        "stage": "S7_DELIVERED",
        "revision_round": 0,
        "style_lock": "瑞士国际主义精密网格（Swiss Precision）",
        "runner": "manual",
        "skeleton_page_count": 3,
        "selected_sample_pages": [1, 2, 3],
        "created_at": "2026-12-05 22:00",
        "updated_at": "2026-12-05 22:00",
        "display_name": "星云数据（开源示例） - 2026 年度产品增长与营收复盘",
        "agent": "manual",
        "sessions": [],
        "client_notes": [],
    }
    (proj_dir / "order.json").write_text(
        json.dumps(order_meta, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    (proj_dir / "HANDOFF.md").write_text(
        "# Demo Project · demo-nebula-product-launch\n\n"
        "This synthetic 3-slide demo project was generated by `scripts/build_demo_deck.py`.\n"
        "Use `python bin/ppt-studio.py precheck projects/demo-nebula-product-launch/03_成稿/demo_nebula_deck.pptx` to inspect quality.\n",
        encoding="utf-8",
    )

    rc = run_precheck(out_pptx, allow_video=False)
    print(f"[DEMO] Built: {out_pptx} (precheck exit={rc})")
    return int(rc)


if __name__ == "__main__":
    raise SystemExit(build_demo())
