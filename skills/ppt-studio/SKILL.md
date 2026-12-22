---
name: ppt-studio
description: Agent skill for building native, editable, anti-AI commercial PowerPoint (.pptx) decks with visual skeleton planning, 3-page sample lock, 144 DPI preview verification, and zero-token geometry/de-AI quality gates using PPT Studio CLI or MCP.
---

# PPT Studio Agent Workflow

Use this skill whenever asked to design, generate, review, or revise a commercial PowerPoint presentation (`.pptx`).

## Core Lifecycle (`S1 -> S7`)

1. **Create or inspect project**:
   ```bash
   python bin/ppt-studio.py new --client "<Client>" --topic "<Topic>" --brief "<Requirements>" --json
   python bin/ppt-studio.py show "<slug>"
   ```
2. **Stage 1 — Visual Skeleton First (NO `.pptx` yet)**:
   - Plan total slides, section cadence, action titles, concise bullet points, and visual layout ideas.
   - Save structured JSON via `python bin/ppt-studio.py skeleton "<slug>" --set-file skeleton.json` (which syncs `02_outline.md` and recommends 3 representative sample pages).
   - Run `python bin/ppt-studio.py gate "<slug>" --json`.
3. **Stage 2 — 3-Page Sample Lock**:
   - Build ONLY the selected sample pages into `02_样稿/` using `engine.layout_blocks` (15 anti-AI native layouts + 8 commercial skins), `engine.aesthetic_kit` (12 editorial motifs), and `engine.craft_kit` (always call `strip_spellcheck_squiggles()` before saving).
   - Export 144 DPI previews and inspect every slide image visually before advancing (running `gate` automatically applies review watermarks to sample PNGs, contact sheets, PDFs, and emits a sibling `*_水印预览版.pptx` while keeping the editable master clean):
     ```bash
     python bin/ppt-studio.py export "<sample.pptx>" --sheet-out "<sample_dir>/样稿合图.jpg" --review-watermark --watermark-pptx
     python bin/ppt-studio.py gate "<slug>" --json
     ```
4. **Stage 3 — Full Deck & Revision Loop**:
   - Reuse the locked `theme_tokens.py` across all pages in `03_成稿/`.
   - Never overwrite manually edited user `.pptx` files; back up first and patch incrementally.
   - Always pass `python bin/ppt-studio.py precheck "<deck.pptx>"` (0 fails) and visually inspect exported 144 DPI slide PNGs before running `gate` (which enforces pre-archive review watermarks on all pre-delivery previews, PDFs, and `*_水印预览版.pptx`).
5. **Final Approval & Clean Delivery (Auto-Removes Watermarks)**:
   ```bash
   python bin/ppt-studio.py deliver "<slug>"
   ```
   Delivering automatically removes `*_水印预览版.pptx` and re-exports 100% clean, watermark-free final PDF and 144 DPI PNGs directly from the untouched master `.pptx` (verified by SHA-256).

## Ironclad Aesthetic & Anti-AI Rules

- **Aesthetic Mastercraft**: Prioritize supporting imagery, golden-ratio asymmetry, light/shadow contrast, spatial layering, and tactile texture — never clutter slides with monotonous rounded-rectangle card walls.
- **Zero AI Chrome (Clean Single-Title Canvas)**: Do NOT stack a subtitle/lead sentence directly underneath the main slide title, do NOT place page-number tags/badges (`03 / 12`, `第 3 页`, `P03`) in slide corners, do NOT place top-left chapter/section eyebrow badges (`01 · Section`), and do NOT add unrequested bottom footer bars.
- **Empty Speaker Notes**: Keep `slide.notes_slide` blank unless explicitly requested.
- **Single-Expression Principle**: Never repeat chart or table numbers verbatim in adjacent text bullets.
- **Zero Static Video Bloat**: Never embed `.mp4` videos unless explicitly requested.
- **Zero Spellcheck Squiggles**: Run `engine.craft_kit.strip_spellcheck_squiggles(pptx_path)` on every saved `.pptx`.
