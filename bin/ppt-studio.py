#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Unified Agent-First CLI for PPT Studio OSS (`ppt-studio`)."""

from __future__ import annotations

import argparse
import contextlib
import io
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

from engine.config import (
    load_studio_config,
    resolve_projects_dir,
    resolve_runtime_paths,
    resolve_templates_dir,
)
from engine.craft_kit import build_contact_sheet, export_pdf_and_previews
from engine.precheck import run_precheck
from engine.project_flow import (
    ACTIVE_STAGES,
    STAGE_LABELS,
    create_project,
    deliver_project,
    discover_projects,
    find_project,
    run_quality_gate,
    save_skeleton,
    transition_handoff,
)


def _out(obj: object, as_json: bool) -> None:
    if as_json:
        print(json.dumps(obj, ensure_ascii=False, indent=2))
    elif isinstance(obj, str):
        print(obj)
    else:
        print(json.dumps(obj, ensure_ascii=False, indent=2))


def cmd_doctor(args: argparse.Namespace) -> int:
    rt = resolve_runtime_paths()
    mods = {}
    for m in ("pptx", "PIL", "lxml", "pymupdf"):
        try:
            __import__(m)
            mods[m] = True
        except Exception:
            mods[m] = False
    payload = {
        "repoRoot": str(REPO_ROOT),
        "projectsDir": str(resolve_projects_dir()),
        "templatesDir": str(resolve_templates_dir()),
        "runtime": {k: (str(v) if v else None) for k, v in rt.items()},
        "pythonPackages": mods,
        "readyForDeckBuild": bool(mods["pptx"] and mods["PIL"] and mods["lxml"]),
        "readyForPreviewExport": bool(rt.get("soffice") or (rt.get("node") and rt.get("lokit_cli"))),
    }
    _out(payload, True)
    return 0


def cmd_init(args: argparse.Namespace) -> int:
    dst = REPO_ROOT / "ppt-studio.config.json"
    src = REPO_ROOT / "ppt-studio.config.example.json"
    if dst.exists() and not args.force:
        _out({"ok": True, "status": "exists", "configPath": str(dst)}, args.json)
        return 0
    shutil.copy2(src, dst)
    _out({"ok": True, "status": "created", "configPath": str(dst)}, args.json)
    return 0


def cmd_new(args: argparse.Namespace) -> int:
    brief = args.brief or ""
    if args.brief_file:
        brief = Path(args.brief_file).read_text(encoding="utf-8")
    tpl = json.loads(Path(args.template_json).read_text(encoding="utf-8")) if args.template_json else None
    rules = json.loads(Path(args.rules_json).read_text(encoding="utf-8")) if args.rules_json else None
    assets = Path(args.assets_dir) if args.assets_dir else None

    proj_dir, data = create_project(
        client=args.client,
        topic=args.topic,
        slug=args.slug or "",
        brief=brief,
        style=args.style or "",
        assets_dir=assets,
        template_selection=tpl,
        rules=rules,
        runner=args.runner,
    )
    res = {
        "ok": True,
        "slug": data["slug"],
        "orderDir": str(proj_dir),
        "handoffPath": str(proj_dir / "HANDOFF.md"),
        "order": data,
    }
    if args.json:
        _out(res, True)
    else:
        print(f"[ORDER_SLUG] {data['slug']}")
        print(f"[OK] Project created: {proj_dir}")
        print(f"Handoff: {proj_dir / 'HANDOFF.md'}")
    return 0


def cmd_list(args: argparse.Namespace) -> int:
    items = []
    for proj_dir, data in discover_projects():
        if not args.all and data.get("stage") == "S7_DELIVERED":
            continue
        items.append({
            "slug": data["slug"],
            "client": data.get("client", ""),
            "topic": data.get("topic", ""),
            "stage": data.get("stage", ""),
            "stageLabel": STAGE_LABELS.get(data.get("stage", ""), data.get("stage", "")),
            "revisionRound": data.get("revision_round", 0),
            "skeletonPages": data.get("skeleton_page_count", 0),
            "orderDir": str(proj_dir),
            "updatedAt": data.get("updated_at", ""),
        })
    active_count = sum(1 for x in items if x["stage"] in ACTIVE_STAGES)
    _out({"activeCount": active_count, "projects": items}, True)
    return 0


def cmd_show(args: argparse.Namespace) -> int:
    proj_dir, data = find_project(args.slug)
    skel_p = proj_dir / "02_skeleton.json"
    skel = json.loads(skel_p.read_text(encoding="utf-8")) if skel_p.exists() else None
    _out({
        "ok": True,
        "orderDir": str(proj_dir),
        "handoffPath": str(proj_dir / "HANDOFF.md"),
        "order": data,
        "skeleton": skel,
    }, True)
    return 0


def cmd_skeleton(args: argparse.Namespace) -> int:
    if args.set_file:
        skel_in = json.loads(Path(args.set_file).read_text(encoding="utf-8"))
        proj_dir, data, saved = save_skeleton(args.slug, skel_in)
        _out({"ok": True, "slug": data["slug"], "stage": data["stage"], "skeleton": saved, "orderDir": str(proj_dir)}, True)
        return 0
    proj_dir, data = find_project(args.slug)
    skel_p = proj_dir / "02_skeleton.json"
    skel = json.loads(skel_p.read_text(encoding="utf-8")) if skel_p.exists() else None
    _out({"ok": True, "slug": data["slug"], "skeleton": skel}, True)
    return 0


def cmd_gate(args: argparse.Namespace) -> int:
    res = run_quality_gate(args.slug, allow_video=args.allow_video, style_lock=args.style_lock or "")
    if args.json:
        _out(res, True)
    else:
        print(res["report"])
    return 0 if res["ok"] else 1


def cmd_handoff(args: argparse.Namespace) -> int:
    fb = args.feedback or ""
    if args.feedback_file:
        fb = Path(args.feedback_file).read_text(encoding="utf-8")
    pages = [int(x.strip()) for x in (args.sample_pages or "").replace("，", ",").split(",") if x.strip().isdigit()]
    res = transition_handoff(args.slug, args.stage, feedback=fb, sample_pages=pages or None)
    _out(res, True)
    return 0


def cmd_precheck(args: argparse.Namespace) -> int:
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        rc = run_precheck(
            Path(args.pptx).resolve(),
            preview_dir=Path(args.preview_dir).resolve() if args.preview_dir else None,
            sheet_out=Path(args.sheet_out).resolve() if args.sheet_out else None,
            allow_video=args.allow_video,
        )
    report = buf.getvalue().strip()
    _out(
        {
            "ok": rc == 0,
            "exitCode": rc,
            "pptx": str(Path(args.pptx).resolve()),
            "report": report,
        },
        True,
    )
    return int(rc)


def cmd_export(args: argparse.Namespace) -> int:
    pptx = Path(args.pptx).resolve()
    pdf_p = Path(args.pdf).resolve() if args.pdf else pptx.with_suffix(".pdf")
    prev_d = Path(args.preview_dir).resolve() if args.preview_dir else (pptx.parent / "previews_144dpi")
    res = export_pdf_and_previews(
        pptx,
        pdf_path=pdf_p,
        preview_dir=prev_d,
        dpi=args.dpi,
        normalize_via_resave=args.normalize,
    )
    if args.sheet_out:
        pngs = sorted(prev_d.glob("page-*.png"))
        if pngs:
            sheet = build_contact_sheet(pngs, Path(args.sheet_out).resolve(), cols=args.cols)
            res["contact_sheet"] = str(sheet)
    _out({"ok": True, **res}, True)
    return 0


def cmd_deliver(args: argparse.Namespace) -> int:
    res = deliver_project(args.slug, keep_worktree=args.keep_worktree)
    _out(res, True)
    return 0


def cmd_serve(args: argparse.Namespace) -> int:
    studio_dir = REPO_ROOT / "studio"
    pnpm = shutil.which("pnpm.cmd") or shutil.which("pnpm") or shutil.which("npm.cmd") or shutil.which("npm")
    if not pnpm:
        raise FileNotFoundError("pnpm or npm not found in PATH.")
    env = dict(os.environ)
    env["PPT_STUDIO_PORT"] = str(args.port)
    env["PPT_STUDIO_HOST"] = args.host
    if args.build:
        subprocess.run([pnpm, "--dir", str(studio_dir), "run", "build"], env=env, check=True)
    subprocess.run([pnpm, "--dir", str(studio_dir), "run", "start"], env=env, check=True)
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="ppt-studio", description="PPT Studio OSS — Agent-First Commercial PPT Workbench CLI")
    sub = p.add_subparsers(dest="cmd", required=True)

    p_doc = sub.add_parser("doctor", help="Check Python, Node, LibreOffice, and rendering dependencies")
    p_doc.set_defaults(func=cmd_doctor)

    p_init = sub.add_parser("init", help="Create local ppt-studio.config.json from template")
    p_init.add_argument("--force", action="store_true")
    p_init.add_argument("--json", action="store_true")
    p_init.set_defaults(func=cmd_init)

    p_new = sub.add_parser("new", help="Create a new PPT project under projects/")
    p_new.add_argument("--client", required=True)
    p_new.add_argument("--topic", required=True)
    p_new.add_argument("--slug", default="")
    p_new.add_argument("--brief", default="")
    p_new.add_argument("--brief-file", default="")
    p_new.add_argument("--assets-dir", default="")
    p_new.add_argument("--style", default="")
    p_new.add_argument("--template-json", default="")
    p_new.add_argument("--rules-json", default="")
    p_new.add_argument("--runner", choices=["manual", "cli-agent", "direct-api", "orca"], default="manual")
    p_new.add_argument("--json", action="store_true")
    p_new.set_defaults(func=cmd_new)

    p_ls = sub.add_parser("list", help="List projects (JSON)")
    p_ls.add_argument("--all", action="store_true", help="Include delivered archive projects")
    p_ls.set_defaults(func=cmd_list)

    p_show = sub.add_parser("show", help="Show full details of a project")
    p_show.add_argument("slug")
    p_show.set_defaults(func=cmd_show)

    p_sk = sub.add_parser("skeleton", help="Read or update a project's 02_skeleton.json")
    p_sk.add_argument("slug")
    p_sk.add_argument("--set-file", default="", help="Path to JSON file containing updated DeckSkeleton")
    p_sk.set_defaults(func=cmd_skeleton)

    p_gt = sub.add_parser("gate", help="Run zero-token anti-AI quality gate and advance stage")
    p_gt.add_argument("slug")
    p_gt.add_argument("--style-lock", default="")
    p_gt.add_argument("--allow-video", action="store_true")
    p_gt.add_argument("--json", action="store_true")
    p_gt.set_defaults(func=cmd_gate)

    p_ho = sub.add_parser("handoff", help="Advance project to next stage and refresh HANDOFF.md")
    p_ho.add_argument("slug")
    p_ho.add_argument("--stage", required=True, choices=["skeleton", "sample", "sample-redo", "full", "revise"])
    p_ho.add_argument("--sample-pages", default="")
    p_ho.add_argument("--feedback", default="")
    p_ho.add_argument("--feedback-file", default="")
    p_ho.set_defaults(func=cmd_handoff)

    p_pc = sub.add_parser("precheck", help="Run standalone zero-token anti-AI & geometry precheck on any .pptx")
    p_pc.add_argument("pptx")
    p_pc.add_argument("--preview-dir", default="")
    p_pc.add_argument("--sheet-out", default="")
    p_pc.add_argument("--allow-video", action="store_true")
    p_pc.set_defaults(func=cmd_precheck)

    p_ex = sub.add_parser("export", help="Export .pptx safely to PDF, 144 DPI PNGs, and optional contact sheet")
    p_ex.add_argument("pptx")
    p_ex.add_argument("--pdf", default="")
    p_ex.add_argument("--preview-dir", default="")
    p_ex.add_argument("--dpi", type=int, default=144)
    p_ex.add_argument("--sheet-out", default="")
    p_ex.add_argument("--cols", type=int, default=3)
    p_ex.add_argument("--normalize", action="store_true")
    p_ex.set_defaults(func=cmd_export)

    p_dl = sub.add_parser("deliver", help="Finalize project delivery (S7_DELIVERED) and clean optional worktree")
    p_dl.add_argument("slug")
    p_dl.add_argument("--keep-worktree", action="store_true")
    p_dl.set_defaults(func=cmd_deliver)

    p_sv = sub.add_parser("serve", help="Start the PPT Studio Web Workbench & REST API")
    p_sv.add_argument("--port", type=int, default=int(load_studio_config().get("port", 4830)))
    p_sv.add_argument("--host", default=str(load_studio_config().get("host", "127.0.0.1")))
    p_sv.add_argument("--build", action="store_true")
    p_sv.set_defaults(func=cmd_serve)

    return p


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
