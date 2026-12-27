---
name: ppt-studio
description: Agent skill for Design Studio OSS — building native, editable, anti-AI commercial PowerPoint (.pptx) decks and cross-category visual design deliverables (posters, stage KT boards, vehicle wraps, packaging, brand VI, brochures, H5) with visual skeleton planning, 6-site UI toolkit routing, 144 DPI preview verification, review watermarking, and zero-token geometry/de-AI quality gates via CLI or MCP.
---

# Design Studio OSS Agent Workflow

Use this skill whenever asked to design, generate, review, or revise a commercial PowerPoint presentation (`.pptx`) or standalone visual design deliverable.

## Dual-Workbench Lifecycle (`PPT` vs `Visual Design`)

### A. PPT Presentation Workbench (`projects/`, 6 steps `S1 -> S7`)
1. **Create or inspect project**:
   ```bash
   python bin/ppt-studio.py new --type ppt --client "<Client>" --topic "<Topic>" --brief "<Requirements>" --json
   python bin/ppt-studio.py show "<slug>"
   ```
2. **Stage 1 — Visual Skeleton First (NO `.pptx` yet)**:
   - Plan total slides, section cadence, action titles, concise bullet points, and visual layout ideas.
   - Save structured JSON via `python bin/ppt-studio.py skeleton "<slug>" --set-file skeleton.json` (auto-syncs `02_outline.md` and picks 3 representative sample pages).
   - Run `python bin/ppt-studio.py gate "<slug>" --json`.
3. **Stage 2 — 3-Page Sample Lock**:
   - Build ONLY the selected sample pages into `02_样稿/` using `engine.layout_blocks`, `engine.aesthetic_kit`, and `engine.craft_kit` (always call `strip_spellcheck_squiggles()` before saving).
   - Export 144 DPI previews and visually inspect every slide image before running `gate` (which automatically applies dual-contrast review watermarks to sample PNGs, contact sheets, PDFs, and sibling `*_水印预览版.pptx` while keeping the master `.pptx` clean).
4. **Stage 3 — Full Deck & Revision Loop**:
   - Reuse locked `theme_tokens.py` across all pages in `03_成稿/`.
   - Never overwrite manually edited user `.pptx` files; back up first and patch incrementally.
   - Always pass `python bin/ppt-studio.py precheck "<deck.pptx>"` (0 fails) and visually inspect 144 DPI PNGs before running `gate`.
5. **Final Approval & Clean Delivery (Auto-Removes Watermarks)**:
   ```bash
   python bin/ppt-studio.py deliver "<slug>"
   ```
   Delivering removes `*_水印预览版.pptx` and re-exports 100% clean, watermark-free final PDF and 144 DPI PNGs directly from the untouched master `.pptx` (SHA-256 verified).

### B. Visual Design Workbench (`design_projects/`, 5 steps — Skips Skeleton)
1. **Create visual design project (enters `S2_P1P2_SAMPLE` directly)**:
   ```bash
   python bin/ppt-studio.py new --type design --design-category "海报主视觉" --design-spec "竖版 3:4 · 300DPI CMYK + 3mm出血" --toolkits "ui-react-bits,ui-cult-ui" --client "<Brand>" --topic "<Topic>" --json
   ```
2. **Search 6 Curated UI Design Sites (0-Token)**:
   ```bash
   python bin/ppt-studio.py toolkits --query "液态金属 纹理卡片" --target ppt
   ```
3. **Sample -> Review -> Clean Archive**:
   - Output visual drafts directly into `02_样稿/`, verify visually, run `gate` (auto review-watermarks previews), refine in `03_成稿/` / `04_修改记录/`, and finalize via `deliver`.

## Ironclad Aesthetic & Anti-AI Rules

- **Break Out of Slideware Skeletons**: For brand, launch, and creative decks, avoid rigid 0.78" boxed margins and small top-left headers; embrace full-bleed imagery, 5×–10× typographic scale contrast (`70–220pt` display headlines), golden-ratio asymmetry (`0.618:0.382`), and alternating layouts.
- **Zero AI Chrome (Clean Single-Title Canvas)**: Keep a single clean main title — NO subtitle stacked beneath the main title, NO corner page-number badges (`03 / 12`, `第 3 页`, `P03`), NO top-left chapter eyebrow tags, NO unrequested bottom footer bars, and NO decorative vertical accent bars or forced seal stamps.
- **Ban Retired Clichés**: Avoid low-poly 2.5D clip-art, purple-cyan VR neon, generic marble-gold templates, and monotonous rounded-rectangle card walls.
- **Empty Speaker Notes**: Keep `slide.notes_slide` blank unless explicitly requested.
- **Single-Expression Principle**: Never repeat chart or table numbers verbatim in adjacent text bullets.
- **Zero Static Video Bloat**: Never embed `.mp4` videos unless explicitly requested.
- **Cross-Category Print & Display Physics**: Stage KT wings require strict left-right mirror symmetry + matte anti-glare lamination; vehicle wraps must clear door seams/handles/wheel arches with zero mirrored left-side text; print packaging locks CMYK + `K100` crisp small black text + `3mm` bleed.
- **Zero Spellcheck Squiggles**: Run `engine.craft_kit.strip_spellcheck_squiggles(pptx_path)` on every saved `.pptx`.
