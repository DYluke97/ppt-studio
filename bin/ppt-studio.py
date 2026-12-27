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
    resolve_design_projects_dir,
    resolve_projects_dir,
    resolve_runtime_paths,
    resolve_templates_dir,
    resolve_toolkits_dir,
)
from engine.craft_kit import (
    build_contact_sheet,
    create_watermarked_pptx_copy,
    export_pdf_and_previews,
    resolve_watermark_text,
)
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
    watermark_project,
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
        "designProjectsDir": str(resolve_design_projects_dir()),
        "templatesDir": str(resolve_templates_dir()),
        "toolkitsDir": str(resolve_toolkits_dir()),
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

    toolkits = [x.strip() for x in (getattr(args, "toolkits", "") or "").replace("，", ",").split(",") if x.strip()]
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
        project_type=getattr(args, "project_type", "ppt") or "ppt",
        design_category=getattr(args, "design_category", "") or "",
        design_spec=getattr(args, "design_spec", "") or "",
        selected_toolkits=toolkits,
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
    for proj_dir, data in discover_projects(getattr(args, "project_type", "all") or "all"):
        if not args.all and data.get("stage") == "S7_DELIVERED":
            continue
        items.append({
            "slug": data["slug"],
            "projectType": data.get("project_type", "ppt"),
            "designCategory": data.get("design_category", ""),
            "client": data.get("client", ""),
            "topic": data.get("topic", ""),
            "stage": data.get("stage", ""),
            "stageLabel": STAGE_LABELS.get(data.get("stage", ""), data.get("stage", "")),
            "revisionRound": data.get("revision_round", 0),
            "skeletonPages": data.get("skeleton_page_count", 0),
            "selectedToolkits": data.get("selected_toolkits") or [],
            "orderDir": str(proj_dir),
            "updatedAt": data.get("updated_at", ""),
        })
    active_count = sum(1 for x in items if x["stage"] in ACTIVE_STAGES)
    _out({"activeCount": active_count, "projects": items}, True)
    return 0


def cmd_toolkits(args: argparse.Namespace) -> int:
    from engine.ui_design_router import route_query

    hits = route_query(
        args.query or "",
        target=args.target,
        top_k=args.top,
        namespace=args.site or "",
    )
    _out(
        {
            "ok": True,
            "query": args.query or args.site or "",
            "target": args.target,
            "site": args.site or "all",
            "hits": hits,
        },
        True,
    )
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
    res = run_quality_gate(
        args.slug,
        allow_video=args.allow_video,
        style_lock=args.style_lock or "",
        watermark_text=getattr(args, "watermark_text", "") or "",
    )
    if args.json:
        _out(res, True)
    else:
        print(res["report"])
    return 0 if res["ok"] else 1


def cmd_watermark(args: argparse.Namespace) -> int:
    res = watermark_project(
        args.slug,
        stage=args.stage,
        text=args.text or "",
        create_pptx_copy=not args.no_pptx_copy,
        force=args.force,
    )
    _out(res, True)
    return 0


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
            allow_chrome=getattr(args, "allow_chrome", False),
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
    wm_text = args.watermark.strip() if getattr(args, "watermark", "") else ""
    if getattr(args, "review_watermark", False) and not wm_text:
        wm_text = resolve_watermark_text("review")
    res = export_pdf_and_previews(
        pptx,
        pdf_path=pdf_p,
        preview_dir=prev_d,
        dpi=args.dpi,
        normalize_via_resave=args.normalize,
        watermark_text=wm_text or None,
    )
    if args.sheet_out:
        pngs = sorted(prev_d.glob("page-*.png"))
        if pngs:
            sheet = build_contact_sheet(
                pngs,
                Path(args.sheet_out).resolve(),
                cols=args.cols,
                watermark_text=wm_text or None,
            )
            res["contact_sheet"] = str(sheet)
    if wm_text and getattr(args, "watermark_pptx", False):
        wm_pptx = create_watermarked_pptx_copy(pptx, text=wm_text)
        res["watermarked_pptx"] = str(wm_pptx)
    _out({"ok": True, **res}, True)
    return 0


def cmd_deliver(args: argparse.Namespace) -> int:
    res = deliver_project(args.slug, keep_worktree=args.keep_worktree)
    _out(res, True)
    return 0


def _find_node_pm() -> tuple[str | None, str | None]:
    """Detect pnpm or npm (returns (kind, executable_path))."""
    for kind, names in (
        ("pnpm", ("pnpm.cmd", "pnpm")),
        ("npm", ("npm.cmd", "npm")),
    ):
        for name in names:
            found = shutil.which(name)
            if found:
                return kind, found
    return None, None


def _run_node_cmd(pm_kind: str, pm_exe: str, pkg_dir: Path, subargs: list[str], env: dict[str, str]) -> None:
    """Run pnpm/npm inside pkg_dir using cwd so flags stay 100% compatible across npm & pnpm."""
    cmd = [pm_exe, *subargs]
    proc = subprocess.run(cmd, cwd=str(pkg_dir), env=env, capture_output=True, text=True, encoding="utf-8")
    if proc.returncode != 0 and pm_kind == "pnpm" and subargs[:1] == ["install"]:
        # Retry once if pnpm v10/v12 blocks optional esbuild build scripts
        if "ERR_PNPM_IGNORED_BUILDS" in (proc.stdout + proc.stderr):
            retry = subprocess.run(
                [pm_exe, "install", "--config.dangerouslyAllowAllBuilds=true"],
                cwd=str(pkg_dir),
                env=env,
                capture_output=True,
                text=True,
                encoding="utf-8",
            )
            if retry.returncode == 0:
                return
            proc = retry
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout or "").strip()[-800:]
        raise RuntimeError(f"{pm_kind} {' '.join(subargs)} failed in {pkg_dir.name} (exit {proc.returncode}): {detail}")


def cmd_setup(args: argparse.Namespace) -> int:
    """One-command zero-friction bootstrap: Python deps + config + auto npm/pnpm build for Studio & MCP."""
    steps: list[dict[str, object]] = []
    env = dict(os.environ)
    env["PYTHONUTF8"] = "1"

    # 1. Python dependencies
    if not args.skip_python:
        req_file = REPO_ROOT / "requirements.txt"
        missing_mods = []
        for m in ("pptx", "PIL", "lxml", "pymupdf"):
            try:
                __import__(m)
            except Exception:
                missing_mods.append(m)
        if missing_mods or args.force:
            proc = subprocess.run(
                [sys.executable, "-m", "pip", "install", "-r", str(req_file)],
                cwd=str(REPO_ROOT),
                env=env,
                capture_output=True,
                text=True,
                encoding="utf-8",
            )
            if proc.returncode != 0:
                raise RuntimeError(f"pip install failed: {(proc.stderr or proc.stdout)[-600:]}")
            steps.append({"step": "python_deps", "status": "installed", "missingBefore": missing_mods})
        else:
            steps.append({"step": "python_deps", "status": "already_installed"})

    # 2. Local config bootstrap (non-destructive)
    cfg_dst = REPO_ROOT / "ppt-studio.config.json"
    cfg_src = REPO_ROOT / "ppt-studio.config.example.json"
    if not cfg_dst.exists() and cfg_src.exists():
        shutil.copy2(cfg_src, cfg_dst)
        steps.append({"step": "config", "status": "created", "path": str(cfg_dst)})
    else:
        steps.append({"step": "config", "status": "exists", "path": str(cfg_dst)})

    # 3. Node.js Studio + MCP install & build (auto pnpm -> npm fallback)
    pm_kind, pm_exe = _find_node_pm()
    studio_built = (REPO_ROOT / "studio" / "dist" / "client" / "index.html").exists()
    mcp_built = (REPO_ROOT / "mcp" / "dist" / "index.js").exists()

    if not args.skip_node:
        if not pm_kind or not pm_exe:
            steps.append({
                "step": "node_build",
                "status": "skipped",
                "warning": "Neither pnpm nor npm found in PATH. CLI & Python engine still work; install Node.js 20+ to build Web Studio & MCP.",
            })
        else:
            for name, rel_dir, check_path in (
                ("mcp", "mcp", REPO_ROOT / "mcp" / "dist" / "index.js"),
                ("studio", "studio", REPO_ROOT / "studio" / "dist" / "client" / "index.html"),
            ):
                pkg_dir = REPO_ROOT / rel_dir
                if not (pkg_dir / "node_modules").exists() or args.force:
                    _run_node_cmd(pm_kind, pm_exe, pkg_dir, ["install"], env)
                if not check_path.exists() or args.force or args.rebuild:
                    _run_node_cmd(pm_kind, pm_exe, pkg_dir, ["run", "build"], env)
                steps.append({
                    "step": f"node_{name}",
                    "packageManager": pm_kind,
                    "status": "ready",
                    "built": check_path.exists(),
                })
            studio_built = (REPO_ROOT / "studio" / "dist" / "client" / "index.html").exists()
            mcp_built = (REPO_ROOT / "mcp" / "dist" / "index.js").exists()

    rt = resolve_runtime_paths()
    payload = {
        "ok": True,
        "repoRoot": str(REPO_ROOT),
        "packageManager": pm_kind,
        "studioBuilt": studio_built,
        "mcpBuilt": mcp_built,
        "mcpEntry": str(REPO_ROOT / "mcp" / "dist" / "index.js"),
        "readyForPreviewExport": bool(rt.get("soffice") or (rt.get("node") and rt.get("lokit_cli"))),
        "steps": steps,
        "nextCommands": {
            "startWebStudio": "python bin/ppt-studio.py serve",
            "verifyAll": "python scripts/verify_e2e.py",
        },
    }
    _out(payload, True)
    return 0


def cmd_serve(args: argparse.Namespace) -> int:
    studio_dir = REPO_ROOT / "studio"
    pm_kind, pm_exe = _find_node_pm()
    if not pm_kind or not pm_exe:
        raise FileNotFoundError("Neither pnpm nor npm found in PATH. Install Node.js 20+ first.")
    env = dict(os.environ)
    env["PPT_STUDIO_PORT"] = str(args.port)
    env["PPT_STUDIO_HOST"] = args.host
    if args.build:
        _run_node_cmd(pm_kind, pm_exe, studio_dir, ["run", "build"], env)
    subprocess.run([pm_exe, "run", "start"], cwd=str(studio_dir), env=env, check=True)
    return 0


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="ppt-studio", description="PPT Studio OSS — Agent-First Commercial PPT Workbench CLI")
    sub = p.add_subparsers(dest="cmd", required=True)

    p_doc = sub.add_parser("doctor", help="Check Python, Node, LibreOffice, and rendering dependencies")
    p_doc.set_defaults(func=cmd_doctor)

    p_setup = sub.add_parser("setup", help="One-command bootstrap: install Python deps, auto-detect pnpm/npm, build Studio & MCP")
    p_setup.add_argument("--skip-python", action="store_true", help="Skip pip install step")
    p_setup.add_argument("--skip-node", action="store_true", help="Skip Studio/MCP Node install & build")
    p_setup.add_argument("--rebuild", action="store_true", help="Force rebuild Studio & MCP bundles")
    p_setup.add_argument("--force", action="store_true", help="Force reinstall and rebuild all dependencies")
    p_setup.set_defaults(func=cmd_setup)

    p_init = sub.add_parser("init", help="Create local ppt-studio.config.json from template")
    p_init.add_argument("--force", action="store_true")
    p_init.add_argument("--json", action="store_true")
    p_init.set_defaults(func=cmd_init)

    p_new = sub.add_parser("new", help="Create a new PPT or Visual Design project")
    p_new.add_argument("--client", required=True)
    p_new.add_argument("--topic", required=True)
    p_new.add_argument("--type", dest="project_type", choices=["ppt", "design"], default="ppt", help="Workspace type: ppt (projects/) or design (design_projects/, skips skeleton)")
    p_new.add_argument("--design-category", default="", help="Visual design category (e.g. 海报主视觉, 舞台KT展板, 包装瓶标)")
    p_new.add_argument("--design-spec", default="", help="Dimensions, DPI, bleed, or print/export specification")
    p_new.add_argument("--toolkits", default="", help="Comma-separated aesthetic toolkit IDs (e.g. ui-react-bits,ui-cult-ui)")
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
    p_ls.add_argument("--type", dest="project_type", choices=["all", "ppt", "design"], default="all")
    p_ls.set_defaults(func=cmd_list)

    p_tk = sub.add_parser("toolkits", help="Search the 6 curated UI design sites (React Bits, Cult UI, Animate UI, Aceternity, Motion Primitives, Libraries.dev)")
    p_tk.add_argument("--query", "-q", default="", help="Chinese or English visual/UI need")
    p_tk.add_argument("--site", default="", help="Optional site namespace filter (@react-bits, @cult-ui, @animate-ui, @aceternity, @motion-primitives, libraries.dev)")
    p_tk.add_argument("--target", choices=["ppt", "web", "motion"], default="ppt")
    p_tk.add_argument("--top", type=int, default=8)
    p_tk.set_defaults(func=cmd_toolkits)

    p_show = sub.add_parser("show", help="Show full details of a project")
    p_show.add_argument("slug")
    p_show.set_defaults(func=cmd_show)

    p_sk = sub.add_parser("skeleton", help="Read or update a project's 02_skeleton.json")
    p_sk.add_argument("slug")
    p_sk.add_argument("--set-file", default="", help="Path to JSON file containing updated DeckSkeleton")
    p_sk.set_defaults(func=cmd_skeleton)

    p_gt = sub.add_parser("gate", help="Run zero-token anti-AI quality gate, apply pre-delivery review watermark, and advance stage")
    p_gt.add_argument("slug")
    p_gt.add_argument("--style-lock", default="")
    p_gt.add_argument("--allow-video", action="store_true")
    p_gt.add_argument("--watermark-text", default="", help="Optional custom pre-delivery review watermark text")
    p_gt.add_argument("--json", action="store_true")
    p_gt.set_defaults(func=cmd_gate)

    p_wm = sub.add_parser("watermark", help="Apply or refresh review watermarks on pre-archive sample/full/revision deliverables")
    p_wm.add_argument("slug")
    p_wm.add_argument("--stage", choices=["auto", "sample", "full", "all"], default="all")
    p_wm.add_argument("--text", default="", help="Optional custom watermark text")
    p_wm.add_argument("--no-pptx-copy", action="store_true", help="Skip generating *_水印预览版.pptx preview copy")
    p_wm.add_argument("--force", action="store_true")
    p_wm.set_defaults(func=cmd_watermark)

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
    p_pc.add_argument("--allow-chrome", action="store_true", help="Explicitly allow subtitle-under-title / page-number tags / top-left section eyebrows")
    p_pc.set_defaults(func=cmd_precheck)

    p_ex = sub.add_parser("export", help="Export .pptx safely to PDF, 144 DPI PNGs, and optional contact sheet")
    p_ex.add_argument("pptx")
    p_ex.add_argument("--pdf", default="")
    p_ex.add_argument("--preview-dir", default="")
    p_ex.add_argument("--dpi", type=int, default=144)
    p_ex.add_argument("--sheet-out", default="")
    p_ex.add_argument("--cols", type=int, default=3)
    p_ex.add_argument("--normalize", action="store_true")
    p_ex.add_argument("--watermark", default="", help="Optional review watermark text to stamp onto exported PDF/PNGs")
    p_ex.add_argument("--review-watermark", action="store_true", help="Apply default pre-archive review watermark")
    p_ex.add_argument("--watermark-pptx", action="store_true", help="Also emit sibling *_水印预览版.pptx copy")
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
