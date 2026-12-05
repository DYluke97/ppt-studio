#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Cross-platform local file / folder / presentation editor opener for PPT Studio OSS."""

from __future__ import annotations

import argparse
import json
import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")


def _find_office_editor() -> str | None:
    env_ed = os.environ.get("PPT_STUDIO_EDITOR", "").strip()
    if env_ed and Path(env_ed).exists():
        return env_ed
    sys_name = platform.system().lower()
    if sys_name == "windows":
        for cand in (
            r"C:\Program Files\ONLYOFFICE\DesktopEditors\DesktopEditors.exe",
            r"C:\Program Files (x86)\ONLYOFFICE\DesktopEditors\DesktopEditors.exe",
        ):
            if Path(cand).exists():
                return cand
    elif sys_name == "darwin":
        for app in ("/Applications/ONLYOFFICE.app", "/Applications/Microsoft PowerPoint.app", "/Applications/Keynote.app"):
            if Path(app).exists():
                return app
    else:
        for cmd in ("onlyoffice-desktopeditors", "libreoffice"):
            found = shutil.which(cmd)
            if found:
                return found
    return None


def open_target(target_path: str, mode: str = "default") -> dict[str, object]:
    resolved = Path(target_path).expanduser().resolve()
    if not resolved.exists():
        raise FileNotFoundError(f"Path not found: {resolved}")

    sys_name = platform.system().lower()

    if mode == "onlyoffice":
        editor = _find_office_editor()
        if editor:
            if sys_name == "darwin" and editor.endswith(".app"):
                subprocess.Popen(["open", "-a", editor, str(resolved)])
            else:
                subprocess.Popen([editor, str(resolved)], close_fds=True)
            return {"ok": True, "mode": mode, "path": str(resolved), "message": f"Opened in editor: {resolved.name}"}
        mode = "default"

    if mode == "explorer":
        if sys_name == "windows":
            if resolved.is_file():
                subprocess.Popen(f'explorer.exe /select,"{resolved}"')
                return {"ok": True, "mode": "explorer", "path": str(resolved), "message": f"Revealed in Explorer: {resolved.name}"}
            subprocess.Popen(["explorer.exe", str(resolved)])
            return {"ok": True, "mode": "explorer", "path": str(resolved), "message": f"Opened folder: {resolved.name}"}
        if sys_name == "darwin":
            args = ["open", "-R", str(resolved)] if resolved.is_file() else ["open", str(resolved)]
            subprocess.Popen(args)
            return {"ok": True, "mode": "explorer", "path": str(resolved), "message": f"Revealed in Finder: {resolved.name}"}
        folder = resolved.parent if resolved.is_file() else resolved
        subprocess.Popen(["xdg-open", str(folder)])
        return {"ok": True, "mode": "explorer", "path": str(folder), "message": f"Opened folder: {folder.name}"}

    # default system opener
    if sys_name == "windows":
        os.startfile(str(resolved))  # type: ignore[attr-defined]
    elif sys_name == "darwin":
        subprocess.Popen(["open", str(resolved)])
    else:
        subprocess.Popen(["xdg-open", str(resolved)])
    return {"ok": True, "mode": "default", "path": str(resolved), "message": f"Opened: {resolved.name}"}


def main() -> int:
    parser = argparse.ArgumentParser(description="Cross-platform local file/folder opener")
    parser.add_argument("--path", required=True)
    parser.add_argument("--mode", choices=["default", "explorer", "onlyoffice"], default="default")
    args = parser.parse_args()
    try:
        res = open_target(args.path, args.mode)
        print(json.dumps(res, ensure_ascii=False))
        return 0
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
