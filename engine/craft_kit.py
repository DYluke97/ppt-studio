# -*- coding: utf-8 -*-
"""
ppt_craft_kit.py
================
Reusable commercial PPTX craft library extracted from battle-tested decks in
commercial PPTX production. Provides:
1. Runtime auto-discovery (Node, LibreOffice Kit CLI, FFmpeg, Chrome/Edge, skills).
2. OOXML cleanup, tri-script font binding (latin/ea/cs), theme1.xml palette injection,
   clean slide creation, shape alpha, and core_properties de-AI sanitization.
3. Pillow editorial imaging helpers: aspect-safe `cover_crop`, gradient scrims,
   3x supersampled rounded/arch/circle/parallelogram/quatrefoil masks, and wrap-free inner shadows.
4. Safe PDF & 144 DPI PNG export pipeline (including ASCII-temp resave normalization
   for user-edited decks with SHA-256 original file integrity verification).
"""

from __future__ import annotations

import hashlib
import io
import json
try:
    import msvcrt
except ImportError:
    msvcrt = None  # type: ignore[assignment]
try:
    import fcntl
except ImportError:
    fcntl = None  # type: ignore[assignment]
import os
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from contextlib import contextmanager
from pathlib import Path
from typing import Iterable

from lxml import etree
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, PngImagePlugin
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml import parse_xml
from pptx.oxml.ns import nsdecls, qn
from pptx.oxml.xmlchemy import OxmlElement
from pptx.util import Inches, Pt


from engine.config import REPO_ROOT as MAIN_REPO_ROOT, resolve_runtime_paths

PROJECT_ROOT = MAIN_REPO_ROOT
SLIDE_W_IN = 13.333333
SLIDE_H_IN = 7.5

A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main"
P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"


# ---------------------------------------------------------------------------
# 1. OOXML & python-pptx helpers
# ---------------------------------------------------------------------------

def rgb(hex_str: str) -> RGBColor:
    return RGBColor.from_string(hex_str.strip().lstrip("#"))


def clear_fx(shape) -> object:
    """Strip default PowerPoint theme <p:style> and shadow effects from shapes."""
    shape.shadow.inherit = False
    sp = shape._element
    style = sp.find(f"{{{P_NS}}}style")
    if style is not None:
        sp.remove(style)
    spPr = getattr(sp, "spPr", None)
    if spPr is not None:
        eff = spPr.find(f"{{{A_NS}}}effectLst")
        if eff is not None:
            spPr.remove(eff)
        spPr.append(parse_xml(f'<a:effectLst {nsdecls("a")}/>'))
    return shape


def set_fill_alpha(shape, alpha_pct: int) -> None:
    """Set solid fill opacity (0..100) cleanly on a shape."""
    spPr = shape._element.spPr
    solid = spPr.find(f"{{{A_NS}}}solidFill")
    if solid is None or len(solid) == 0:
        return
    clr = solid[0]
    for old in list(clr):
        if old.tag.endswith("alpha"):
            clr.remove(old)
    clr.append(parse_xml(f'<a:alpha {nsdecls("a")} val="{int(alpha_pct * 1000)}"/>'))


def add_run(
    p,
    text: str,
    font_name: str,
    size_pt: float,
    color: RGBColor,
    bold: bool = False,
    italic: bool = False,
    stroke_pt: float = 0.0,
):
    """Add text run with explicit latin/ea/cs typefaces so PowerPoint & LibreOffice match."""
    r = p.add_run()
    r.text = text
    r.font.name = font_name
    r.font.size = Pt(size_pt)
    r.font.color.rgb = color
    r.font.bold = bold
    r.font.italic = italic

    rPr = r._r.get_or_add_rPr()
    rPr.set("lang", "zh-CN")
    rPr.set("noProof", "1")
    for tag in ("latin", "ea", "cs"):
        el = rPr.find(f"{{{A_NS}}}{tag}")
        if el is None:
            el = etree.SubElement(rPr, f"{{{A_NS}}}{tag}")
        el.set("typeface", font_name)

    if stroke_pt > 0:
        hex_c = f"{color[0]:02X}{color[1]:02X}{color[2]:02X}"
        w_emu = int(round(stroke_pt * 12700))
        ln_el = parse_xml(
            f'<a:ln {nsdecls("a")} w="{w_emu}" cap="rnd" cmpd="sng" algn="ctr">'
            f'<a:solidFill><a:srgbClr val="{hex_c}"/></a:solidFill>'
            f'<a:round/>'
            f'</a:ln>'
        )
        # CT_TextCharacterProperties requires <a:ln> BEFORE <a:solidFill>
        solid_el = rPr.find(f"{{{A_NS}}}solidFill")
        if solid_el is not None:
            rPr.insert(list(rPr).index(solid_el), ln_el)
        else:
            rPr.insert(0, ln_el)
    return r


def customize_theme_palette(
    prs: Presentation,
    color_map: dict[str, str],
    layout_names: dict[int, str] | None = None,
) -> None:
    """Write bespoke brand palette into theme1.xml and optionally name master slide layouts."""
    master = prs.slide_masters[0]
    theme_part = None
    for rel in master.part.rels.values():
        if "theme" in rel.reltype:
            theme_part = rel.target_part
            break

    if theme_part is not None:
        root = etree.fromstring(theme_part.blob)
        ns = {"a": A_NS}
        for key, hex_val in color_map.items():
            clean_hex = hex_val.strip().lstrip("#").upper()
            node = root.find(f".//a:clrScheme/a:{key}/a:srgbClr", namespaces=ns)
            if node is None:
                parent = root.find(f".//a:clrScheme/a:{key}", namespaces=ns)
                if parent is not None:
                    for ch in list(parent):
                        parent.remove(ch)
                    parent.append(parse_xml(f'<a:srgbClr {nsdecls("a")} val="{clean_hex}"/>'))
            else:
                node.set("val", clean_hex)
        theme_part._blob = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone="yes")

    if layout_names:
        for idx, name in layout_names.items():
            if idx < len(prs.slide_layouts):
                prs.slide_layouts[idx].name = name


def new_clean_slide(prs: Presentation, layout_idx: int = 1):
    """Create slide from named master layout and clear empty placeholder frames."""
    slide = prs.slides.add_slide(prs.slide_layouts[layout_idx])
    for sp in list(slide.shapes):
        sp_el = sp._element
        sp_el.getparent().remove(sp_el)
    return slide


def sanitize_metadata(prs: Presentation, author: str = "", title: str = "") -> None:
    """Erase default python-pptx / Steve Canny metadata signatures."""
    cp = prs.core_properties
    cp.author = author
    cp.last_modified_by = author
    cp.comments = ""
    if title:
        cp.title = title


def set_slide_bg(slide, color_hex: str) -> None:
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = rgb(color_hex)


def add_rect(slide, x: float, y: float, w: float, h: float, fill: str | None = None,
             stroke: str | None = None, radius: float = 0.0, sw: float = 0.75,
             alpha_pct: int | None = None, name: str | None = None):
    shape_type = MSO_SHAPE.ROUNDED_RECTANGLE if radius else MSO_SHAPE.RECTANGLE
    sh = clear_fx(slide.shapes.add_shape(shape_type, Inches(x), Inches(y), Inches(w), Inches(h)))
    if radius:
        sh.adjustments[0] = radius
    if fill:
        sh.fill.solid()
        sh.fill.fore_color.rgb = rgb(fill)
        if alpha_pct is not None:
            set_fill_alpha(sh, alpha_pct)
    else:
        sh.fill.background()
    if stroke:
        sh.line.color.rgb = rgb(stroke)
        sh.line.width = Pt(sw)
    else:
        sh.line.fill.background()
    if name:
        sh.name = name
    return sh


def add_hairline(slide, x1: float, y1: float, x2: float, y2: float, color: str, sw: float = 0.75, name: str | None = None):
    sh = clear_fx(slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2)))
    sh.line.color.rgb = rgb(color)
    sh.line.width = Pt(sw)
    if name:
        sh.name = name
    return sh


# ---------------------------------------------------------------------------
# 2. Pillow image & masking helpers
# ---------------------------------------------------------------------------

def cover_crop(img: Image.Image, target_w: int, target_h: int, focus: tuple[float, float] = (0.5, 0.5)) -> Image.Image:
    """Aspect-preserving cover crop without stretching distortion."""
    img = img.convert("RGBA")
    sw, sh = img.size
    target_ratio = target_w / target_h
    src_ratio = sw / sh
    if src_ratio > target_ratio:
        new_w = int(round(sh * target_ratio))
        x0 = int(round(max(0, sw - new_w) * focus[0]))
        cropped = img.crop((x0, 0, x0 + new_w, sh))
    else:
        new_h = int(round(sw / target_ratio))
        y0 = int(round(max(0, sh - new_h) * focus[1]))
        cropped = img.crop((0, y0, sw, y0 + new_h))
    return cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)


def apply_scrim(img: Image.Image, direction: str = "bottom", max_alpha: int = 215,
                color: tuple[int, int, int] = (14, 12, 10)) -> Image.Image:
    """Overlay a smooth linear/power gradient scrim for legible typography over photos."""
    img = img.convert("RGBA")
    w, h = img.size
    r, g, b = color
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = overlay.load()
    if direction == "bottom":
        for y in range(h):
            t = max(0.0, (y / h - 0.25) / 0.75)
            a = int(max_alpha * (t ** 1.35))
            for x in range(w):
                px[x, y] = (r, g, b, a)
    elif direction == "left":
        for x in range(w):
            t = max(0.0, 1.0 - (x / w) / 0.75)
            a = int(max_alpha * (t ** 1.3))
            for y in range(h):
                px[x, y] = (r, g, b, a)
    elif direction == "full":
        overlay = Image.new("RGBA", (w, h), (r, g, b, max_alpha))
    return Image.alpha_composite(img, overlay)


def clip_rounded(src_path: str | Path, out_path: str | Path, w: int, h: int, radius: int,
                 focus: tuple[float, float] = (0.5, 0.5), scrim: str | None = None,
                 scrim_alpha: int = 180, border_color: tuple[int, int, int] | None = None,
                 border_px: int = 0) -> Path:
    """Save crisp 3x-supersampled anti-aliased rounded-rectangle PNG."""
    out_p = Path(out_path)
    out_p.parent.mkdir(parents=True, exist_ok=True)
    img = cover_crop(Image.open(src_path), w, h, focus=focus)
    if scrim:
        img = apply_scrim(img, direction=scrim, max_alpha=scrim_alpha)
    ss = 3
    mask = Image.new("L", (w * ss, h * ss), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w * ss - 1, h * ss - 1), radius=radius * ss, fill=255)
    mask = mask.resize((w, h), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    if border_color and border_px > 0:
        b_img = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
        half = (border_px * ss) // 2
        ImageDraw.Draw(b_img).rounded_rectangle(
            (half, half, w * ss - 1 - half, h * ss - 1 - half),
            radius=radius * ss, outline=border_color + (255,), width=border_px * ss,
        )
        out = Image.alpha_composite(out, b_img.resize((w, h), Image.Resampling.LANCZOS))
    out.save(out_p)
    return out_p


def clip_circle(src_path: str | Path, out_path: str | Path, size: int,
                focus: tuple[float, float] = (0.5, 0.5),
                ring_color: tuple[int, int, int] | None = (201, 144, 23), ring_px: int = 4) -> Path:
    """Save crisp anti-aliased circular portrait/thumbnail PNG with optional accent ring."""
    out_p = Path(out_path)
    out_p.parent.mkdir(parents=True, exist_ok=True)
    img = cover_crop(Image.open(src_path), size, size, focus=focus)
    ss = 3
    S = size * ss
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, S - 1, S - 1), fill=255)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask.resize((size, size), Image.Resampling.LANCZOS))
    if ring_color and ring_px > 0:
        ring = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        half = (ring_px * ss) // 2
        ImageDraw.Draw(ring).ellipse((half, half, S - 1 - half, S - 1 - half), outline=ring_color + (255,), width=ring_px * ss)
        out = Image.alpha_composite(out, ring.resize((size, size), Image.Resampling.LANCZOS))
    out.save(out_p)
    return out_p


def shift_no_wrap(mask_img: Image.Image, dx: int, dy: int, fill_val: int = 0) -> Image.Image:
    """Shift an L-mode mask without wrap-around edge artifacts (replaces ImageChops.offset)."""
    out = Image.new("L", mask_img.size, fill_val)
    out.paste(mask_img, (dx, dy))
    return out


def make_quatrefoil_mask(w: int, h: int, cx: float, cy: float, rx: float, ry: float, ss: int = 2) -> Image.Image:
    """Create classical 4-lobed Chinese Begonia window (海棠花窗) anti-aliased mask."""
    mw, mh = w * ss, h * ss
    img = Image.new("L", (mw, mh), 0)
    d = ImageDraw.Draw(img)
    cx_s, cy_s, rx_s, ry_s = cx * ss, cy * ss, rx * ss, ry * ss
    core_w, core_h = rx_s * 0.68, ry_s * 0.68
    d.rounded_rectangle(
        (cx_s - core_w, cy_s - core_h, cx_s + core_w, cy_s + core_h),
        radius=int(min(core_w, core_h) * 0.45),
        fill=255,
    )
    for dy in (-ry_s * 0.48, ry_s * 0.48):
        d.ellipse((cx_s - rx_s * 0.56, cy_s + dy - ry_s * 0.52, cx_s + rx_s * 0.56, cy_s + dy + ry_s * 0.52), fill=255)
    for dx in (-rx_s * 0.48, rx_s * 0.48):
        d.ellipse((cx_s + dx - rx_s * 0.52, cy_s - ry_s * 0.56, cx_s + dx + rx_s * 0.52, cy_s + ry_s * 0.56), fill=255)
    return img.resize((w, h), Image.Resampling.LANCZOS)


# ---------------------------------------------------------------------------
# 3. Safe PDF export, 144 DPI preview rendering & de-AI audit
# ---------------------------------------------------------------------------

def sha256_file(path: str | Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


@contextmanager
def _export_lock(timeout_s: float = 180.0):
    """Cross-platform file lock to serialize concurrent LibreOffice exports."""
    lock_path = Path(tempfile.gettempdir()) / "ppt_studio_export.lock"
    fh = open(lock_path, "a+b")
    deadline = time.monotonic() + timeout_s
    acquired = False
    try:
        while True:
            try:
                fh.seek(0)
                if msvcrt is not None:
                    msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
                elif fcntl is not None:
                    fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                acquired = True
                break
            except OSError:
                if time.monotonic() >= deadline:
                    raise TimeoutError(f"Timed out waiting for LibreOffice export lock: {lock_path}")
                time.sleep(0.4)
        yield
    finally:
        if acquired:
            try:
                fh.seek(0)
                if msvcrt is not None:
                    msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
                elif fcntl is not None:
                    fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
            except OSError:
                pass
        fh.close()


def _render_pdf_to_pngs(pdf_file: Path, out_dir: Path, dpi: int = 144, pdftoppm_exe: Path | None = None) -> list[Path]:
    out_dir.mkdir(parents=True, exist_ok=True)
    for old_png in out_dir.glob("page-*.png"):
        old_png.unlink(missing_ok=True)
    try:
        import pymupdf  # type: ignore
        doc = pymupdf.open(str(pdf_file))
        zoom = dpi / 72.0
        mat = pymupdf.Matrix(zoom, zoom)
        written: list[Path] = []
        for idx, page in enumerate(doc, 1):
            pix = page.get_pixmap(matrix=mat, alpha=False)
            p = out_dir / f"page-{idx:04d}.png"
            pix.save(str(p))
            written.append(p)
        doc.close()
        return written
    except ImportError:
        pass
    if pdftoppm_exe and pdftoppm_exe.exists():
        prefix = out_dir / "page"
        subprocess.run(
            [str(pdftoppm_exe), "-png", "-r", str(dpi), str(pdf_file), str(prefix)],
            check=True,
        )
        raw_pngs = sorted(out_dir.glob("page-*.png"))
        normalized: list[Path] = []
        for idx, p in enumerate(raw_pngs, 1):
            target = out_dir / f"page-{idx:04d}.png"
            if p != target:
                p.rename(target)
            normalized.append(target)
        return normalized
    raise RuntimeError("Install PyMuPDF (`pip install PyMuPDF`) or poppler `pdftoppm` to render PDF previews to PNG.")


def export_pdf_and_previews(
    pptx_path: str | Path,
    pdf_path: str | Path | None = None,
    preview_dir: str | Path | None = None,
    dpi: int = 144,
    normalize_via_resave: bool = False,
    watermark_text: str | None = None,
) -> dict[str, str]:
    """
    Cross-platform safe exporter: converts `.pptx` to `.pdf` and 144 DPI PNGs using standard
    LibreOffice (`soffice --headless`) + PyMuPDF/pdftoppm, with optional `PPT_STUDIO_LOKIT_CLI` fallback.
    Original `.pptx` integrity is verified via SHA-256 before and after export.
    When `watermark_text` is provided, stamps dual-contrast diagonal review watermarks onto
    the exported `.pdf` and preview PNGs (idempotently).
    """
    rt = resolve_runtime_paths()
    soffice = rt.get("soffice")
    node_exe = rt.get("node")
    lokit_cli = rt.get("lokit_cli")
    pdftoppm = rt.get("pdftoppm")

    if not soffice and not (node_exe and lokit_cli):
        raise FileNotFoundError(
            "No LibreOffice renderer found. Install LibreOffice (`soffice`) or set `PPT_STUDIO_SOFFICE` / `PPT_STUDIO_LOKIT_CLI`."
        )

    src = Path(pptx_path).resolve()
    orig_hash = sha256_file(src)
    result: dict[str, str] = {"source": str(src), "sha256_before": orig_hash}

    with tempfile.TemporaryDirectory(prefix="ppt_safe_export_") as tmpdir:
        tmp = Path(tmpdir)
        work_pptx = tmp / "deck.pptx"
        if normalize_via_resave:
            copy_p = tmp / "copy.pptx"
            resaved_p = tmp / "resaved.pptx"
            shutil.copy2(src, copy_p)
            Presentation(str(copy_p)).save(str(work_pptx))
        else:
            shutil.copy2(src, work_pptx)

        with _export_lock():
            if soffice:
                profile_dir = tmp / "lo_profile"
                profile_uri = profile_dir.as_uri()
                subprocess.run(
                    [
                        str(soffice),
                        f"-env:UserInstallation={profile_uri}",
                        "--headless",
                        "--norestore",
                        "--convert-to",
                        "pdf",
                        "--outdir",
                        str(tmp),
                        str(work_pptx),
                    ],
                    check=True,
                )
                tmp_pdf = tmp / "deck.pdf"
                if not tmp_pdf.exists():
                    pdfs = list(tmp.glob("*.pdf"))
                    if not pdfs:
                        raise RuntimeError("LibreOffice finished without producing a PDF file.")
                    tmp_pdf = pdfs[0]
                if pdf_path:
                    out_pdf = Path(pdf_path).resolve()
                    out_pdf.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(tmp_pdf, out_pdf)
                    result["pdf"] = str(out_pdf)
                if preview_dir:
                    out_prev = Path(preview_dir).resolve()
                    _render_pdf_to_pngs(tmp_pdf, out_prev, dpi=dpi, pdftoppm_exe=pdftoppm)
                    result["preview_dir"] = str(out_prev)
            else:
                if pdf_path:
                    out_pdf = Path(pdf_path).resolve()
                    out_pdf.parent.mkdir(parents=True, exist_ok=True)
                    tmp_pdf = tmp / "out.pdf"
                    subprocess.run(
                        [str(node_exe), str(lokit_cli), "convert", "--input", str(work_pptx), "--output", str(tmp_pdf)],
                        check=True,
                    )
                    shutil.copy2(tmp_pdf, out_pdf)
                    result["pdf"] = str(out_pdf)
                if preview_dir:
                    out_prev = Path(preview_dir).resolve()
                    tmp_render_dir = tmp / "rendered_out"
                    subprocess.run(
                        [
                            str(node_exe), str(lokit_cli), "render",
                            "--input", str(work_pptx),
                            "--output-dir", str(tmp_render_dir),
                            "--dpi", str(dpi),
                        ],
                        check=True,
                    )
                    out_prev.mkdir(parents=True, exist_ok=True)
                    for old_png in out_prev.glob("page-*.png"):
                        old_png.unlink(missing_ok=True)
                    for item in tmp_render_dir.iterdir():
                        dst = out_prev / item.name
                        if item.is_dir():
                            shutil.copytree(item, dst, dirs_exist_ok=True)
                        else:
                            shutil.copy2(item, dst)
                    result["preview_dir"] = str(out_prev)

    wm = (watermark_text or "").strip()
    if wm:
        if result.get("pdf"):
            watermark_pdf_file(result["pdf"], wm)
        if result.get("preview_dir"):
            for png in sorted(Path(result["preview_dir"]).glob("page-*.png")):
                watermark_image_file(png, wm, manifest_dir=Path(result["preview_dir"]).parent)
        result["watermark_text"] = wm

    after_hash = sha256_file(src)
    result["sha256_after"] = after_hash
    if orig_hash != after_hash:
        raise RuntimeError(f"Integrity violation: {src} changed during export!")
    return result


def build_contact_sheet(
    image_paths: list[Path],
    out_path: str | Path,
    cols: int = 2,
    tile_w: int = 960,
    pad: int = 36,
    bg_rgb: tuple[int, int, int] = (242, 241, 238),
    watermark_text: str | None = None,
) -> Path:
    """Stitch slide preview PNGs into a crisp client-review contact sheet (e.g., P1+P2 sample board)."""
    paths = [Path(p) for p in image_paths if Path(p).exists()]
    if not paths:
        raise ValueError("No preview PNGs provided for contact sheet.")
    source_wm_texts: list[str] = []
    imgs: list[Image.Image] = []
    for p in paths:
        with Image.open(p) as raw_im:
            src_wm = str(raw_im.info.get("ppt_studio_watermark") or "").strip()
            if src_wm:
                source_wm_texts.append(src_wm)
            imgs.append(raw_im.convert("RGB"))

    ratio = imgs[0].height / imgs[0].width
    tile_h = int(round(tile_w * ratio))
    cols = max(1, min(cols, len(imgs)))
    rows = (len(imgs) + cols - 1) // cols
    label_h = 34
    canvas_w = pad + cols * (tile_w + pad)
    canvas_h = pad + rows * (tile_h + label_h + pad)
    sheet = Image.new("RGB", (canvas_w, canvas_h), bg_rgb)
    draw = ImageDraw.Draw(sheet)
    font = _load_cjk_font(20)

    for idx, im in enumerate(imgs):
        r, c = divmod(idx, cols)
        x = pad + c * (tile_w + pad)
        y = pad + r * (tile_h + label_h + pad)
        resized = im.resize((tile_w, tile_h), Image.Resampling.LANCZOS)
        draw.rectangle((x - 1, y - 1, x + tile_w, y + tile_h), outline=(195, 192, 186), width=1)
        sheet.paste(resized, (x, y))
        draw.text((x, y + tile_h + 6), f"第 {idx + 1:02d} 页  ({paths[idx].name})", fill=(50, 50, 54), font=font)

    out_p = Path(out_path).resolve()
    out_p.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_p, quality=92)

    all_tiles_already_watermarked = len(source_wm_texts) == len(paths) and len(paths) > 0
    wm = (watermark_text or "").strip()
    if all_tiles_already_watermarked:
        _record_wm_manifest_entry(out_p.parent, out_p, source_wm_texts[0])
    elif wm:
        watermark_image_file(out_p, wm, manifest_dir=out_p.parent)
    return out_p


def run_deai_audit(pptx_path: str | Path, clean_metadata: bool = False, author: str = "") -> int:
    """Invoke project-local audit_deai_pptx.py."""
    rt = resolve_runtime_paths()
    py_exe = rt["python"] or sys.executable
    audit_script = rt["audit_script"]
    if not audit_script:
        raise FileNotFoundError("audit_deai_pptx.py not found in .agents/skills or global skills.")
    cmd = [str(py_exe), str(audit_script), "--input", str(pptx_path)]
    if clean_metadata:
        cmd.extend(["--clean-metadata", "--author", author])
    proc = subprocess.run(cmd, check=False)
    return proc.returncode


def strip_spellcheck_squiggles(pptx_path: str | Path, lang: str = "zh-CN") -> int:
    """
    Set `lang='zh-CN'` and `noProof='1'` on all text runs (`rPr`, `endParaRPr`, `defRPr`)
    across slides, layouts, masters, charts, and presentation.xml so ONLYOFFICE, PowerPoint,
    and WPS display zero red spellcheck squiggly underlines on Chinese/mixed text.
    """
    target = Path(pptx_path).resolve()
    tmp_out = target.with_suffix(".noproof.tmp.pptx")
    prefixes = ("ppt/slides/", "ppt/slideLayouts/", "ppt/slideMasters/", "ppt/charts/")
    patched = 0

    with zipfile.ZipFile(target, "r") as zin, zipfile.ZipFile(tmp_out, "w", compression=zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename.endswith(".xml") and (item.filename == "ppt/presentation.xml" or item.filename.startswith(prefixes)):
                root = etree.fromstring(data)
                changed = False
                for el in root.xpath(".//*[local-name()='rPr' or local-name()='endParaRPr' or local-name()='defRPr']"):
                    el.set("lang", lang)
                    el.set("noProof", "1")
                    for attr in ("err", "dirty"):
                        if attr in el.attrib:
                            del el.attrib[attr]
                    patched += 1
                    changed = True
                for r in root.xpath(".//*[local-name()='r']"):
                    if r.find(f"{{{A_NS}}}rPr") is None:
                        rpr = etree.Element(f"{{{A_NS}}}rPr")
                        rpr.set("lang", lang)
                        rpr.set("noProof", "1")
                        r.insert(0, rpr)
                        patched += 1
                        changed = True
                if changed:
                    data = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone="yes")
            zout.writestr(item, data)

    shutil.move(str(tmp_out), str(target))
    return patched


# ---------------------------------------------------------------------------
# 4. Pre-Delivery Review Watermarking & Clean Archival Re-Export Engine
# ---------------------------------------------------------------------------

DEFAULT_SAMPLE_WATERMARK = "样稿预览 · 仅供审阅确认"
DEFAULT_REVIEW_WATERMARK = "待终审稿 · 归档后自动去水印"
WATERMARK_PPTX_SUFFIX = "_水印预览版.pptx"
WATERMARK_MANIFEST_NAME = ".watermark_manifest.json"
WATERMARK_SHAPE_NAME = "__REVIEW_WATERMARK__"


def resolve_watermark_text(stage: str = "review", custom_text: str = "") -> str:
    """Resolve effective review watermark text from explicit override, env var, or stage default."""
    if custom_text and custom_text.strip():
        return custom_text.strip()
    env_text = os.environ.get("PPT_STUDIO_WATERMARK_TEXT", "").strip()
    if env_text:
        return env_text
    if stage in ("sample", "S2_P1P2_SAMPLE", "S3_WAIT_P1P2_APPROVAL"):
        return DEFAULT_SAMPLE_WATERMARK
    return DEFAULT_REVIEW_WATERMARK


def is_watermarked_pptx(path: str | Path) -> bool:
    """Return True if a `.pptx` file is a generated watermarked preview copy."""
    name = Path(path).name.lower()
    return name.endswith(("_水印预览版.pptx", "_watermarked.pptx"))


def filter_master_pptxs(paths: Iterable[Path]) -> list[Path]:
    """Return sorted editable master `.pptx` files, excluding watermark preview copies and Office lock files."""
    out: list[Path] = []
    for p in paths:
        if not p.is_file():
            continue
        name = p.name
        if name.startswith("~$") or name.endswith(".tmp.pptx"):
            continue
        if is_watermarked_pptx(p):
            continue
        out.append(p)
    return sorted(out, key=lambda x: x.name)


def _load_cjk_font(size_px: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    """Load a crisp CJK font across Windows, macOS, and Linux."""
    candidates: list[str] = [
        r"C:\Windows\Fonts\msyhbd.ttc",
        r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\simhei.ttf",
        "/System/Library/Fonts/PingFang.ttc",
        "/System/Library/Fonts/STHeiti Medium.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
        "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
        "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]
    local_fonts = os.environ.get("LOCALAPPDATA", "")
    if local_fonts:
        candidates.insert(0, str(Path(local_fonts) / "Microsoft" / "Windows" / "Fonts" / "AlibabaPuHuiTi-3-65-Medium.ttf"))
    for fp in candidates:
        if Path(fp).exists():
            try:
                return ImageFont.truetype(fp, size_px)
            except Exception:
                continue
    return ImageFont.load_default()


def render_watermark_overlay(
    w: int,
    h: int,
    text: str = DEFAULT_REVIEW_WATERMARK,
    angle: float = 26.0,
    opacity_scale: float = 1.0,
) -> Image.Image:
    """
    Generate a dual-contrast editorial diagonal watermark RGBA overlay.
    Subtle warm-white halo + charcoal-slate ink ensures clear readability on BOTH
    pure-white and dark-obsidian slides without interfering with typography or chart review.
    """
    wm_text = (text or DEFAULT_REVIEW_WATERMARK).strip()
    diag = int((w * w + h * h) ** 0.5) + 160
    layer = Image.new("RGBA", (diag, diag), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)

    font_px = max(18, min(46, int(round(w * 0.022))))
    font = _load_cjk_font(font_px)
    bbox = draw.textbbox((0, 0), wm_text, font=font)
    tw = max(1, bbox[2] - bbox[0])
    th = max(1, bbox[3] - bbox[1])

    step_x = max(tw + int(w * 0.14), int(w * 0.42))
    step_y = max(th + int(h * 0.19), int(h * 0.30))

    stroke_w = max(2, font_px // 16)
    halo_alpha = max(12, min(140, int(round(68 * opacity_scale))))
    ink_alpha = max(14, min(160, int(round(76 * opacity_scale))))

    row_idx = 0
    for y in range(-step_y, diag + step_y, step_y):
        x_offset = (step_x // 2) if (row_idx % 2 == 1) else 0
        for x in range(-step_x + x_offset, diag + step_x, step_x):
            draw.text(
                (x, y),
                wm_text,
                font=font,
                fill=(24, 28, 36, ink_alpha),
                stroke_width=stroke_w,
                stroke_fill=(255, 255, 255, halo_alpha),
            )
        row_idx += 1

    rotated = layer.rotate(angle, resample=Image.Resampling.BICUBIC, expand=False)
    cx, cy = diag // 2, diag // 2
    crop_box = (cx - w // 2, cy - h // 2, cx - w // 2 + w, cy - h // 2 + h)
    return rotated.crop(crop_box)


def _wm_manifest_path(folder: Path) -> Path:
    return folder.resolve() / WATERMARK_MANIFEST_NAME


def _load_wm_manifest(folder: Path) -> dict:
    mp = _wm_manifest_path(folder)
    if not mp.exists():
        return {"files": {}, "pptx_copies": {}}
    try:
        data = json.loads(mp.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            data.setdefault("files", {})
            data.setdefault("pptx_copies", {})
            return data
    except Exception:
        pass
    return {"files": {}, "pptx_copies": {}}


def _save_wm_manifest(folder: Path, data: dict) -> None:
    mp = _wm_manifest_path(folder)
    mp.parent.mkdir(parents=True, exist_ok=True)
    mp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def _manifest_rel_key(manifest_dir: Path, file_path: Path) -> str:
    try:
        return file_path.resolve().relative_to(manifest_dir.resolve()).as_posix()
    except ValueError:
        return file_path.name


def _record_wm_manifest_entry(manifest_dir: Path, file_path: Path, text: str) -> None:
    if not file_path.exists():
        return
    manifest = _load_wm_manifest(manifest_dir)
    key = _manifest_rel_key(manifest_dir, file_path)
    manifest["files"][key] = {
        "sha256": sha256_file(file_path),
        "text": text,
    }
    _save_wm_manifest(manifest_dir, manifest)


def _is_file_already_watermarked(file_path: Path, manifest_dir: Path) -> bool:
    if not file_path.exists():
        return False
    manifest = _load_wm_manifest(manifest_dir)
    key = _manifest_rel_key(manifest_dir, file_path)
    entry = manifest.get("files", {}).get(key)
    if isinstance(entry, dict) and entry.get("sha256") == sha256_file(file_path):
        return True
    ext = file_path.suffix.lower()
    if ext == ".png":
        try:
            with Image.open(file_path) as im:
                if str(im.info.get("ppt_studio_watermark") or "").strip():
                    return True
        except Exception:
            pass
    elif ext == ".pdf":
        try:
            import pymupdf  # type: ignore
            with pymupdf.open(str(file_path)) as doc:
                kw = str((doc.metadata or {}).get("keywords") or "")
                if "ppt_studio_watermark=" in kw:
                    return True
        except Exception:
            pass
    return False


def watermark_image_file(
    img_path: str | Path,
    text: str = DEFAULT_REVIEW_WATERMARK,
    *,
    force: bool = False,
    manifest_dir: Path | None = None,
) -> bool:
    """
    Idempotently apply a dual-contrast diagonal review watermark to a PNG/JPG/WebP image.
    Returns True if newly stamped, False if skipped because it was already watermarked.
    """
    p = Path(img_path).resolve()
    if not p.is_file():
        return False
    m_dir = (manifest_dir or p.parent).resolve()
    wm_text = (text or DEFAULT_REVIEW_WATERMARK).strip()

    if not force and _is_file_already_watermarked(p, m_dir):
        return False

    with Image.open(p) as raw:
        orig_mode = raw.mode
        base_rgba = raw.convert("RGBA")

    overlay = render_watermark_overlay(base_rgba.width, base_rgba.height, wm_text)
    composited = Image.alpha_composite(base_rgba, overlay)

    tmp_path = p.with_name(f".{p.stem}.wm_tmp{p.suffix}")
    ext = p.suffix.lower()
    if ext == ".png":
        pnginfo = PngImagePlugin.PngInfo()
        pnginfo.add_text("ppt_studio_watermark", wm_text)
        out_img = composited if orig_mode == "RGBA" else composited.convert("RGB")
        out_img.save(tmp_path, format="PNG", pnginfo=pnginfo)
    elif ext in (".jpg", ".jpeg"):
        composited.convert("RGB").save(tmp_path, format="JPEG", quality=92)
    else:
        composited.convert("RGB").save(tmp_path)

    os.replace(tmp_path, p)
    _record_wm_manifest_entry(m_dir, p, wm_text)
    return True


def watermark_pdf_file(
    pdf_path: str | Path,
    text: str = DEFAULT_REVIEW_WATERMARK,
    *,
    force: bool = False,
    manifest_dir: Path | None = None,
) -> bool:
    """
    Idempotently stamp a crisp transparent diagonal review watermark onto every page of a PDF
    using PyMuPDF (`pymupdf`). Gracefully returns False if PyMuPDF is not installed.
    """
    p = Path(pdf_path).resolve()
    if not p.is_file():
        return False
    m_dir = (manifest_dir or p.parent).resolve()
    wm_text = (text or DEFAULT_REVIEW_WATERMARK).strip()

    if not force and _is_file_already_watermarked(p, m_dir):
        return False

    try:
        import pymupdf  # type: ignore
    except ImportError:
        return False

    tmp_path = p.with_name(f".{p.stem}.wm_tmp.pdf")
    overlay_cache: dict[tuple[int, int], bytes] = {}
    with pymupdf.open(str(p)) as doc:
        meta = dict(doc.metadata or {})
        existing_kw = str(meta.get("keywords") or "")
        if not force and "ppt_studio_watermark=" in existing_kw:
            _record_wm_manifest_entry(m_dir, p, wm_text)
            return False

        for page in doc:
            rect = page.rect
            pw = max(640, min(2000, int(round(rect.width * 2))))
            ph = max(360, min(2000, int(round(rect.height * 2))))
            key = (pw, ph)
            if key not in overlay_cache:
                ov = render_watermark_overlay(pw, ph, wm_text)
                buf = io.BytesIO()
                ov.save(buf, format="PNG", optimize=True)
                overlay_cache[key] = buf.getvalue()
            page.insert_image(rect, stream=overlay_cache[key], overlay=True)

        marker = f"ppt_studio_watermark={wm_text}"
        meta["keywords"] = f"{existing_kw}; {marker}".strip("; ") if existing_kw else marker
        doc.set_metadata(meta)
        doc.save(str(tmp_path), deflate=True, garbage=3)

    os.replace(tmp_path, p)
    _record_wm_manifest_entry(m_dir, p, wm_text)
    return True


def create_watermarked_pptx_copy(
    src_pptx: str | Path,
    out_pptx: str | Path | None = None,
    text: str = DEFAULT_REVIEW_WATERMARK,
) -> Path:
    """
    Create a non-destructive sibling watermarked `.pptx` preview copy (`<stem>_水印预览版.pptx`)
    by overlaying a locked full-slide transparent PNG watermark across every slide.
    The source editable master `.pptx` is NEVER modified (verified via SHA-256).
    """
    src = Path(src_pptx).resolve()
    orig_hash = sha256_file(src)
    wm_text = (text or DEFAULT_REVIEW_WATERMARK).strip()
    dst = Path(out_pptx).resolve() if out_pptx else src.with_name(f"{src.stem}{WATERMARK_PPTX_SUFFIX}")

    with tempfile.TemporaryDirectory(prefix="ppt_wm_pptx_") as tmpdir:
        work = Path(tmpdir) / "work.pptx"
        shutil.copy2(src, work)
        prs = Presentation(str(work))
        sw = prs.slide_width
        sh = prs.slide_height
        img_w = 1600
        img_h = max(600, int(round(img_w * (float(sh) / float(sw)))))
        overlay = render_watermark_overlay(img_w, img_h, wm_text)
        buf = io.BytesIO()
        overlay.save(buf, format="PNG", optimize=True)
        png_bytes = buf.getvalue()

        for slide in prs.slides:
            for shp in list(slide.shapes):
                if getattr(shp, "name", "") == WATERMARK_SHAPE_NAME:
                    shp._element.getparent().remove(shp._element)
            pic = slide.shapes.add_picture(io.BytesIO(png_bytes), 0, 0, width=sw, height=sh)
            pic.name = WATERMARK_SHAPE_NAME
            cNvPicPr = pic._element.find(f".//{{{P_NS}}}cNvPicPr")
            if cNvPicPr is not None:
                locks = cNvPicPr.find(f"{{{A_NS}}}picLocks")
                if locks is None:
                    locks = OxmlElement("a:picLocks")
                    cNvPicPr.append(locks)
                locks.set("noChangeAspect", "1")
                locks.set("noMove", "1")
                locks.set("noResize", "1")
                locks.set("noSelect", "1")

        out_tmp = Path(tmpdir) / "out_wm.pptx"
        prs.save(str(out_tmp))
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(out_tmp, dst)

    after_hash = sha256_file(src)
    if orig_hash != after_hash:
        raise RuntimeError(f"Integrity violation: clean master {src} changed during watermarked copy creation!")
    return dst


def apply_review_watermarks_to_dir(
    target_dir: str | Path,
    text: str = DEFAULT_REVIEW_WATERMARK,
    *,
    create_pptx_copy: bool = True,
    force: bool = False,
) -> dict:
    """
    Deterministically watermark all pre-delivery review outputs in a stage directory:
    - 144 DPI preview PNGs (`逐页预览/*.png`, `previews*/*.png`, root `*.png`)
    - Overview contact sheets (`*.jpg` / `*.jpeg`)
    - Exported review PDFs (`*.pdf`)
    - Non-destructive sibling `<master>_水印预览版.pptx` (editable master `.pptx` stays untouched!)
    Fully idempotent across repeated `gate` invocations.
    """
    folder = Path(target_dir).resolve()
    wm_text = (text or DEFAULT_REVIEW_WATERMARK).strip()
    summary: dict = {
        "dir": str(folder),
        "watermark_text": wm_text,
        "images_stamped": 0,
        "images_skipped": 0,
        "pdfs_stamped": 0,
        "pdfs_skipped": 0,
        "watermarked_pptx": None,
        "master_pptx": None,
    }
    if not folder.exists():
        return summary

    img_candidates: list[Path] = []
    for pattern in ("*.png", "*.jpg", "*.jpeg", "逐页预览/*.png", "previews*/*.png", "preview_*/*.png"):
        img_candidates.extend(folder.glob(pattern))
    seen_imgs: set[Path] = set()
    for img_p in sorted(img_candidates, key=lambda x: str(x)):
        rp = img_p.resolve()
        if rp in seen_imgs or rp.name.startswith("."):
            continue
        seen_imgs.add(rp)
        if watermark_image_file(rp, wm_text, force=force, manifest_dir=folder):
            summary["images_stamped"] += 1
        else:
            summary["images_skipped"] += 1

    for pdf_p in sorted(folder.glob("*.pdf")):
        if pdf_p.name.startswith("."):
            continue
        if watermark_pdf_file(pdf_p, wm_text, force=force, manifest_dir=folder):
            summary["pdfs_stamped"] += 1
        else:
            summary["pdfs_skipped"] += 1

    masters = filter_master_pptxs(folder.glob("*.pptx"))
    if masters:
        master = masters[-1]
        summary["master_pptx"] = str(master)
        if create_pptx_copy:
            wm_pptx = master.with_name(f"{master.stem}{WATERMARK_PPTX_SUFFIX}")
            master_hash = sha256_file(master)
            manifest = _load_wm_manifest(folder)
            prev_rec = manifest.get("pptx_copies", {}).get(wm_pptx.name)
            needs_build = (
                force
                or not wm_pptx.exists()
                or not isinstance(prev_rec, dict)
                or prev_rec.get("master_sha256") != master_hash
                or prev_rec.get("text") != wm_text
            )
            if needs_build:
                create_watermarked_pptx_copy(master, wm_pptx, wm_text)
                manifest = _load_wm_manifest(folder)
                manifest["pptx_copies"][wm_pptx.name] = {
                    "master": master.name,
                    "master_sha256": master_hash,
                    "copy_sha256": sha256_file(wm_pptx),
                    "text": wm_text,
                }
                _save_wm_manifest(folder, manifest)
            summary["watermarked_pptx"] = str(wm_pptx)

    return summary


def dir_has_review_watermarks(target_dir: str | Path) -> bool:
    """Return True if a directory contains any review watermark artifacts."""
    folder = Path(target_dir).resolve()
    if not folder.exists():
        return False
    if _wm_manifest_path(folder).exists():
        return True
    for p in folder.glob("*.pptx"):
        if is_watermarked_pptx(p):
            return True
    for p in list(folder.glob("*.png")) + list(folder.glob("逐页预览/*.png")) + list(folder.glob("previews*/*.png")):
        try:
            with Image.open(p) as im:
                if str(im.info.get("ppt_studio_watermark") or "").strip():
                    return True
        except Exception:
            pass
    for pdf_p in folder.glob("*.pdf"):
        try:
            import pymupdf  # type: ignore
            with pymupdf.open(str(pdf_p)) as doc:
                if "ppt_studio_watermark=" in str((doc.metadata or {}).get("keywords") or ""):
                    return True
        except Exception:
            pass
    return False


def cleanup_watermarks_and_reexport_clean(
    target_dir: str | Path,
    *,
    dpi: int = 144,
    force_reexport: bool = False,
) -> dict:
    """
    Finalize a deliverable directory upon `deliver` (`S7_DELIVERED`):
    1. Delete any `*_水印预览版.pptx` preview copies and `.watermark_manifest.json`.
    2. Re-export 100% clean, watermark-free `.pdf`, 144 DPI PNGs, and overview contact sheet
       directly from the untouched clean editable master `.pptx` (verifying master SHA-256 unchanged).
    """
    folder = Path(target_dir).resolve()
    result: dict = {
        "dir": str(folder),
        "had_watermarks": False,
        "removed_files": [],
        "master_pptx": None,
        "reexported": False,
        "sha256_verified": False,
        "pdf": None,
        "preview_dir": None,
        "overview": None,
        "note": "",
    }
    if not folder.exists():
        return result

    had_wm = dir_has_review_watermarks(folder)
    result["had_watermarks"] = had_wm

    for p in list(folder.glob("*.pptx")):
        if is_watermarked_pptx(p):
            try:
                p.unlink()
                result["removed_files"].append(p.name)
            except OSError:
                pass
    mp = _wm_manifest_path(folder)
    if mp.exists():
        try:
            mp.unlink()
            result["removed_files"].append(mp.name)
        except OSError:
            pass

    masters = filter_master_pptxs(folder.glob("*.pptx"))
    if not masters:
        result["note"] = "未找到可重导出的无水印主 PPTX 文件"
        return result

    master = masters[-1]
    result["master_pptx"] = str(master)
    if not had_wm and not force_reexport:
        result["sha256_verified"] = True
        result["note"] = "目录原本无审阅水印，无需重新导出"
        return result

    orig_hash = sha256_file(master)

    existing_pdfs = sorted(folder.glob("*.pdf"))
    pdf_target = existing_pdfs[-1] if existing_pdfs else master.with_suffix(".pdf")

    prev_target: Path | None = None
    for cand_name in ("逐页预览", "previews_144dpi"):
        if (folder / cand_name).is_dir():
            prev_target = folder / cand_name
            break
    if prev_target is None:
        prev_glob = sorted(p for p in folder.glob("previews*") if p.is_dir())
        prev_target = prev_glob[0] if prev_glob else (folder / "previews_144dpi")

    existing_overviews = [
        p for p in sorted(folder.glob("*.jpg")) + sorted(folder.glob("*.jpeg"))
        if any(k in p.name for k in ("全览", "总览", "合图"))
    ]
    overview_target = existing_overviews[0] if existing_overviews else None

    for loose_png in folder.glob("page-*.png"):
        try:
            loose_png.unlink()
            result["removed_files"].append(loose_png.name)
        except OSError:
            pass

    try:
        try:
            exp = export_pdf_and_previews(
                master,
                pdf_path=pdf_target,
                preview_dir=prev_target,
                dpi=dpi,
                normalize_via_resave=False,
                watermark_text=None,
            )
        except subprocess.CalledProcessError:
            exp = export_pdf_and_previews(
                master,
                pdf_path=pdf_target,
                preview_dir=prev_target,
                dpi=dpi,
                normalize_via_resave=True,
                watermark_text=None,
            )
        result["reexported"] = True
        result["pdf"] = exp.get("pdf")
        result["preview_dir"] = exp.get("preview_dir")

        for other_pdf in existing_pdfs:
            if other_pdf.resolve() != pdf_target.resolve():
                try:
                    import pymupdf  # type: ignore
                    with pymupdf.open(str(other_pdf)) as doc:
                        if "ppt_studio_watermark=" in str((doc.metadata or {}).get("keywords") or ""):
                            shutil.copy2(pdf_target, other_pdf)
                except Exception:
                    pass

        fresh_pngs = sorted(prev_target.glob("page-*.png"))
        if overview_target and fresh_pngs:
            cols = 2 if len(fresh_pngs) <= 4 else 3
            build_contact_sheet(fresh_pngs, overview_target, cols=cols, watermark_text=None)
            result["overview"] = str(overview_target)
        result["note"] = "已清除审阅水印并重新导出无水印正式交付版"
    except FileNotFoundError as exc:
        result["note"] = f"已移除水印预览副本，但本机未检测到渲染引擎，跳过 PDF/PNG 重导出：{exc}"

    after_hash = sha256_file(master)
    if orig_hash != after_hash:
        raise RuntimeError(f"Integrity violation: clean master {master} changed during clean delivery export!")
    result["sha256_verified"] = True
    return result
