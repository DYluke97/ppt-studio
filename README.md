# PPT Studio OSS

**Agent-First Open-Source Commercial PPT Workbench · CLI + HTTP REST/SSE API + MCP Server + Web UI**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

PPT Studio 是一个面向 **AI Agent 与人类协同** 的开源原生 `.pptx` 商业演示制作工作台。它将「需求建单 → 结构化页面骨架（`02_skeleton.json`）→ 样稿确认 → 全本原生构建 → 0-Token 去 AI 味质量门禁 → 144 DPI 预览导出 → 交付归档」封装为清晰、可编排、跨平台（Windows / macOS / Linux / Docker）的统一工程底座。

---

## Architecture / 整体架构

```mermaid
flowchart TB
  subgraph Clients["AI Agents & Users"]
    A1["MCP Clients (Claude / Cursor / Codex / Antigravity)"]
    A2["Shell / CI / Scripts"]
    A3["Browser Web Studio (React)"]
    A4["External Orchestrators"]
  end

  subgraph Interfaces["Three Thin Agent-Ready Interfaces"]
    I1["MCP Stdio Server (mcp/dist/index.js)"]
    I2["Unified CLI (bin/ppt-studio.py --json)"]
    I3["HTTP REST + SSE + OpenAPI 3.1 (studio/server/)"]
  end

  subgraph Runners["Pluggable Runner Adapters"]
    R1["manual (HANDOFF.md)"]
    R2["cli-agent (claude/codex/opencode)"]
    R3["direct-api (OpenAI-compatible)"]
    R4["orca (optional plugin)"]
  end

  subgraph Core["Cross-Platform Python PPT Engine (engine/)"]
    E1["craft_kit.py (OOXML hygiene, fonts, 144 DPI export)"]
    E2["layout_blocks.py (8 skins + 15 native commercial blocks)"]
    E3["aesthetic_kit.py & font_kit.py (SIL OFL recipes)"]
    E4["precheck.py & audit_deai.py (0-Token quality gate)"]
    E5["project_flow.py (Stateful projects/ lifecycle)"]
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

### Core Highlights / 核心能力

1. **100% Native Editable `.pptx` Engine (`engine/`)**
   - Built on `python-pptx`, `Pillow`, `lxml`, and `PyMuPDF`.
   - Ships with **8 original commercial design skins**, **15 de-AI native layout blocks**, **12 non-AI graphic motifs**, and **SIL OFL open-source font recipes** — zero third-party copyrighted templates bundled.
   - Automatic OOXML hygiene: strips `python-pptx` / boilerplate metadata, enforces `lang="zh-CN" noProof="1"` (zero red spellcheck squiggles in PowerPoint / WPS / ONLYOFFICE), and keeps speaker notes blank by default.
2. **Zero-Token Anti-AI Quality Gate (`precheck` / `gate`)**
   - Deterministically checks canvas bounds, overlapping boxes, text overflow, buzzword clichés, repetitive rounded-card walls, embedded video bans, and OOXML metadata without spending LLM tokens.
3. **Three Thin Agent Interfaces**
   - **Unified CLI (`bin/ppt-studio.py`)**: `--json` output across `doctor`, `init`, `new`, `list`, `show`, `skeleton`, `gate`, `handoff`, `precheck`, `export`, `deliver`, `serve`.
   - **HTTP REST + SSE API (`studio/server/`)**: Full project CRUD, live SSE logs (`/api/events`), OpenAPI 3.1 spec (`/api/openapi.json`), and optional Bearer Token auth (`PPT_STUDIO_API_TOKEN`).
   - **MCP Stdio Server (`mcp/`)**: Spec-compliant JSON-RPC 2.0 MCP server exposing 8 tools with automatic REST API -> CLI fallback.
4. **Pluggable Runner Adapters (`runnerService.ts`)**
   - `manual` (default): Zero external dependencies; refreshes `HANDOFF.md` for any MCP/human/IDE agent.
   - `cli-agent`: Spawns local CLI agents (`claude`, `codex`, `opencode`, or custom command) with live SSE logs.
   - `direct-api`: Calls any OpenAI-compatible `/chat/completions` (`OPENAI_BASE_URL` + `OPENAI_API_KEY`) to generate `02_skeleton.json` directly.
   - `orca`: Optional plugin adapter when ORCA CLI is installed.

---

## Quickstart / 快速开始

### 1. Prerequisites
- **Python 3.10+** (`pip install -r requirements.txt`)
- **Node.js 20+** & `pnpm` (or `npm`)
- Optional for slide PNG/PDF preview export: **LibreOffice** (`soffice`) + **Poppler** (`pdftoppm`, or Python `PyMuPDF`)

### 2. One-Command Setup / 一键安装与启动（自动兼容 pnpm / npm）

```bash
git clone https://github.com/DYluke97/ppt-studio.git
cd ppt-studio

# 自动装 Python 依赖、初始化配置，并自动识别 pnpm / npm 构建 Web 工作台与 MCP Server
python bin/ppt-studio.py setup

# 一键启动 Web 工作台 + REST/SSE API（默认 http://127.0.0.1:4830）
python bin/ppt-studio.py serve
```

Open **`http://127.0.0.1:4830`** in your browser, or view the live OpenAPI schema at **`http://127.0.0.1:4830/api/openapi.json`**.

---

## AI 客户端一句话接入指南（豆包工作版 / Claude Code / Cursor / Codex）

### 1. 首次部署接入（复制发给 AI 客户端，豆包工作版请先切到「本地电脑」模式）

```text
请帮我在本地电脑接入开源项目 PPT Studio（https://github.com/DYluke97/ppt-studio.git）：
1. 克隆到本地目录 ppt-studio 并进入目录；
2. 运行 python bin/ppt-studio.py setup（会自动安装 Python 依赖、自动兼容 pnpm/npm 构建 Web 工作台和 MCP Server）；
3. 运行 python bin/ppt-studio.py doctor 向我汇报当前环境就绪情况；
4. 完整阅读 skills/ppt-studio/SKILL.md 并记住这套 PPT 制作与去 AI 味规范（如客户端支持 MCP，顺手挂载 mcp/dist/index.js；不支持则直接走 python bin/ppt-studio.py 命令行）；
5. 运行 python bin/ppt-studio.py serve 启动本地工作台（http://127.0.0.1:4830）并把访问地址发给我。
```

### 2. 日常一句话制作 PPT（纯对话派单 / 工作台接力两种方式）

- **纯对话派单**：
  ```text
  请用本地 ppt-studio 项目的规范帮我做一份 PPT（主题：XXX，约 12 页，原始资料路径：XXX，风格：瑞士蓝白科技 / 黑金提案 / 东方宣纸杂志）：
  1. 先用 python bin/ppt-studio.py new 建单，规划结构化 02_skeleton.json 并给我确认逐页标题；
  2. 确认后用 engine/layout_blocks.py 与 engine/craft_kit.py 生成原生可编辑 .pptx（需要配图时直接生成高清无字 16:9 图片存到 01_图片素材/）；
  3. 完成后跑 python bin/ppt-studio.py precheck 与 gate 通过 0-Token 质检并导出预览图给我看。
  ```
- **浏览器工作台 + Agent 接力**：在 `http://127.0.0.1:4830` 里拖素材、选皮肤、创建项目（Runner 选 `manual`），然后对 AI 说：
  ```text
  请进入本地 ppt-studio 目录，读取 projects/<项目目录名>/HANDOFF.md 并完成当前阶段制作与自检，完成后运行 python bin/ppt-studio.py gate <项目目录名> --json 更新工作台状态。
  ```

### 3. Docker (Zero Local LibreOffice Setup)

```bash
docker compose up --build
```

The Docker image bundles Python 3, Node 22, LibreOffice Impress, Poppler, and Noto CJK fonts so PDF/144 DPI PNG export works out of the box.

---

## CLI Usage / 命令行接口

```bash
# Create a new project workspace under projects/
python bin/ppt-studio.py new --client "Acme Cloud" --topic "Q3 增长复盘与产品路线图" --style swiss_precision --json

# List projects
python bin/ppt-studio.py list --all

# Inspect project metadata + skeleton
python bin/ppt-studio.py show <slug>

# Run standalone zero-token anti-AI precheck on any .pptx
python bin/ppt-studio.py precheck path/to/deck.pptx

# Export PDF + 144 DPI slide PNGs + contact sheet
python bin/ppt-studio.py export path/to/deck.pptx --dpi 144 --sheet-out overview.jpg

# Run project quality gate & advance stage
python bin/ppt-studio.py gate <slug> --json

# Transition stage & refresh HANDOFF.md
python bin/ppt-studio.py handoff <slug> --stage full --feedback "风格确认，继续全本"

# Mark project delivered (S7_DELIVERED)
python bin/ppt-studio.py deliver <slug>
```

---

## MCP Server Integration / 接入任意 AI Agent

Add `@ppt-studio/mcp-server` to **Claude Desktop**, **Cursor**, **Claude Code**, **Codex**, or **Antigravity**:

```json
{
  "mcpServers": {
    "ppt-studio": {
      "command": "node",
      "args": ["/absolute/path/to/ppt-studio/mcp/dist/index.js"],
      "env": {
        "PPT_STUDIO_API_URL": "http://127.0.0.1:4830"
      }
    }
  }
}
```

### Exposed MCP Tools (8)
| Tool | Purpose |
| :--- | :--- |
| `ppt_list_projects` | List active and archived PPT projects |
| `ppt_create_project` | Create a new structured workspace + `HANDOFF.md` |
| `ppt_get_project` | Read full metadata, skeleton, files, and previews |
| `ppt_save_skeleton` | Write `02_skeleton.json` and auto-sync `02_outline.md` |
| `ppt_match_templates` | Natural-language matcher across skins, kits, fonts, and custom `.pptx` |
| `ppt_run_quality_gate` | Deterministic 0-Token anti-AI & geometry quality gate |
| `ppt_export_previews` | Export PDF, 144 DPI PNGs, and contact sheet |
| `ppt_deliver_project` | Finalize and archive a project to `S7_DELIVERED` |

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
| `PPT_STUDIO_TEMPLATES_DIR` | `./templates` | Directory for user drop-in `.pptx`/`.potx` templates |
| `PPT_STUDIO_STOCK_DIR` | *(empty)* | Optional directory for local backgrounds & SVG icons |
| `OPENAI_API_KEY` | *(empty)* | Required only when using `direct-api` runner |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | OpenAI-compatible API endpoint |
| `OPENAI_MODEL` | `gpt-4o-mini` | Model name for `direct-api` runner |

---

## Custom Templates / 自定义企业母版

Drop any `.pptx` or `.potx` templates (and optional `.png`/`.jpg` preview thumbnails) into `templates/` — PPT Studio automatically indexes them under **自定义母版模板** in both the Web UI and `/api/templates`. See [`templates/README.md`](templates/README.md).

---

## License

Released under the [MIT License](LICENSE).
