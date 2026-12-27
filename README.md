# Design Studio OSS (`ppt-studio`)

**Agent-First Open-Source Dual Workbench for Commercial PPT & Visual Design · Atelier WebGL2 UI + 6-Site Aesthetic Toolkit Hub + CLI + REST/SSE API + MCP Server**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

**Design Studio**（原 PPT Studio v2.0 全面升级版）是一个面向 **AI Agent 与人类协同** 的开源双工作台系统，覆盖 **商业原生 `.pptx` 演示制作（`projects/`）** 与 **全品类视觉设计（`design_projects/`：海报主视觉、舞台 KT 展板、车身广告、包装瓶标、写真卡、电商 Banner、品牌 VI、折页画册、H5 与 Word 精排）**。

系统将「WebGL2 双工作台总入口 → 6 大独立 UI 设计站工具包挂载 → 需求建单 →（PPT 专有结构化骨架 / 视觉单免骨架直出样稿）→ 审阅自动水印 → 0-Token 去 AI 味质检门禁 → 终稿一键去水印归档」封装为清晰、跨平台（Windows / macOS / Linux / Docker）的统一开源底座。

---

## What's New in v2.0 (Design Studio Upgrade)

- **Dual-Workbench Atelier UI & Live WebGL2 Backdrops**: Redesigned minimalist home hub (`DesignHubLanding`) with two clean portals (**PPT 演示工作台** `projects/` & **视觉设计工作台** `design_projects/`) over live interactive WebGL2 shaders (**流光纸绸 Grainient** / **地形波纹 Waves** / **暗房光绸 Silk**).
- **Visual Design Fast-Track (`--type design`)**: Non-PPT visual design orders skip `02_skeleton.json` completely and jump straight from **需求与规格 + 工具包挂载 → 直出样稿 → 审核修改 → 终稿归档**, with built-in physical/print specs for 10 design categories.
- **6-Site Aesthetic Toolkit Hub (`工具包` & `/api/toolkits`)**: Separately browse, 0-token search, and mount components across **6 curated high-craft UI & WebGL sites** (`React Bits`, `Cult UI`, `Animate UI`, `Aceternity UI`, `Motion Primitives`, `Libraries.dev` — 1,160+ offline-indexed items with real hero previews) plus Chrome CDP Web Style Scout (`engine/capture_web_style.mjs`), 3D MCP Studio, SIL OFL Font Kit, and SVG Icon Kit.
- **Zero-Cliché Curated Templates (8 Flagship Decks)**: Retired 11 legacy cliché templates (low-poly 2.5D, purple-cyan VR metaverse, generic marble-gold) and replaced them with **4 luxury editorial + 4 native Morph/motion** flagship `.pptx` templates with HD previews.
- **Pre-Archive Review Watermark + Clean Delivery**: Running `gate` automatically stamps dual-contrast diagonal review watermarks on pre-approval previews, PDFs, and `*_水印预览版.pptx`; running `deliver` strips watermarks and re-exports 100% clean final PDF/PNGs from the untouched master `.pptx` (SHA-256 verified).
- **Updated Model & Effort Routing**: Supports `Gemini Helium`, `Gemini 4 Neon`, `Claude Sonnet`, `GPT-5`, and `DeepSeek` across all 4 pluggable runners (`manual`, `cli-agent`, `direct-api`, `orca`) with automatic CLI effort clamping.

---

## Architecture / 整体架构

```mermaid
flowchart TB
  subgraph Clients["AI Agents & Users"]
    A1["MCP Clients (Claude / Cursor / Codex / Antigravity)"]
    A2["Shell / CI / Scripts"]
    A3["Browser Atelier Web UI (React + WebGL2 + Motion)"]
    A4["External Orchestrators"]
  end

  subgraph Interfaces["Three Thin Agent-Ready Interfaces"]
    I1["MCP Stdio Server (mcp/dist/index.js · 9 Tools)"]
    I2["Unified CLI (bin/ppt-studio.py --json)"]
    I3["HTTP REST + SSE + OpenAPI 3.1 (studio/server/)"]
  end

  subgraph Runners["Pluggable Runner Adapters"]
    R1["manual (HANDOFF.md)"]
    R2["cli-agent (claude/codex/opencode)"]
    R3["direct-api (OpenAI-compatible)"]
    R4["orca (optional plugin)"]
  end

  subgraph Core["Cross-Platform Python & Node Engine (engine/)"]
    E1["craft_kit.py (OOXML hygiene, watermarks, 144 DPI export)"]
    E2["layout_blocks.py (8 skins + 15 de-AI commercial blocks)"]
    E3["ui_design_router.py (0-Token 6-Site UI Component Router)"]
    E4["capture_web_style.mjs (Chrome CDP Brand Visual Scout)"]
    E5["precheck.py & project_flow.py (projects/ + design_projects/)"]
  end

  A1 --> I1
  A2 --> I2
  A3 --> I3
  A4 --> I3
  I1 --> I3
  I1 --> I2
  I3 --> Runners
  I3 --> I2
  I2 --> Core
```

---

## Quickstart / 快速开始

### 1. Prerequisites
- **Python 3.10+** (`pip install -r requirements.txt`)
- **Node.js 20+** & `pnpm` (or `npm`)
- Optional for `.pptx` -> PDF/144 DPI PNG preview export: **LibreOffice** (`soffice`) + **Poppler** (`pdftoppm`, or Python `PyMuPDF`)

### 2. One-Command Setup / 一键安装与启动（自动兼容 pnpm / npm）

```bash
git clone https://github.com/DYluke97/ppt-studio.git
cd ppt-studio

# 自动装 Python 依赖、初始化配置，并自动识别 pnpm / npm 构建 Design Studio 工作台与 MCP Server
python bin/ppt-studio.py setup

# 一键启动 Design 设计台 + REST/SSE API（默认 http://127.0.0.1:4830）
python bin/ppt-studio.py serve
```

Open **`http://127.0.0.1:4830`** in your browser, or view the live OpenAPI 3.1 schema at **`http://127.0.0.1:4830/api/openapi.json`**.

---

## AI 客户端一句话接入指南（豆包工作版 / Claude Code / Cursor / Codex）

### 1. 首次部署接入（复制发给 AI 客户端，豆包工作版请先切到「本地电脑」模式）

```text
请帮我在本地电脑接入开源项目 Design Studio（https://github.com/DYluke97/ppt-studio.git）：
1. 克隆到本地目录 ppt-studio 并进入目录；
2. 运行 python bin/ppt-studio.py setup（会自动安装 Python 依赖、自动兼容 pnpm/npm 构建 Web 设计台和 MCP Server）；
3. 运行 python bin/ppt-studio.py doctor 向我汇报当前环境就绪情况；
4. 完整阅读 skills/ppt-studio/SKILL.md 并记住这套 PPT 与视觉设计规范（如客户端支持 MCP，顺手挂载 mcp/dist/index.js；不支持则直接走 python bin/ppt-studio.py 命令行）；
5. 运行 python bin/ppt-studio.py serve 启动本地 Design 设计台（http://127.0.0.1:4830）并把访问地址发给我。
```

### 2. 日常一句话派单（PPT 演示 / 视觉设计双模式）

- **做商业 PPT**：
  ```text
  请用本地 ppt-studio 项目的规范帮我做一份 PPT（主题：XXX，约 12 页，原始资料路径：XXX，风格：瑞士精密蓝白 / 欧美建筑画册 / 东方宣纸留白）：
  1. 先用 python bin/ppt-studio.py new --type ppt 建单，规划结构化 02_skeleton.json 并给我确认逐页标题；
  2. 确认后用 engine/layout_blocks.py 与 engine/craft_kit.py 生成原生可编辑 .pptx（单主标题无副标/页码壳，备注留空）；
  3. 完成后跑 python bin/ppt-studio.py precheck 与 gate 通过 0-Token 质检并导出预览图给我看。
  ```
- **做海报 / KT 展板 / 包装 / H5 等视觉设计（免骨架直出样稿）**：
  ```text
  请用本地 ppt-studio 的视觉设计工作台帮我新建一个视觉单（品类：海报主视觉，规格：竖版 3:4 300DPI，主题：XXX）：
  1. 运行 python bin/ppt-studio.py new --type design --design-category "海报主视觉" --toolkits "ui-react-bits,ui-cult-ui" 建单至 design_projects/；
  2. 如需参考高级 UI/Shader 质感，用 python bin/ppt-studio.py toolkits --query "液态金属 纹理卡片" 检索组件；
  3. 直接在 02_样稿/ 产出视觉样稿并跑 gate 更新工作台预览。
  ```

### 3. Docker (Zero Local LibreOffice Setup)

```bash
docker compose up --build
```

---

## CLI Usage / 命令行接口

```bash
# Create a PPT project under projects/
python bin/ppt-studio.py new --type ppt --client "Acme Cloud" --topic "Q3 增长复盘与产品路线图" --style swiss_precision --json

# Create a Visual Design project under design_projects/ (skips skeleton -> S2 sample directly)
python bin/ppt-studio.py new --type design --design-category "海报主视觉" --toolkits "ui-react-bits,ui-cult-ui" --client "Nebula" --topic "春季新品发布会主视觉" --json

# 0-Token search across the 6 curated UI design sites
python bin/ppt-studio.py toolkits --query "液态金属 纹理卡片" --target ppt
python bin/ppt-studio.py toolkits --site @motion-primitives --target web

# List projects (filter by --type all|ppt|design)
python bin/ppt-studio.py list --all

# Inspect project metadata + skeleton
python bin/ppt-studio.py show <slug>

# Run standalone zero-token anti-AI precheck on any .pptx
python bin/ppt-studio.py precheck path/to/deck.pptx

# Export PDF + 144 DPI slide PNGs + contact sheet
python bin/ppt-studio.py export path/to/deck.pptx --dpi 144 --sheet-out overview.jpg

# Run project quality gate (auto review-watermarks pre-archive deliverables) & advance stage
python bin/ppt-studio.py gate <slug> --json

# Transition stage & refresh HANDOFF.md
python bin/ppt-studio.py handoff <slug> --stage full --feedback "风格确认，继续全本"

# Mark project delivered (S7_DELIVERED, auto-strips review watermarks & exports clean finals)
python bin/ppt-studio.py deliver <slug>
```

---

## MCP Server Integration / 接入任意 AI Agent

Add `@ppt-studio/mcp-server` (`design-studio-mcp` v2.0) to **Claude Desktop**, **Cursor**, **Claude Code**, **Codex**, or **Antigravity**:

```json
{
  "mcpServers": {
    "design-studio": {
      "command": "node",
      "args": ["/absolute/path/to/ppt-studio/mcp/dist/index.js"],
      "env": {
        "PPT_STUDIO_API_URL": "http://127.0.0.1:4830"
      }
    }
  }
}
```

### Exposed MCP Tools (9)
| Tool | Purpose |
| :--- | :--- |
| `ppt_list_projects` | List active and archived PPT & Visual Design projects |
| `ppt_create_project` | Create a new PPT (`projects/`) or Visual Design (`design_projects/`) workspace + `HANDOFF.md` |
| `ppt_get_project` | Read full metadata, skeleton, toolkits, files, and previews |
| `ppt_save_skeleton` | Write `02_skeleton.json` and auto-sync `02_outline.md` |
| `ppt_match_templates` | Natural-language matcher across curated decks, skins, kits, and SIL OFL font recipes |
| `design_route_toolkits` | 0-Token component router across React Bits, Cult UI, Animate UI, Aceternity UI, Motion Primitives & Libraries.dev |
| `ppt_run_quality_gate` | Deterministic 0-Token anti-AI, header-chrome, and geometry quality gate + review watermarking |
| `ppt_export_previews` | Export PDF, 144 DPI PNGs, and contact sheet |
| `ppt_deliver_project` | Finalize to `S7_DELIVERED` and re-export clean unwatermarked finals |

You can also drop [`skills/ppt-studio/SKILL.md`](skills/ppt-studio/SKILL.md) into any Agent's skills directory.

---

## Configuration / 环境变量与配置

Copy `ppt-studio.config.example.json` to `ppt-studio.config.json` (git-ignored) or set environment variables:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PPT_STUDIO_PORT` | `4830` | HTTP server port |
| `PPT_STUDIO_HOST` | `127.0.0.1` | Bind host (`0.0.0.0` in Docker) |
| `PPT_STUDIO_API_TOKEN` | *(empty)* | Optional Bearer Token to protect `/api/*` endpoints |
| `PPT_STUDIO_RUNNER` | `manual` | Default runner: `manual` \| `cli-agent` \| `direct-api` \| `orca` |
| `PPT_STUDIO_PROJECTS_DIR` | `./projects` | Storage root for PPT presentation projects |
| `PPT_STUDIO_DESIGN_PROJECTS_DIR` | `./design_projects` | Storage root for Visual Design projects |
| `PPT_STUDIO_TEMPLATES_DIR` | `./templates` | Directory for user drop-in `.pptx`/`.potx` templates |
| `PPT_STUDIO_STOCK_DIR` | *(empty)* | Optional directory for local backgrounds & SVG icons |
| `OPENAI_API_KEY` | *(empty)* | Required only when using `direct-api` runner |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible API endpoint |
| `OPENAI_MODEL` | `gpt-4o-mini` | Model name for `direct-api` runner |

---

## Custom Templates / 自定义企业母版

Drop any `.pptx` or `.potx` templates (and optional `.png`/`.jpg` preview thumbnails) into `templates/` — Design Studio automatically indexes them under **自定义母版** in both the Web UI and `/api/templates`. See [`templates/README.md`](templates/README.md).

---

## License

Released under the [MIT License](LICENSE).
