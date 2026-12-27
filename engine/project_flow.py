#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Runner-agnostic S1->S7 PPT project lifecycle manager for PPT Studio OSS."""

from __future__ import annotations

import contextlib
import datetime as dt
import io
import json
import os
import re
import shutil
import subprocess
import sys
import uuid
import zipfile
from pathlib import Path
from typing import Any

from engine.config import (
    REPO_ROOT,
    resolve_cloud_archive_dir,
    resolve_design_projects_dir,
    resolve_projects_dir,
    resolve_runtime_paths,
)
from engine.craft_kit import (
    apply_review_watermarks_to_dir,
    cleanup_watermarks_and_reexport_clean,
    filter_master_pptxs,
    resolve_watermark_text,
)

DIR_RAW = "00_客户原稿"
DIR_ASSETS = "01_图片素材"
DIR_SAMPLE = "02_样稿"
DIR_FULL = "03_成稿"
DIR_REVISIONS = "04_修改记录"

STAGE_LABELS: dict[str, str] = {
    "S1_INTAKE_OUTLINE": "规划页面骨架",
    "S1B_WAIT_SKELETON_APPROVAL": "待确认页面骨架",
    "S2_P1P2_SAMPLE": "制作样稿中",
    "S3_WAIT_P1P2_APPROVAL": "待确认样稿",
    "S4_FULL_DECK": "制作全本成稿中",
    "S5_WAIT_CLIENT_FEEDBACK": "待审核与反馈",
    "S6_CLIENT_REVISION": "按意见修改中",
    "S7_DELIVERED": "已交付归档",
}

ACTIVE_STAGES = {
    "S1_INTAKE_OUTLINE",
    "S1B_WAIT_SKELETON_APPROVAL",
    "S2_P1P2_SAMPLE",
    "S3_WAIT_P1P2_APPROVAL",
    "S4_FULL_DECK",
    "S5_WAIT_CLIENT_FEEDBACK",
    "S6_CLIENT_REVISION",
}

DEFAULT_ORDER_RULES: dict[str, bool] = {
    "no_speaker_notes": True,
    "no_header_chrome": True,
    "pure_chinese": True,
    "flat_copy": True,
    "no_duplication": True,
    "no_red_squiggles": True,
    "allow_video": False,
}


def now_str() -> str:
    return dt.datetime.now().strftime("%Y-%m-%d %H:%M")


def sanitize_part(raw: str) -> str:
    clean = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "-", raw.strip())
    clean = re.sub(r"\s+", "-", clean)
    clean = re.sub(r"-{2,}", "-", clean).strip(" .-_")
    return clean


def build_project_slug(
    client: str,
    topic: str,
    custom_slug: str = "",
    project_type: str = "ppt",
) -> str:
    today = dt.datetime.now().strftime("%Y-%m-%d")
    projects_dir = resolve_design_projects_dir() if project_type == "design" else resolve_projects_dir()
    projects_dir.mkdir(parents=True, exist_ok=True)

    if custom_slug.strip():
        stem = sanitize_part(custom_slug)
        if not stem:
            stem = f"{'design' if project_type == 'design' else 'ppt'}-{dt.datetime.now().strftime('%H%M')}"
        base = stem[:72] if re.match(r"^(\d{4}-\d{2}-\d{2}_|\d{8}-)", stem) else f"{today}_{stem[:60]}"
    else:
        c = sanitize_part(client)
        t = sanitize_part(topic)
        if c and t:
            combined = t if (t == c or t.startswith(f"{c}-") or t.startswith(f"{c}_")) else f"{c}-{t}"
        else:
            combined = c or t or f"{'design' if project_type == 'design' else 'ppt'}-{dt.datetime.now().strftime('%H%M')}"
        base = f"{today}_{combined[:52].rstrip(' .-_')}"

    candidate = base
    idx = 2
    while (projects_dir / candidate).exists():
        candidate = f"{base}-{idx}"
        idx += 1
    return candidate


def resolve_subdir(order_dir: Path, primary: str, *fallbacks: str, create: bool = False) -> Path:
    for name in (primary, *fallbacks):
        p = order_dir / name
        if p.exists():
            return p
    target = order_dir / primary
    if create:
        target.mkdir(parents=True, exist_ok=True)
    return target


def load_template_md(name: str, replacements: dict[str, str]) -> str:
    tpl_path = REPO_ROOT / "workflows" / "templates" / name
    if not tpl_path.exists():
        return ""
    text = tpl_path.read_text(encoding="utf-8")
    for k, v in replacements.items():
        text = text.replace(f"{{{{{k}}}}}", v)
    return text


def discover_projects(project_type: str = "all") -> list[tuple[Path, dict[str, Any]]]:
    roots: list[tuple[Path, str]] = []
    if project_type in ("all", "ppt"):
        roots.append((resolve_projects_dir(), "ppt"))
    if project_type in ("all", "design"):
        roots.append((resolve_design_projects_dir(), "design"))

    found: list[tuple[Path, dict[str, Any]]] = []
    seen_dirs: set[Path] = set()
    for root_dir, default_type in roots:
        if not root_dir.exists():
            continue
        for meta_file in sorted(root_dir.glob("*/order.json")):
            parent = meta_file.parent.resolve()
            if parent in seen_dirs:
                continue
            seen_dirs.add(parent)
            try:
                data = json.loads(meta_file.read_text(encoding="utf-8"))
                data.setdefault("slug", meta_file.parent.name)
                data.setdefault("project_type", default_type)
                found.append((meta_file.parent, data))
            except Exception:
                continue
    found.sort(key=lambda pair: str(pair[1].get("updated_at") or ""), reverse=True)
    return found


def find_project(slug: str) -> tuple[Path, dict[str, Any]]:
    for proj_dir, data in discover_projects("all"):
        if data.get("slug") == slug or proj_dir.name == slug:
            return proj_dir, data
    raise FileNotFoundError(f"Project not found: {slug}")


def pick_default_sample_pages(slides: list[dict[str, Any]], count: int = 3) -> list[int]:
    if not slides:
        return []
    total = len(slides)
    want = min(count, total)
    picked = [int(slides[0].get("page") or 1)]
    non_cover: list[int] = []
    for idx, s in enumerate(slides):
        if idx == 0:
            continue
        pt = str(s.get("pageType") or "").strip()
        if idx == total - 1 and ("封底" in pt or "致谢" in pt or "closing" in pt.lower()):
            continue
        non_cover.append(int(s.get("page") or idx + 1))
    if non_cover:
        slots = want - len(picked)
        if slots == 1:
            picked.append(non_cover[len(non_cover) // 2])
        elif slots >= 2:
            step = max(1, len(non_cover) // (slots + 1))
            for k in range(1, slots + 1):
                cand = non_cover[min(len(non_cover) - 1, k * step)]
                if cand not in picked:
                    picked.append(cand)
    for s in slides:
        p = int(s.get("page") or 0)
        if len(picked) >= want:
            break
        if p and p not in picked:
            picked.append(p)
    return sorted(picked[:want])


def render_outline_from_skeleton(skel: dict[str, Any], data: dict[str, Any]) -> str:
    slides = skel.get("slides") or []
    picked = skel.get("selectedSamplePages") or pick_default_sample_pages(slides, 3)
    lines = [
        f"# Deck Outline · {data.get('topic') or skel.get('title') or data.get('slug')}",
        "",
        f"- **Project**: `{data.get('slug')}` | **Client**: `{data.get('client', '')}`",
        f"- **Total Slides**: `{len(slides)}` | **Selected Sample Pages**: `{', '.join(f'P{p}' for p in picked)}`",
        f"- **Updated**: `{now_str()}`",
        "",
    ]
    if skel.get("storyline"):
        lines.extend(["## Storyline", "", str(skel["storyline"]).strip(), ""])
    lines.extend(["## Slide-by-Slide Skeleton", ""])
    for idx, s in enumerate(slides, 1):
        pnum = int(s.get("page") or idx)
        mark = " [SAMPLE]" if pnum in picked else ""
        lines.append(f"### Slide {pnum} · {s.get('pageType') or 'Content'}{mark}")
        if s.get("section"):
            lines.append(f"- **Section**: {s['section']}")
        lines.append(f"- **Title**: {s.get('title') or ''}")
        if s.get("summary"):
            lines.append(f"- **Summary**: {s['summary']}")
        for pt in s.get("points") or []:
            lines.append(f"  - {pt}")
        if s.get("visualIdea"):
            lines.append(f"- **Visual & Layout**: {s['visualIdea']}")
        lines.append("")
    return "\n".join(lines)


def format_iron_rules(data: dict[str, Any]) -> str:
    rules = {**DEFAULT_ORDER_RULES, **(data.get("rules") or {})}
    return "\n".join([
        f"  1. **Zero AI Header Chrome (Highest Priority)**: {'Single clean main title only — NO subtitle stacked beneath main title, NO corner page-number badges (03/12, P03), NO top-left chapter/section eyebrow tags, and NO unrequested bottom footer bars.' if rules.get('no_header_chrome', True) else 'Header/page-number chrome permitted as requested.'}",
        f"  2. **Speaker Notes**: {'Keep slide.notes_slide completely empty.' if rules.get('no_speaker_notes', True) else 'Write concise presenter notes as requested.'}",
        f"  3. **Language Consistency**: {'Pure target language (no redundant decorative bilingual tails).' if rules.get('pure_chinese', True) else 'Bilingual subtitles permitted.'}",
        f"  4. **Direct Anti-AI Copy**: {'Concise executive phrasing; avoid buzzwords and repetitive summary+detail templates.' if rules.get('flat_copy', True) else 'Clear professional copy.'}",
        f"  5. **Single-Expression Discipline**: {'Never repeat chart/table data verbatim in adjacent bullets; avoid monotonous rounded card walls.' if rules.get('no_duplication', True) else 'Avoid redundant repetition.'}",
        f"  6. **Zero Red Spellcheck Squiggles**: {'Call engine.craft_kit.strip_spellcheck_squiggles(pptx) before saving; keep core charts and tables native editable.' if rules.get('no_red_squiggles', True) else 'Keep charts and tables native editable.'}",
        f"  7. **Static-First Media**: {'Zero embedded .mp4/.mov video files unless explicitly allowed.' if not rules.get('allow_video', False) else 'Lightweight video permitted.'}",
        "  8. **Aesthetic Mastercraft**: Prioritize rich supporting imagery, golden-ratio asymmetry, light/shadow contrast, spatial layering, and crisp texture.",
        "  9. **Pre-Archive Review Watermark**: All sample decks (`02_样稿/`) and pre-approval full/revision decks (`03_成稿/`, `04_修改记录/`) are automatically stamped with dual-contrast diagonal watermarks (PNG/JPG/PDF + sibling `*_水印预览版.pptx`) upon `gate`; clean watermark-free final PDF/PNGs are automatically re-exported on `deliver` (`S7_DELIVERED`).",
    ])


def write_handoff(proj_dir: Path, data: dict[str, Any]) -> Path:
    slug = data["slug"]
    stage = data.get("stage", "S1_INTAKE_OUTLINE")
    proj_str = str(proj_dir.resolve())
    cli_script = str((REPO_ROOT / "bin" / "ppt-studio.py").resolve())

    raw_name = resolve_subdir(proj_dir, DIR_RAW, "00_raw").name
    sample_name = resolve_subdir(proj_dir, DIR_SAMPLE, "03_sample_p1p2").name
    assets_name = resolve_subdir(proj_dir, DIR_ASSETS, "assets").name
    full_name = resolve_subdir(proj_dir, DIR_FULL, "04_full_deck").name
    rev_name = resolve_subdir(proj_dir, DIR_REVISIONS, "05_revisions").name

    notes = []
    if data.get("brief"):
        notes.append(f"- **Initial Brief**: {data['brief']}")
    for n in data.get("client_notes") or []:
        notes.append(f"- **[{n.get('at', '')}] ({n.get('stage', '')})**: {n.get('note', '')}")
    client_notes_md = "\n".join(notes) if notes else f"- Review raw materials inside `{proj_str}/{raw_name}/`."

    tpl = data.get("template_selection")
    tpl_lock = ""
    if isinstance(tpl, dict) and tpl:
        tpl_lock = f"- **Selected Template**: `{tpl.get('name') or tpl.get('id')}`\n"
        if tpl.get("pptxPath"):
            tpl_lock += f"- **Template PPTX**: `{tpl['pptxPath']}`\n"

    is_design = data.get("project_type") == "design"
    if is_design:
        if data.get("design_category"):
            tpl_lock += f"- **Design Category**: `{data['design_category']}`\n"
        if data.get("design_spec"):
            tpl_lock += f"- **Dimensions & Print/Export Spec**: {data['design_spec']}\n"
    selected_tks = data.get("selected_toolkits") or []
    if selected_tks:
        tpl_lock += f"- **Mounted Aesthetic Toolkits**: `{', '.join(str(x) for x in selected_tks)}`\n"

    picked = data.get("selected_sample_pages") or [1, 2, 3]
    if is_design:
        if stage == "S2_P1P2_SAMPLE":
            next_action = (
                f"1. Inspect `{proj_str}/{raw_name}/` & `{proj_str}/{assets_name}/` (Visual Design projects skip slide skeleton).\n"
                f"2. Produce high-craft visual design draft(s) matching the category spec into `{proj_str}/{sample_name}/` (PNG/JPG/PDF/SVG).\n"
                f"3. Visually verify every draft image and run `python \"{cli_script}\" gate \"{slug}\"`."
            )
        elif stage == "S4_FULL_DECK":
            next_action = (
                f"1. Lock the approved direction from `{proj_str}/{sample_name}/` and output full high-res deliverable(s) into `{proj_str}/{full_name}/`.\n"
                f"2. Visually verify and run `python \"{cli_script}\" gate \"{slug}\"`."
            )
        elif stage == "S6_CLIENT_REVISION":
            rev = int(data.get("revision_round", 1))
            next_action = (
                f"1. Read `{proj_str}/{rev_name}/第{rev}轮修改意见.md` and apply targeted visual revisions.\n"
                f"2. Save updated deliverables into `{proj_str}/{rev_name}/第{rev}轮修改成稿/` and run `python \"{cli_script}\" gate \"{slug}\"`."
            )
        else:
            next_action = f"Current stage: {STAGE_LABELS.get(stage, stage)}."
    elif stage == "S1_INTAKE_OUTLINE":
        next_action = (
            f"1. Inspect `{proj_str}/{raw_name}/` and summarize facts in `{proj_str}/01_intake_brief.md`.\n"
            f"2. Generate structured slide skeleton JSON into `{proj_str}/02_skeleton.json` (fields: `version`, `title`, `targetPageCount`, `storyline`, `selectedSamplePages`, `slides`) and sync `02_outline.md`.\n"
            f"3. Do NOT build `.pptx` yet; run `python \"{cli_script}\" gate \"{slug}\"`."
        )
    elif stage == "S2_P1P2_SAMPLE":
        next_action = (
            f"1. Read `{proj_str}/02_skeleton.json` and build ONLY the selected sample slides ({picked}) into `{proj_str}/{sample_name}/` with locked `{sample_name}/theme_tokens.py`.\n"
            f"2. Export 144 DPI PNGs + contact sheet, run `python \"{cli_script}\" gate \"{slug}\"`."
        )
    elif stage == "S4_FULL_DECK":
        next_action = (
            f"1. Reuse `{proj_str}/{sample_name}/theme_tokens.py` and build the complete deck matching `02_skeleton.json` into `{proj_str}/{full_name}/`.\n"
            f"2. Export PDF + 144 DPI PNGs + overview contact sheet, verify visually, then run `python \"{cli_script}\" gate \"{slug}\"`."
        )
    elif stage == "S6_CLIENT_REVISION":
        rev = int(data.get("revision_round", 1))
        next_action = (
            f"1. Read `{proj_str}/{rev_name}/第{rev}轮修改意见.md` and preserve any user-edited `.pptx` without blind overwrite.\n"
            f"2. Save revised deliverables into `{proj_str}/{rev_name}/第{rev}轮修改成稿/` and run `python \"{cli_script}\" gate \"{slug}\"`."
        )
    else:
        next_action = f"Current stage: {STAGE_LABELS.get(stage, stage)}."

    read_list = "\n".join([
        f"- `{proj_str}/HANDOFF.md`",
        f"- `{proj_str}/{raw_name}/`",
        f"- `{proj_str}/01_intake_brief.md`",
        f"- `{proj_str}/02_skeleton.json`",
        f"- `{proj_str}/02_outline.md`",
    ])

    content = load_template_md(
        "HANDOFF.template.md",
        {
            "ORDER_SLUG": slug,
            "ORDER_DIR": proj_str,
            "FLOW_SCRIPT": cli_script,
            "CLIENT_NAME": str(data.get("client") or ""),
            "TOPIC": str(data.get("topic") or slug),
            "STAGE": stage,
            "STAGE_LABEL": STAGE_LABELS.get(stage, stage),
            "REVISION_ROUND": str(data.get("revision_round", 0)),
            "WORKTREE_PATH": str(data.get("worktree_path") or REPO_ROOT),
            "UPDATED_AT": now_str(),
            "CLIENT_NOTES": client_notes_md,
            "STYLE_LOCK": str(data.get("style_lock") or "To be locked during sample stage"),
            "TEMPLATE_LOCK": tpl_lock,
            "IRON_RULES": format_iron_rules(data),
            "NEXT_ACTION": next_action,
            "READ_LIST": read_list,
            "SAMPLE_DIR": sample_name,
            "ASSETS_DIR": assets_name,
            "REV_DIR": rev_name,
        },
    )
    handoff_path = proj_dir / "HANDOFF.md"
    handoff_path.write_text(content, encoding="utf-8")
    return handoff_path


def save_project(proj_dir: Path, data: dict[str, Any]) -> None:
    data["updated_at"] = now_str()
    (proj_dir / "order.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    write_handoff(proj_dir, data)


def create_project(
    client: str,
    topic: str,
    slug: str = "",
    brief: str = "",
    style: str = "",
    assets_dir: Path | None = None,
    template_selection: dict[str, Any] | None = None,
    rules: dict[str, bool] | None = None,
    runner: str = "manual",
    project_type: str = "ppt",
    design_category: str = "",
    design_spec: str = "",
    selected_toolkits: list[str] | None = None,
) -> tuple[Path, dict[str, Any]]:
    ptype = "design" if project_type == "design" else "ppt"
    final_slug = build_project_slug(client, topic, slug, project_type=ptype)
    base_root = resolve_design_projects_dir() if ptype == "design" else resolve_projects_dir()
    proj_dir = (base_root / final_slug).resolve()
    proj_dir.mkdir(parents=True, exist_ok=True)
    for sub in (DIR_RAW, DIR_ASSETS, DIR_SAMPLE, DIR_FULL, DIR_REVISIONS):
        (proj_dir / sub).mkdir(parents=True, exist_ok=True)

    merged_rules = {**DEFAULT_ORDER_RULES, **(rules or {})}
    initial_stage = "S2_P1P2_SAMPLE" if ptype == "design" else "S1_INTAKE_OUTLINE"
    data: dict[str, Any] = {
        "slug": final_slug,
        "project_type": ptype,
        "design_category": design_category if ptype == "design" else "",
        "design_spec": design_spec if ptype == "design" else "",
        "selected_toolkits": list(selected_toolkits or []),
        "client": client,
        "topic": topic,
        "brief": brief,
        "stage": initial_stage,
        "revision_round": 0,
        "style_lock": style or (template_selection.get("name", "") if template_selection else ""),
        "template_selection": template_selection,
        "rules": merged_rules,
        "skeleton_page_count": 0,
        "selected_sample_pages": [],
        "storage_mode": "design_projects_direct" if ptype == "design" else "projects_direct",
        "order_dir": str(proj_dir),
        "runner": runner,
        "worktree_id": None,
        "worktree_name": None,
        "worktree_path": str(REPO_ROOT),
        "display_name": f"{client}-{topic}"[:36],
        "agent": runner,
        "created_at": now_str(),
        "updated_at": now_str(),
        "client_notes": [],
        "sessions": [],
    }

    repl = {"ORDER_SLUG": final_slug, "CLIENT_NAME": client, "TOPIC": topic, "UPDATED_AT": now_str()}
    if not (proj_dir / "01_intake_brief.md").exists():
        (proj_dir / "01_intake_brief.md").write_text(load_template_md("01_intake_brief.template.md", repl), encoding="utf-8")
    if ptype != "design" and not (proj_dir / "02_outline.md").exists():
        (proj_dir / "02_outline.md").write_text(load_template_md("02_outline.template.md", repl), encoding="utf-8")
    if brief:
        (proj_dir / DIR_RAW / "客户原始需求.md").write_text(
            f"# Project Brief\n\n- Client: {client}\n- Topic: {topic}\n- Created: {now_str()}\n\n{brief}\n",
            encoding="utf-8",
        )
    if assets_dir and assets_dir.exists():
        dst_raw = proj_dir / DIR_RAW
        if assets_dir.is_file():
            shutil.copy2(assets_dir, dst_raw / assets_dir.name)
        else:
            for item in assets_dir.iterdir():
                target = dst_raw / item.name
                if item.is_dir():
                    shutil.copytree(item, target, dirs_exist_ok=True)
                else:
                    shutil.copy2(item, target)

    save_project(proj_dir, data)
    return proj_dir, data


def save_skeleton(slug: str, skel_input: dict[str, Any]) -> tuple[Path, dict[str, Any], dict[str, Any]]:
    proj_dir, data = find_project(slug)
    raw_slides = skel_input.get("slides") or []
    slides: list[dict[str, Any]] = []
    for idx, s in enumerate(raw_slides, 1):
        if not isinstance(s, dict):
            continue
        title = str(s.get("title") or "").strip()
        if not title:
            continue
        slides.append({
            "page": idx,
            "section": str(s.get("section") or "").strip(),
            "pageType": str(s.get("pageType") or "核心观点页").strip(),
            "title": title,
            "summary": str(s.get("summary") or "").strip(),
            "points": [str(x).strip() for x in (s.get("points") or []) if str(x).strip()],
            "visualIdea": str(s.get("visualIdea") or "").strip(),
            "tone": "dark" if s.get("tone") == "dark" else "light",
            "notes": str(s.get("notes") or "").strip(),
        })
    if not slides:
        raise ValueError("Skeleton must contain at least one slide with a non-empty title.")

    raw_picked = [int(p) for p in (skel_input.get("selectedSamplePages") or []) if str(p).isdigit() and 1 <= int(p) <= len(slides)]
    picked = sorted(set(raw_picked)) if raw_picked else pick_default_sample_pages(slides, 3)

    saved: dict[str, Any] = {
        "version": int(skel_input.get("version") or 1),
        "title": str(skel_input.get("title") or data.get("topic") or slug).strip(),
        "targetPageCount": len(slides),
        "storyline": str(skel_input.get("storyline") or "").strip(),
        "selectedSamplePages": picked,
        "updatedAt": now_str(),
        "slides": slides,
    }
    (proj_dir / "02_skeleton.json").write_text(json.dumps(saved, ensure_ascii=False, indent=2), encoding="utf-8")
    (proj_dir / "02_outline.md").write_text(render_outline_from_skeleton(saved, data), encoding="utf-8")

    data["skeleton_page_count"] = len(slides)
    data["selected_sample_pages"] = picked
    if data.get("stage") == "S1_INTAKE_OUTLINE":
        data["stage"] = "S1B_WAIT_SKELETON_APPROVAL"
    save_project(proj_dir, data)
    return proj_dir, data, saved


def _audit_deck(
    pptx_path: Path,
    allow_video: bool = False,
    allow_chrome: bool = False,
) -> tuple[bool, str]:
    from engine.precheck import run_precheck

    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        rc = run_precheck(pptx_path, allow_video=allow_video, allow_chrome=allow_chrome)
    report = buf.getvalue().strip()
    return rc == 0 and "[FAIL]" not in report, report


DESIGN_DELIVERABLE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".pdf", ".svg", ".ai", ".psd", ".docx", ".html"}


def _list_design_deliverables(target_dir: Path) -> list[Path]:
    if not target_dir.exists():
        return []
    out: list[Path] = []
    for p in sorted(target_dir.rglob("*")):
        if p.is_file() and not p.name.startswith("~$") and p.suffix.lower() in DESIGN_DELIVERABLE_EXTS:
            out.append(p)
    return out


def run_quality_gate(
    slug: str,
    allow_video: bool = False,
    style_lock: str = "",
    watermark_text: str = "",
) -> dict[str, Any]:
    proj_dir, data = find_project(slug)
    stage = data.get("stage", "S1_INTAKE_OUTLINE")
    is_design = data.get("project_type") == "design"
    if style_lock:
        data["style_lock"] = style_lock

    if stage == "S1_INTAKE_OUTLINE":
        if is_design:
            data["stage"] = "S2_P1P2_SAMPLE"
            save_project(proj_dir, data)
            return {"ok": True, "stage": data["stage"], "report": "[PASS] Visual design project skips skeleton and enters sample stage.", "order": data}
        skel_path = proj_dir / "02_skeleton.json"
        if not skel_path.exists():
            return {"ok": False, "stage": stage, "report": f"[FAIL] Missing {skel_path}"}
        skel = json.loads(skel_path.read_text(encoding="utf-8"))
        _, data, saved = save_skeleton(slug, skel)
        return {
            "ok": True,
            "stage": data["stage"],
            "report": f"[PASS] Skeleton verified ({len(saved['slides'])} slides, sample pages={saved['selectedSamplePages']}).",
            "order": data,
        }

    if stage == "S2_P1P2_SAMPLE":
        sample_dir = resolve_subdir(proj_dir, DIR_SAMPLE, "03_sample_p1p2")
        pptxs = filter_master_pptxs(sample_dir.glob("*.pptx"))
        if pptxs:
            allow_chrome = not bool((data.get("rules") or {}).get("no_header_chrome", True))
            ok, report = _audit_deck(pptxs[-1], allow_video=allow_video, allow_chrome=allow_chrome)
            if not ok:
                return {"ok": False, "stage": stage, "report": report}
        elif is_design:
            design_files = _list_design_deliverables(sample_dir)
            if not design_files:
                return {"ok": False, "stage": stage, "report": f"[FAIL] No visual design sample files found in {sample_dir}"}
            report = f"[PASS] Visual design sample deliverables verified ({len(design_files)} file(s))."
        else:
            return {"ok": False, "stage": stage, "report": f"[FAIL] No sample .pptx found in {sample_dir}"}
        wm_text = resolve_watermark_text("sample", watermark_text or str(data.get("watermark_text") or ""))
        wm_res = apply_review_watermarks_to_dir(sample_dir, wm_text, create_pptx_copy=bool(pptxs))
        wm_line = (
            f"[WATERMARK] Sample review watermark applied ({wm_text}): "
            f"images_stamped={wm_res['images_stamped']}, pdfs_stamped={wm_res['pdfs_stamped']}, "
            f"preview_pptx={Path(wm_res['watermarked_pptx']).name if wm_res['watermarked_pptx'] else 'none'}"
        )
        data["stage"] = "S3_WAIT_P1P2_APPROVAL"
        data["watermarked"] = True
        data["watermark_text"] = wm_text
        save_project(proj_dir, data)
        return {"ok": True, "stage": data["stage"], "report": f"{report}\n{wm_line}", "watermark": wm_res, "order": data}

    if stage == "S3_WAIT_P1P2_APPROVAL":
        sample_dir = resolve_subdir(proj_dir, DIR_SAMPLE, "03_sample_p1p2")
        wm_text = resolve_watermark_text("sample", watermark_text or str(data.get("watermark_text") or ""))
        wm_res = apply_review_watermarks_to_dir(sample_dir, wm_text, create_pptx_copy=not is_design)
        data["watermarked"] = True
        save_project(proj_dir, data)
        return {
            "ok": True,
            "stage": stage,
            "report": f"[PASS] Sample review watermarks verified ({wm_text}): images_stamped={wm_res['images_stamped']}, pdfs_stamped={wm_res['pdfs_stamped']}.",
            "watermark": wm_res,
            "order": data,
        }

    if stage == "S4_FULL_DECK":
        full_dir = resolve_subdir(proj_dir, DIR_FULL, "04_full_deck")
        pptxs = filter_master_pptxs(full_dir.glob("*.pptx"))
        if pptxs:
            allow_chrome = not bool((data.get("rules") or {}).get("no_header_chrome", True))
            ok, report = _audit_deck(pptxs[-1], allow_video=allow_video, allow_chrome=allow_chrome)
            if not ok:
                return {"ok": False, "stage": stage, "report": report}
        elif is_design:
            design_files = _list_design_deliverables(full_dir)
            if not design_files:
                return {"ok": False, "stage": stage, "report": f"[FAIL] No visual design deliverables found in {full_dir}"}
            report = f"[PASS] Visual design full deliverables verified ({len(design_files)} file(s))."
        else:
            return {"ok": False, "stage": stage, "report": f"[FAIL] No full deck .pptx found in {full_dir}"}
        wm_text = resolve_watermark_text("review", watermark_text or str(data.get("watermark_text") or ""))
        wm_res = apply_review_watermarks_to_dir(full_dir, wm_text, create_pptx_copy=bool(pptxs))
        wm_line = (
            f"[WATERMARK] Pre-archive review watermark applied ({wm_text}): "
            f"images_stamped={wm_res['images_stamped']}, pdfs_stamped={wm_res['pdfs_stamped']}, "
            f"preview_pptx={Path(wm_res['watermarked_pptx']).name if wm_res['watermarked_pptx'] else 'none'}"
        )
        data["stage"] = "S5_WAIT_CLIENT_FEEDBACK"
        data["watermarked"] = True
        save_project(proj_dir, data)
        return {"ok": True, "stage": data["stage"], "report": f"{report}\n{wm_line}", "watermark": wm_res, "order": data}

    if stage == "S6_CLIENT_REVISION":
        rev = int(data.get("revision_round", 1))
        rev_root = resolve_subdir(proj_dir, DIR_REVISIONS, "05_revisions")
        rev_dir = resolve_subdir(rev_root, f"第{rev}轮修改成稿", f"r{rev}_deliverable")
        target_wm_dir = rev_dir
        pptxs = filter_master_pptxs(rev_dir.glob("*.pptx")) if rev_dir.exists() else []
        if not pptxs and not is_design:
            full_dir = resolve_subdir(proj_dir, DIR_FULL, "04_full_deck")
            pptxs = filter_master_pptxs(full_dir.glob("*.pptx"))
            target_wm_dir = full_dir
        if pptxs:
            allow_chrome = not bool((data.get("rules") or {}).get("no_header_chrome", True))
            ok, report = _audit_deck(pptxs[-1], allow_video=allow_video, allow_chrome=allow_chrome)
            if not ok:
                return {"ok": False, "stage": stage, "report": report}
        elif is_design:
            design_files = _list_design_deliverables(rev_dir) if rev_dir.exists() else []
            if not design_files:
                full_dir = resolve_subdir(proj_dir, DIR_FULL, "04_full_deck")
                design_files = _list_design_deliverables(full_dir)
                target_wm_dir = full_dir
            if not design_files:
                return {"ok": False, "stage": stage, "report": f"[FAIL] No revised visual design files found for round {rev}"}
            report = f"[PASS] Visual design round {rev} deliverables verified ({len(design_files)} file(s))."
        else:
            return {"ok": False, "stage": stage, "report": f"[FAIL] No revised .pptx found for round {rev}"}
        wm_text = resolve_watermark_text("review", watermark_text or str(data.get("watermark_text") or ""))
        wm_res = apply_review_watermarks_to_dir(target_wm_dir, wm_text, create_pptx_copy=bool(pptxs))
        wm_line = (
            f"[WATERMARK] Round {rev} review watermark applied ({wm_text}): "
            f"images_stamped={wm_res['images_stamped']}, pdfs_stamped={wm_res['pdfs_stamped']}, "
            f"preview_pptx={Path(wm_res['watermarked_pptx']).name if wm_res['watermarked_pptx'] else 'none'}"
        )
        data["stage"] = "S5_WAIT_CLIENT_FEEDBACK"
        data["watermarked"] = True
        save_project(proj_dir, data)
        return {"ok": True, "stage": data["stage"], "report": f"{report}\n{wm_line}", "watermark": wm_res, "order": data}

    if stage == "S5_WAIT_CLIENT_FEEDBACK":
        wm_text = resolve_watermark_text("review", watermark_text or str(data.get("watermark_text") or ""))
        full_dir = resolve_subdir(proj_dir, DIR_FULL, "04_full_deck")
        targets: list[Path] = [full_dir] if full_dir.exists() else []
        rev = int(data.get("revision_round") or 0)
        if rev > 0:
            rev_root = resolve_subdir(proj_dir, DIR_REVISIONS, "05_revisions")
            rev_dir = resolve_subdir(rev_root, f"第{rev}轮修改成稿", f"r{rev}_deliverable")
            if rev_dir.exists():
                targets.append(rev_dir)
        reports = [apply_review_watermarks_to_dir(td, wm_text, create_pptx_copy=True) for td in targets]
        data["watermarked"] = True
        save_project(proj_dir, data)
        return {
            "ok": True,
            "stage": stage,
            "report": f"[PASS] Pre-archive review watermarks verified across {len(reports)} directory(ies) ({wm_text}).",
            "watermarks": reports,
            "order": data,
        }

    return {"ok": True, "stage": stage, "report": f"[INFO] Stage {stage} requires no gate transition.", "order": data}


def watermark_project(
    slug: str,
    stage: str = "all",
    text: str = "",
    *,
    create_pptx_copy: bool = True,
    force: bool = False,
) -> dict[str, Any]:
    proj_dir, data = find_project(slug)
    cur_stage = data.get("stage", "S1_INTAKE_OUTLINE")
    if cur_stage == "S7_DELIVERED" and not force:
        return {
            "ok": True,
            "slug": slug,
            "stage": cur_stage,
            "skipped": True,
            "message": "Project is already S7_DELIVERED (clean unwatermarked final archive). Pass force=True to override.",
            "results": [],
        }

    targets: list[tuple[Path, str]] = []
    sample_dir = resolve_subdir(proj_dir, DIR_SAMPLE, "03_sample_p1p2")
    full_dir = resolve_subdir(proj_dir, DIR_FULL, "04_full_deck")
    rev_root = resolve_subdir(proj_dir, DIR_REVISIONS, "05_revisions")

    if stage in ("auto", "sample", "all") and sample_dir.exists():
        if stage in ("sample", "all") or cur_stage in ("S2_P1P2_SAMPLE", "S3_WAIT_P1P2_APPROVAL"):
            targets.append((sample_dir, resolve_watermark_text("sample", text or str(data.get("watermark_text") or ""))))
    if stage in ("auto", "full", "all"):
        if full_dir.exists() and (stage in ("full", "all") or cur_stage in ("S4_FULL_DECK", "S5_WAIT_CLIENT_FEEDBACK", "S6_CLIENT_REVISION")):
            targets.append((full_dir, resolve_watermark_text("review", text or str(data.get("watermark_text") or ""))))
        if rev_root.exists() and (stage in ("full", "all") or cur_stage in ("S5_WAIT_CLIENT_FEEDBACK", "S6_CLIENT_REVISION")):
            for child in sorted(rev_root.iterdir()):
                if child.is_dir() and re.match(r"^(?:第\d+轮修改成稿|r\d+_deliverable|R\d+)$", child.name, re.I):
                    targets.append((child, resolve_watermark_text("review", text or str(data.get("watermark_text") or ""))))

    results = [
        apply_review_watermarks_to_dir(td, wm_text, create_pptx_copy=create_pptx_copy, force=force)
        for td, wm_text in targets
    ]
    if results:
        data["watermarked"] = True
        if text:
            data["watermark_text"] = text
        save_project(proj_dir, data)
    return {
        "ok": True,
        "slug": slug,
        "stage": cur_stage,
        "results": results,
        "order": data,
    }


def transition_handoff(
    slug: str,
    target_stage: str,
    feedback: str = "",
    sample_pages: list[int] | None = None,
) -> dict[str, Any]:
    proj_dir, data = find_project(slug)
    rev_root = resolve_subdir(proj_dir, DIR_REVISIONS, "05_revisions", create=True)

    if target_stage == "skeleton":
        data["stage"] = "S1_INTAKE_OUTLINE"
        if feedback:
            data.setdefault("client_notes", []).append({"at": now_str(), "stage": "骨架调整", "note": feedback})
    elif target_stage == "sample":
        if sample_pages:
            data["selected_sample_pages"] = sorted(set(sample_pages))
            skel_p = proj_dir / "02_skeleton.json"
            if skel_p.exists():
                skel = json.loads(skel_p.read_text(encoding="utf-8"))
                skel["selectedSamplePages"] = data["selected_sample_pages"]
                skel["updatedAt"] = now_str()
                skel_p.write_text(json.dumps(skel, ensure_ascii=False, indent=2), encoding="utf-8")
                (proj_dir / "02_outline.md").write_text(render_outline_from_skeleton(skel, data), encoding="utf-8")
        data["stage"] = "S2_P1P2_SAMPLE"
        if feedback:
            data.setdefault("client_notes", []).append({"at": now_str(), "stage": "选页打样", "note": feedback})
    elif target_stage == "sample-redo":
        data["stage"] = "S2_P1P2_SAMPLE"
        if feedback:
            data.setdefault("client_notes", []).append({"at": now_str(), "stage": "样稿重调", "note": feedback})
    elif target_stage == "full":
        data["stage"] = "S4_FULL_DECK"
        if feedback:
            data.setdefault("client_notes", []).append({"at": now_str(), "stage": "确认制作全本", "note": feedback})
    elif target_stage == "revise":
        rev = int(data.get("revision_round", 0)) + 1
        data["revision_round"] = rev
        data["stage"] = "S6_CLIENT_REVISION"
        if feedback:
            data.setdefault("client_notes", []).append({"at": now_str(), "stage": f"第{rev}轮修改", "note": feedback})
        rev_md = rev_root / f"第{rev}轮修改意见.md"
        rev_md.write_text(
            f"# 第 {rev} 轮修改意见 · {slug}\n\n- 更新时间：{now_str()}\n\n## 客户意见\n\n{feedback or '（待补充）'}\n",
            encoding="utf-8",
        )
        (rev_root / f"第{rev}轮修改成稿").mkdir(parents=True, exist_ok=True)
    else:
        raise ValueError(f"Unsupported handoff stage: {target_stage}")

    save_project(proj_dir, data)
    handoff_path = proj_dir / "HANDOFF.md"
    return {
        "ok": True,
        "slug": slug,
        "stage": data["stage"],
        "orderDir": str(proj_dir),
        "handoffPath": str(handoff_path),
        "prompt": (
            f"Read `{handoff_path}` and execute stage `{data['stage']}` for project `{slug}`. "
            f"Read and write all files directly inside `{proj_dir}`."
        ),
        "order": data,
    }


def deliver_project(slug: str, keep_worktree: bool = False) -> dict[str, Any]:
    proj_dir, data = find_project(slug)
    orig_wid = data.get("worktree_id")
    wt_path_str = str(data.get("worktree_path") or "")

    # Strip pre-delivery review watermarks & re-export 100% clean final PDF/PNGs (master .pptx untouched!)
    clean_targets: list[Path] = []
    full_dir = resolve_subdir(proj_dir, DIR_FULL, "04_full_deck")
    if full_dir.exists():
        clean_targets.append(full_dir)
    rev_root = resolve_subdir(proj_dir, DIR_REVISIONS, "05_revisions")
    if rev_root.exists():
        rev_candidates: list[tuple[int, Path]] = []
        for child in rev_root.iterdir():
            if not child.is_dir():
                continue
            m = re.match(r"^(?:第(\d+)轮修改成稿|r(\d+)_deliverable|R(\d+))$", child.name, re.I)
            if m:
                rnum = int(m.group(1) or m.group(2) or m.group(3))
                if filter_master_pptxs(child.glob("*.pptx")):
                    rev_candidates.append((rnum, child))
        if rev_candidates:
            rev_candidates.sort(key=lambda x: x[0], reverse=True)
            clean_targets.append(rev_candidates[0][1])

    clean_reports = [cleanup_watermarks_and_reexport_clean(td, dpi=144) for td in clean_targets]

    data["stage"] = "S7_DELIVERED"
    data["watermarked"] = False
    data["clean_delivery"] = clean_reports
    data["delivered_at"] = now_str()
    data["archived_path"] = str(proj_dir.resolve())
    save_project(proj_dir, data)

    cloud_msg = "skipped (cloudArchiveDir not configured)"
    cloud_root = resolve_cloud_archive_dir()
    if cloud_root and cloud_root.parent.exists():
        dst = cloud_root / slug
        shutil.copytree(proj_dir, dst, dirs_exist_ok=True)
        cloud_msg = f"backed up to {dst}"

    wt_cleaned = False
    if orig_wid and not keep_worktree:
        orca_exe = resolve_runtime_paths().get("orca")
        if orca_exe and orca_exe.exists():
            subprocess.run(
                [str(orca_exe), "worktree", "rm", "--worktree", f"id:{orig_wid}", "--force", "--delete-branch", "--json"],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
            )
            if wt_path_str and not Path(wt_path_str).exists():
                wt_cleaned = True
                data["cleaned_worktree_id"] = orig_wid
                data["worktree_id"] = None
                data["worktree_path"] = str(REPO_ROOT)
                data["worktree_cleaned"] = True
                save_project(proj_dir, data)

    return {
        "ok": True,
        "slug": slug,
        "stage": "S7_DELIVERED",
        "archivedPath": str(proj_dir.resolve()),
        "cloudBackup": cloud_msg,
        "cleanDelivery": clean_reports,
        "worktreeCleaned": wt_cleaned or not bool(orig_wid),
        "order": data,
    }
