# Drop-In Custom PPT Templates

Place your own `.pptx` or `.potx` templates (or subfolders containing `.pptx` + preview `.png`/`.jpg` files) inside this directory.

PPT Studio automatically scans `templates/` at startup and makes every custom template searchable, previewable, and bindable in the Web Workbench, CLI (`ppt-studio templates`), HTTP API (`GET /api/templates`), and MCP Server (`ppt_match_templates`).

> **License note**: Third-party commercial templates are intentionally excluded from the open-source repository. Built-in code presets (`8` commercial anti-AI skins, `15` native layout blocks, `12` editorial motifs, and open-source SIL OFL font recipes) work out of the box with zero external templates required.
