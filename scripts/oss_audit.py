#!/usr/bin/env python3
# -*- coding: utf-8 -*-
r"""
Automated Open-Source Cleanliness & Leak Auditor (`scripts/oss_audit.py`).

Scans the entire repository to ensure zero leakage of:
  - Personal local paths (E:\ORCA, G:\我的云端硬盘, E:\DSH, C:\Users\Administrator)
  - Private client names or personal project identifiers
  - API secrets / keys
  - Unauthorized third-party .pptx/.potx files outside synthetic demo decks
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

REPO_ROOT = Path(__file__).resolve().parents[1]

SKIP_DIRS = {
    ".git",
    "node_modules",
    "dist",
    "__pycache__",
    ".vite",
    ".mypy_cache",
    ".pytest_cache",
}

TEXT_EXTS = {
    ".py",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".json",
    ".md",
    ".yml",
    ".yaml",
    ".html",
    ".css",
    ".txt",
    ".sh",
    ".bat",
    ".ps1",
    ".toml",
    ".cfg",
    ".ini",
    "",
}

FORBIDDEN_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("personal_orca_path", re.compile(r"E:\\\\?ORCA", re.IGNORECASE)),
    ("personal_gdrive_path", re.compile(r"G:\\\\?我的云端硬盘", re.IGNORECASE)),
    ("personal_dsh_path", re.compile(r"E:\\\\?DSH", re.IGNORECASE)),
    ("personal_user_home", re.compile(r"C:\\\\?Users\\\\?Administrator", re.IGNORECASE)),
    ("personal_20tb_drive", re.compile(r"20\s*TB\s*(Google\s*Drive|云盘)", re.IGNORECASE)),
    ("client_name_aramark", re.compile(r"爱玛客")),
    ("client_name_sulaoshi", re.compile(r"苏老师")),
    ("client_name_cuc", re.compile(r"中传")),
    ("client_name_yingtian", re.compile(r"营田镇")),
    ("client_name_guojiayi", re.compile(r"郭佳逸")),
    ("client_name_guimi", re.compile(r"掌上诡秘")),
    ("client_name_didi", re.compile(r"滴滴出行|滴滴项目")),
    ("client_name_trolleybus", re.compile(r"电车分公司|北京公交电车")),
    ("client_name_kindergarten", re.compile(r"幼儿园画册|海南黎族")),
    ("client_name_waterproof", re.compile(r"牛元防水|西卡防水|卓盾防水")),
    ("client_name_chengqi", re.compile(r"澄器")),
    ("secret_openai_key", re.compile(r"\bsk-[A-Za-z0-9_-]{20,}\b")),
    ("secret_google_key", re.compile(r"\bAIza[0-9A-Za-z_-]{25,}\b")),
]


def run_audit() -> int:
    violations: list[str] = []
    scanned_files = 0
    self_path = Path(__file__).resolve()

    for p in sorted(REPO_ROOT.rglob("*")):
        if any(part in SKIP_DIRS for part in p.parts):
            continue
        if not p.is_file():
            continue
        if p.resolve() == self_path:
            continue

        rel = p.relative_to(REPO_ROOT).as_posix()
        ext = p.suffix.lower()

        # Check binary PPTX policy: synthetic demos + bundled curated starter packs allowed
        if ext in {".pptx", ".potx"}:
            allowed_prefixes = (
                "projects/demo-",
                "templates/curated_luxury/",
                "templates/curated_motion/",
            )
            if not rel.startswith(allowed_prefixes):
                violations.append(f"[BINARY_POLICY] Unexpected PPTX/POTX outside allowed dirs: {rel}")
            continue

        if ext not in TEXT_EXTS and p.name not in {"Dockerfile", "LICENSE", ".gitignore"}:
            continue

        scanned_files += 1
        try:
            text = p.read_text(encoding="utf-8", errors="ignore")
        except Exception as exc:
            violations.append(f"[READ_ERR] {rel}: {exc}")
            continue

        for lineno, line in enumerate(text.splitlines(), 1):
            for label, pat in FORBIDDEN_PATTERNS:
                if pat.search(line):
                    snippet = line.strip()[:120]
                    violations.append(f"[{label}] {rel}:{lineno} -> {snippet}")

    print(f"PPT Studio OSS Audit scanned {scanned_files} text files under {REPO_ROOT}")
    if violations:
        print(f"FAILED: {len(violations)} violation(s) found:")
        for v in violations:
            print(f"  - {v}")
        return 1

    print("PASSED: 0 leaks, 0 personal paths, 0 client strings, 0 secrets, 0 unauthorized PPTX.")
    return 0


if __name__ == "__main__":
    raise SystemExit(run_audit())
