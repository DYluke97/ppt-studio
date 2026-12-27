#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
engine/ui_design_router.py
==========================
0-Token offline precision router across ALL 6 curated design UI libraries:
  - 5 shadcn MCP registries:
      @react-bits        (https://reactbits.dev/r/registry.json)
      @cult-ui           (https://www.cult-ui.com/r/registry.json)
      @animate-ui        (https://animate-ui.com/r/registry.json)
      @aceternity        (https://ui.aceternity.com/registry/registry.json)
      @motion-primitives (https://motion-primitives.com/c/registry.json)
  - 1 MIT npm + llms.txt catalog (9 AI/WebGL micro-effect libraries):
      libraries.dev      (https://libraries.dev/llms.txt)

Usage:
  python engine/ui_design_router.py --sync
  python engine/ui_design_router.py --query "液态金属 极光 聚光卡片" --target ppt --json
  python engine/ui_design_router.py --query "流光边框 数字滚动" --target web --json
  python engine/ui_design_router.py --stats
"""

from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.request
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

REPO_ROOT = Path(__file__).resolve().parents[1]
TOOLKITS_DIR = REPO_ROOT / "assets" / "toolkits"
CATALOG_PATH = TOOLKITS_DIR / "catalog.json"

SHADCN_REGISTRIES = [
    {
        "namespace": "@motion-primitives",
        "label": "Motion Primitives",
        "index_url": "https://motion-primitives.com/c/registry.json",
        "item_tpl": "https://motion-primitives.com/c/{name}.json",
        "role": "苹果级极简微交互、高级文字动效、翻滚数字、渐进模糊、对比滑块（质量密度最高、零AI味）",
        "base_taste_bonus": 18,
    },
    {
        "namespace": "@react-bits",
        "label": "React Bits",
        "index_url": "https://reactbits.dev/r/registry.json",
        "item_tpl": "https://reactbits.dev/r/{name}.json",
        "role": "WebGL 着色器/流体/噪点/抖动/金属漆底纹、商标滚带、创意排版背景",
        "base_taste_bonus": 10,
    },
    {
        "namespace": "@cult-ui",
        "label": "Cult UI",
        "index_url": "https://www.cult-ui.com/r/registry.json",
        "item_tpl": "https://www.cult-ui.com/r/{name}.json",
        "role": "拟物纹理卡片、镜面模糊着色器、分形网格、切口/极简卡片与工业面板",
        "base_taste_bonus": 12,
    },
    {
        "namespace": "@aceternity",
        "label": "Aceternity UI",
        "index_url": "https://ui.aceternity.com/registry/registry.json",
        "item_tpl": "https://ui.aceternity.com/registry/{name}.json",
        "role": "戏剧聚光灯、光束线、雨滴着色器、视差画廊、Bento 网格（需过滤霓虹炫技件）",
        "base_taste_bonus": 6,
    },
    {
        "namespace": "@animate-ui",
        "label": "Animate UI",
        "index_url": "https://animate-ui.com/r/registry.json",
        "item_tpl": "https://animate-ui.com/r/{name}.json",
        "role": "Radix/Base 交互原语、文字拆解动画、克制背景层、动效矢量图标",
        "base_taste_bonus": 8,
    },
]

LIBRARIES_DEV_ITEMS = [
    {"name": "metal-fx", "pkg": "metal-fx", "title": "Liquid Metal", "tags": ["metal", "liquid", "shader", "webgl", "chrome", "silver", "titanium", "headline", "badge", "logo", "cover", "金属", "液态", "钛", "拉丝", "封面", "徽标"], "desc": "Real-time WebGL liquid metal material for headline text, badges, icons and buttons (MIT)."},
    {"name": "img-fx", "pkg": "img-fx", "title": "Image FX", "tags": ["image", "reveal", "webgl", "shader", "blur", "gallery", "photo", "显影", "图片", "画廊", "渐显"], "desc": "WebGL loading and optical reveal effect for photography and hero visuals (MIT)."},
    {"name": "distortion-waves", "pkg": "distortion-waves", "title": "Distortion Waves", "tags": ["wave", "distortion", "transition", "webgl", "morph", "转场", "波纹", "切换"], "desc": "WebGL distortion wave carrying one view smoothly into another (MIT)."},
    {"name": "border-beam", "pkg": "border-beam", "title": "Border Beam", "tags": ["border", "beam", "card", "cta", "input", "highlight", "光束", "边框", "卡片", "高亮"], "desc": "Animated travelling light beam or soft pulse along card/button edges (MIT)."},
    {"name": "liquid-gooey", "pkg": "liquid-gooey", "title": "Gooey", "tags": ["liquid", "gooey", "blob", "morph", "menu", "流体", "融合", "液态"], "desc": "Liquid gooey menu merges, organic blob morphs and image melts (MIT)."},
    {"name": "thinking-orbs", "pkg": "thinking-orbs", "title": "Thinking Orbs", "tags": ["thinking", "ai", "agent", "loader", "status", "orb", "思考", "加载", "智能体"], "desc": "Minimal dot-orb AI status indicators (thinking/searching/writing/listening, waits >=2s) (MIT)."},
    {"name": "voice-ring", "pkg": "voice-ring", "title": "Voice Ring", "tags": ["voice", "audio", "ring", "ai", "speech", "语音", "声波", "圆环"], "desc": "Voice-reactive ring of light responding to live speech and emotion (MIT)."},
    {"name": "voice-glow", "pkg": "voice-glow", "title": "Voice Glow", "tags": ["voice", "audio", "glow", "mic", "语音", "光晕"], "desc": "Audio-reactive glow for voice interfaces and dictation bars (MIT)."},
    {"name": "bot-avatars", "pkg": "bot-avatars", "title": "Bot Avatars", "tags": ["bot", "avatar", "agent", "character", "3d", "头像", "助手"], "desc": "Plush 3D AI agent avatars with idle, working and sleeping states (MIT)."},
]

INTENT_SYNONYMS: dict[str, list[str]] = {
    "封面": ["spotlight", "dither", "aurora", "silk", "metal", "shader", "grain", "noise", "beams", "hero", "mesh"],
    "底图": ["background", "shader", "dither", "grain", "noise", "silk", "aurora", "grid", "fractal", "mesh", "blur"],
    "底纹": ["dither", "grain", "noise", "grid", "dot", "texture", "fractal", "beams"],
    "背景": ["background", "shader", "dither", "aurora", "silk", "grid", "spotlight", "wavy", "gradient", "fog"],
    "金属": ["metal", "metallic", "liquid", "chrome", "shimmer", "spotlight", "shader"],
    "黑金": ["spotlight", "metal", "metallic", "beam", "shimmer", "border", "shader", "silk"],
    "光影": ["spotlight", "beam", "lens", "blur", "shader", "glow", "aurora", "light", "dither"],
    "聚光": ["spotlight", "beam", "lens", "glow"],
    "质感": ["texture", "grain", "noise", "dither", "metallic", "minimal", "blur", "lens"],
    "纹理": ["texture", "grain", "noise", "dither", "fractal", "grid"],
    "噪点": ["dither", "noise", "grain", "texture"],
    "粒子": ["dither", "stars", "grid", "dot", "canvas"],
    "网格": ["grid", "fractal", "bento", "dot", "boxes", "cutout"],
    "卡片": ["card", "texture-card", "minimal-card", "cutout-card", "shift-card", "bento", "tilt", "border-trail"],
    "拟物": ["texture-card", "texture-button", "metal-fx", "tilt"],
    "极简": ["minimal", "progressive-blur", "text-effect", "sliding-number", "spotlight", "grid", "texture-card"],
    "排版": ["text", "split", "morph", "shimmer", "scramble", "rolling", "marquee", "loop"],
    "文字": ["text-effect", "text-morph", "text-shimmer", "text-roll", "splitting", "text-animate", "scramble"],
    "标题": ["text-effect", "text-morph", "metal-fx", "splitting", "shimmer", "blur"],
    "数字": ["number", "sliding-number", "animated-number", "counter", "count"],
    "数据": ["number", "sliding-number", "animated-number", "bento", "grid", "card", "compare"],
    "对比": ["image-comparison", "compare", "split", "before", "after"],
    "商标": ["logo", "logoloop", "infinite-slider", "marquee", "infinite-moving"],
    "画廊": ["parallax", "carousel", "infinite-slider", "bento", "image-comparison", "img-fx", "gallery"],
    "视差": ["parallax", "tilt", "scroll", "lens"],
    "动效": ["motion", "morph", "transition", "text-effect", "sliding-number", "wave", "scroll"],
    "流体": ["liquid", "silk", "aurora", "wavy", "gooey", "fluid", "wave", "mesh"],
    "科技": ["grid", "beam", "spotlight", "dither", "fractal", "shader", "scramble", "border-beam"],
    "东方": ["silk", "fog", "blur", "grain", "minimal", "img-fx", "text-effect"],
    "奢华": ["metal-fx", "metallic", "spotlight", "silk", "progressive-blur", "texture-card"],
    "ai": ["thinking-orbs", "border-beam", "voice-ring", "text-shimmer", "spotlight", "metal-fx"],
    "官网": ["spotlight", "bento", "parallax", "infinite-slider", "text-effect", "progressive-blur", "marquee"],
    "流光": ["border-trail", "border-beam", "beam", "shimmer", "glow"],
    "六边形": ["hexagon", "grid", "fractal", "background"],
    "极光": ["aurora", "silk", "shader", "gradient", "mesh"],
    "波纹": ["waves", "wave", "distortion-waves", "ripple", "shader"],
}

SLOP_PENALTY_KEYWORDS = [
    "fireworks", "confetti", "balloon", "party", "sparkle", "rainbow",
    "meteor", "shooting-stars", "vortex", "lamp", "wobble", "bounce",
    "3d-pin", "floating-dock", "macbook", "comic", "pixel-card", "splash-cursor",
    "ribbons", "balatro", "hyperspeed", "falling-text", "fuzzy-text",
]

HIGH_CRAFT_BOOST_KEYWORDS = [
    "dither", "metallic", "metal-fx", "silk", "grain", "noise", "spotlight",
    "progressive-blur", "text-effect", "text-morph", "text-shimmer",
    "sliding-number", "animated-number", "image-comparison", "infinite-slider",
    "texture-card", "minimal-card", "cutout-card", "shader-lens-blur",
    "canvas-fractal-grid", "border-trail", "border-beam", "tracing-beam",
    "bento-grid", "parallax", "img-fx", "logoloop", "tilt", "splitting",
]


def fetch_text(url: str) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (compatible; design-studio-router/2.0)",
            "Accept": "application/json, text/plain, */*",
        },
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        return resp.read().decode("utf-8", errors="replace")


def sync_catalog() -> dict:
    TOOLKITS_DIR.mkdir(parents=True, exist_ok=True)
    catalog_items: list[dict] = []
    stats: dict[str, int] = {}

    for reg in SHADCN_REGISTRIES:
        ns = reg["namespace"]
        print(f"[SYNC] {ns:20s} <- {reg['index_url']}")
        raw = json.loads(fetch_text(reg["index_url"]))
        items = raw.get("items", []) if isinstance(raw, dict) else raw
        kept = 0
        for it in items:
            name = it.get("name", "")
            if not name:
                continue
            if ns == "@react-bits" and re.search(r"-(JS-CSS|JS-TW|TS-CSS)$", name):
                continue
            if name.endswith("-demo") or "deprecated alias" in (it.get("description") or "").lower():
                continue
            if ns == "@animate-ui" and name.startswith("icons-"):
                continue
            desc = (it.get("description") or "").strip()
            title = (it.get("title") or name).strip()
            ctype = it.get("type", "registry:ui")
            catalog_items.append({
                "namespace": ns,
                "site": reg["label"],
                "name": name,
                "ref": f"{ns}/{name}",
                "title": title,
                "description": desc,
                "type": ctype,
                "install": f"npx shadcn@latest add {ns}/{name}",
                "source_kind": "shadcn-mcp",
                "base_bonus": reg["base_taste_bonus"],
            })
            kept += 1
        stats[ns] = kept

    for it in LIBRARIES_DEV_ITEMS:
        catalog_items.append({
            "namespace": "libraries.dev",
            "site": "Libraries.dev (MIT npm)",
            "name": it["name"],
            "ref": f"npm:{it['pkg']}",
            "title": it["title"],
            "description": it["desc"],
            "tags": it["tags"],
            "type": "npm:webgl-effect",
            "install": f"npm install {it['pkg']}",
            "source_kind": "libraries-dev-npm",
            "base_bonus": 15,
        })
    stats["libraries.dev"] = len(LIBRARIES_DEV_ITEMS)

    payload = {"stats": stats, "total_indexed": len(catalog_items), "items": catalog_items}
    CATALOG_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return payload


def expand_tokens(query: str) -> list[str]:
    q_low = query.lower()
    tokens = set(re.findall(r"[a-z0-9\-]+", q_low))
    for zh_or_en, syns in INTENT_SYNONYMS.items():
        if zh_or_en in q_low:
            tokens.update(syns)
    return sorted(tokens)


def usage_hint(item: dict, target: str) -> str:
    ns = item["namespace"]
    name_l = item["name"].lower()
    if target == "ppt":
        if any(k in name_l for k in ["shader", "dither", "aurora", "silk", "metal", "spotlight", "grid", "fractal", "beam", "gradient", "wavy", "background", "noise", "grain", "lens"]):
            return "PPT/海报静态视觉层：按品牌色渲染为 2× PNG 铺底，上方叠加原生可编辑标题与图表"
        if any(k in name_l for k in ["card", "bento", "compare", "lightboard", "cutout", "texture", "tilt"]):
            return "高保真局部卡片切片：导出 2× PNG 作为产品 UI 示意，严禁用位图替代正文与数据表"
        return "封面视觉元素或显式动效：静态交付取关键定格帧 2× PNG，正文保持原生字体可编辑"
    if target == "motion":
        return "60fps 动效集成：严禁弹跳曲线，建议 Ease-out 250–650ms"
    if ns == "libraries.dev":
        return "网页/Studio 原生集成：通过 npm 安装 MIT 包，单屏最多 1 处主特效"
    return "网页/H5/HTML 演示原生集成：安装组件源码后统一绑定当前项目 CSS 变量"


def route_query(
    query: str,
    target: str = "ppt",
    top_k: int = 8,
    namespace: str = "",
    allow_flashy: bool = False,
) -> list[dict]:
    if not CATALOG_PATH.exists():
        sync_catalog()
    data = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    items = data.get("items", []) if isinstance(data, dict) else data
    clean_ns = namespace.strip()
    if clean_ns:
        items = [it for it in items if it.get("namespace") == clean_ns]

    if not query.strip():
        picked = []
        for it in items[:top_k]:
            out = dict(it)
            out["score"] = float(it.get("base_bonus", 10))
            out["usage"] = usage_hint(it, target)
            picked.append(out)
        return picked

    tokens = expand_tokens(query)
    q_low = query.lower()

    scored: list[tuple[float, dict, list[str]]] = []
    for it in items:
        hay = " ".join([
            it.get("name", ""),
            it.get("title", ""),
            it.get("description", ""),
            " ".join(it.get("tags", [])),
        ]).lower()
        name_l = it.get("name", "").lower()

        hits = []
        score = 0.0
        for tok in tokens:
            if tok in name_l:
                score += 22.0
                hits.append(tok)
            elif tok in hay:
                score += 10.0
                hits.append(tok)
        if not hits:
            continue

        score += it.get("base_bonus", 0) * 0.6

        if target == "ppt":
            if any(k in name_l for k in ["dither", "shader", "silk", "metal", "spotlight", "grid", "texture", "minimal", "fractal", "aurora", "grain", "noise", "lens", "cutout", "bento"]):
                score += 14.0
            if any(k in name_l for k in ["cursor", "dock", "dialog", "popover", "accordion", "tooltip", "sidebar", "checkbox", "radio", "switch", "tabs"]):
                score -= 18.0
        elif target == "web":
            if it["namespace"] in ("@motion-primitives", "@cult-ui", "libraries.dev"):
                score += 8.0
        elif target == "motion":
            if any(k in name_l for k in ["text", "number", "morph", "beam", "wave", "slider", "marquee", "loop", "shimmer", "scroll", "reveal"]):
                score += 14.0

        if any(k in name_l for k in HIGH_CRAFT_BOOST_KEYWORDS):
            score += 10.0

        slop_flag = False
        for bad in SLOP_PENALTY_KEYWORDS:
            if bad in name_l and bad not in q_low:
                score -= 26.0
                slop_flag = True

        if not allow_flashy and slop_flag and score < 20:
            continue

        scored.append((score, {**it, "slop_warn": slop_flag, "matched": hits[:5]}, hits))

    scored.sort(key=lambda x: x[0], reverse=True)

    picked = []
    ns_counts: dict[str, int] = {}
    cap = top_k if clean_ns else 3
    for sc, it, _ in scored:
        ns = it["namespace"]
        if ns_counts.get(ns, 0) >= cap:
            continue
        ns_counts[ns] = ns_counts.get(ns, 0) + 1
        it["score"] = round(sc, 1)
        it["usage"] = usage_hint(it, target)
        picked.append(it)
        if len(picked) >= top_k:
            break
    return picked


def main() -> None:
    ap = argparse.ArgumentParser(description="0-Token Design UI Registry Precision Router (6 sites)")
    ap.add_argument("--sync", action="store_true", help="Refresh local offline registry cache from all 6 sites")
    ap.add_argument("--stats", action="store_true", help="Show cached registry counts")
    ap.add_argument("--query", "-q", type=str, default="", help="Chinese or English visual/UI need")
    ap.add_argument("--namespace", "--site", dest="namespace", type=str, default="", help="Filter to a specific UI site namespace")
    ap.add_argument("--target", choices=["ppt", "web", "motion"], default="ppt", help="Delivery target")
    ap.add_argument("--top", type=int, default=8, help="Number of recommendations")
    ap.add_argument("--json", action="store_true", help="Output JSON")
    args = ap.parse_args()

    if args.sync:
        payload = sync_catalog()
        if args.json and not args.query and not args.namespace:
            print(json.dumps({"total_indexed": payload["total_indexed"], "stats": payload["stats"]}, ensure_ascii=False, indent=2))
            return

    if args.stats:
        if not CATALOG_PATH.exists():
            sync_catalog()
        data = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
        print(json.dumps({"total_indexed": data["total_indexed"], "stats": data["stats"]}, ensure_ascii=False, indent=2))
        return

    if not args.query and not args.namespace:
        ap.print_help()
        return

    results = route_query(args.query, target=args.target, top_k=args.top, namespace=args.namespace)
    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=2))
        return

    for idx, r in enumerate(results, 1):
        print(f"{idx}. {r['ref']} ({r['site']}) score={r['score']} — {r.get('description', '')[:100]}")


if __name__ == "__main__":
    main()
