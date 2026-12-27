#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Cross-platform configuration and runtime discovery for PPT Studio OSS."""

from __future__ import annotations

import json
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any


def resolve_repo_root(start: Path | None = None) -> Path:
    env_root = os.environ.get("PPT_STUDIO_ROOT", "").strip()
    if env_root:
        return Path(env_root).expanduser().resolve()
    base = (start or Path(__file__).resolve().parents[1]).resolve()
    try:
        proc = subprocess.run(
            ["git", "-C", str(base), "rev-parse", "--git-common-dir"],
            capture_output=True,
            text=True,
            check=True,
        )
        common_raw = proc.stdout.strip()
        if common_raw:
            common_dir = Path(common_raw)
            if not common_dir.is_absolute():
                common_dir = (base / common_dir).resolve()
            if common_dir.name == ".git":
                return common_dir.parent
    except Exception:
        pass
    return base


REPO_ROOT = resolve_repo_root()


def load_studio_config(repo_root: Path | None = None) -> dict[str, Any]:
    root = repo_root or REPO_ROOT
    cfg_override = os.environ.get("PPT_STUDIO_CONFIG", "").strip()
    candidates = [Path(cfg_override)] if cfg_override else [
        root / "ppt-studio.config.json",
        root / "ppt-studio.config.example.json",
    ]
    for p in candidates:
        if p.exists():
            try:
                return json.loads(p.read_text(encoding="utf-8"))
            except Exception:
                pass
    return {}


def _resolve_dir(env_key: str, cfg_key: str, default_rel: str, root: Path | None = None) -> Path:
    base = root or REPO_ROOT
    raw = os.environ.get(env_key, "").strip()
    if not raw:
        cfg = load_studio_config(base)
        raw = str(cfg.get(cfg_key) or "").strip()
    if not raw:
        return (base / default_rel).resolve()
    p = Path(raw).expanduser()
    return p.resolve() if p.is_absolute() else (base / p).resolve()


def resolve_projects_dir(root: Path | None = None) -> Path:
    return _resolve_dir("PPT_STUDIO_PROJECTS_DIR", "projectsDir", "projects", root)


def resolve_design_projects_dir(root: Path | None = None) -> Path:
    return _resolve_dir("PPT_STUDIO_DESIGN_PROJECTS_DIR", "designProjectsDir", "design_projects", root)


def resolve_toolkits_dir(root: Path | None = None) -> Path:
    base = root or REPO_ROOT
    return (base / "assets" / "toolkits").resolve()


def resolve_templates_dir(root: Path | None = None) -> Path:
    return _resolve_dir("PPT_STUDIO_TEMPLATES_DIR", "templatesDir", "templates", root)


def resolve_stock_dir(root: Path | None = None) -> Path | None:
    base = root or REPO_ROOT
    raw = os.environ.get("PPT_STUDIO_STOCK_DIR", "").strip() or str(load_studio_config(base).get("stockAssetsDir") or "").strip()
    if not raw:
        return None
    p = Path(raw).expanduser()
    return p.resolve() if p.is_absolute() else (base / p).resolve()


def resolve_fonts_dir(root: Path | None = None) -> Path | None:
    base = root or REPO_ROOT
    raw = os.environ.get("PPT_STUDIO_FONTS_DIR", "").strip() or str(load_studio_config(base).get("fontsDir") or "").strip()
    if raw:
        p = Path(raw).expanduser()
        return p.resolve() if p.is_absolute() else (base / p).resolve()
    stock = resolve_stock_dir(base)
    if stock and (stock / "00_open_fonts").exists():
        return stock / "00_open_fonts"
    local_fonts = base / "assets" / "fonts"
    return local_fonts if local_fonts.exists() else None


def resolve_cloud_archive_dir(root: Path | None = None) -> Path | None:
    base = root or REPO_ROOT
    raw = os.environ.get("PPT_STUDIO_CLOUD_ARCHIVE_DIR", "").strip() or str(load_studio_config(base).get("cloudArchiveDir") or "").strip()
    if not raw:
        return None
    p = Path(raw).expanduser()
    return p.resolve() if p.is_absolute() else (base / p).resolve()


def resolve_soffice() -> Path | None:
    cfg = load_studio_config()
    renderer_cfg = cfg.get("renderer") if isinstance(cfg.get("renderer"), dict) else {}
    candidates: list[str] = [
        os.environ.get("PPT_STUDIO_SOFFICE", "").strip(),
        str(renderer_cfg.get("sofficePath") or "").strip(),
        shutil.which("soffice") or "",
        shutil.which("libreoffice") or "",
    ]
    sys_name = platform.system().lower()
    if sys_name == "windows":
        candidates.extend([
            r"C:\Program Files\LibreOffice\program\soffice.exe",
            r"C:\Program Files (x86)\LibreOffice\program\soffice.exe",
        ])
    elif sys_name == "darwin":
        candidates.append("/Applications/LibreOffice.app/Contents/MacOS/soffice")
    else:
        candidates.extend(["/usr/bin/soffice", "/usr/local/bin/soffice"])

    for c in candidates:
        if c and Path(c).exists():
            return Path(c)
    return None


def resolve_runtime_paths() -> dict[str, Path | None]:
    cfg = load_studio_config()
    renderer_cfg = cfg.get("renderer") if isinstance(cfg.get("renderer"), dict) else {}

    def pick(cands: list[str | Path | None]) -> Path | None:
        for item in cands:
            if not item:
                continue
            p = Path(item).expanduser()
            if p.exists():
                return p
        return None

    which_py = shutil.which("python3") or shutil.which("python")
    if which_py and "windowsapps" in which_py.lower():
        which_py = None

    python_exe = pick([
        os.environ.get("PPT_STUDIO_PYTHON"),
        sys.executable,
        which_py,
    ])
    node_exe = pick([
        os.environ.get("PPT_STUDIO_NODE"),
        shutil.which("node"),
    ])
    lokit_cli = pick([
        os.environ.get("PPT_STUDIO_LOKIT_CLI"),
        renderer_cfg.get("lokitCliPath") or None,
    ])
    pdftoppm = pick([shutil.which("pdftoppm")])
    ffmpeg_exe = pick([shutil.which("ffmpeg")])
    orca_exe = pick([
        os.environ.get("ORCA_CLI_COMMAND"),
        shutil.which("orca"),
    ])

    return {
        "python": python_exe,
        "node": node_exe,
        "soffice": resolve_soffice(),
        "pdftoppm": pdftoppm,
        "lokit_cli": lokit_cli,
        "ffmpeg": ffmpeg_exe,
        "orca": orca_exe,
        "audit_script": REPO_ROOT / "engine" / "audit_deai.py",
    }
