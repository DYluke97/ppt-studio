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
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont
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
) -> dict[str, str]:
    """
    Cross-platform safe exporter: converts `.pptx` to `.pdf` and 144 DPI PNGs using standard
    LibreOffice (`soffice --headless`) + PyMuPDF/pdftoppm, with optional `PPT_STUDIO_LOKIT_CLI` fallback.
    Original `.pptx` integrity is verified via SHA-256 before and after export.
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
) -> Path:
    """Stitch slide preview PNGs into a crisp client-review contact sheet (e.g., P1+P2 sample board)."""
    paths = [Path(p) for p in image_paths if Path(p).exists()]
    if not paths:
        raise ValueError("No preview PNGs provided for contact sheet.")
    imgs = [Image.open(p).convert("RGB") for p in paths]
    ratio = imgs[0].height / imgs[0].width
    tile_h = int(round(tile_w * ratio))
    cols = max(1, min(cols, len(imgs)))
    rows = (len(imgs) + cols - 1) // cols
    label_h = 34
    canvas_w = pad + cols * (tile_w + pad)
    canvas_h = pad + rows * (tile_h + label_h + pad)
    sheet = Image.new("RGB", (canvas_w, canvas_h), bg_rgb)
    draw = ImageDraw.Draw(sheet)
    try:
        font = None
        for fp in (
            r"C:\Windows\Fonts\msyh.ttc",
            "/System/Library/Fonts/PingFang.ttc",
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ):
            if Path(fp).exists():
                font = ImageFont.truetype(fp, 20)
                break
        if font is None:
            font = ImageFont.load_default()
    except Exception:
        font = ImageFont.load_default()

    for idx, im in enumerate(imgs):
        r, c = divmod(idx, cols)
        x = pad + c * (tile_w + pad)
        y = pad + r * (tile_h + label_h + pad)
        resized = im.resize((tile_w, tile_h), Image.Resampling.LANCZOS)
        draw.rectangle((x - 1, y - 1, x + tile_w, y + tile_h), outline=(195, 192, 186), width=1)
        sheet.paste(resized, (x, y))
        draw.text((x, y + tile_h + 6), f"P{idx + 1:02d}  ({paths[idx].name})", fill=(50, 50, 54), font=font)

    out_p = Path(out_path).resolve()
    out_p.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_p, quality=92)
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
