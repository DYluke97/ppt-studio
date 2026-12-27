FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1 \
    PYTHONUTF8=1 \
    PPT_STUDIO_HOST=0.0.0.0 \
    PPT_STUDIO_PORT=4830

# Install Python 3, LibreOffice (headless PPTX->PDF), poppler-utils (PDF->PNG), and Noto CJK fonts
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    python3-pip \
    python3-venv \
    libreoffice-impress \
    libreoffice-common \
    poppler-utils \
    fonts-noto-cjk \
    fonts-dejavu-core \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@9.15.4 --activate

WORKDIR /app

# Python dependencies
COPY requirements.txt ./
RUN pip3 install --no-cache-dir --break-system-packages -r requirements.txt

# Copy source code
COPY bin ./bin
COPY engine ./engine
COPY assets ./assets
COPY templates ./templates
COPY workflows ./workflows
COPY skills ./skills
COPY scripts ./scripts
COPY studio ./studio
COPY mcp ./mcp
COPY ppt-studio.config.example.json LICENSE README.md ./

# Install & build Studio workbench + MCP server
RUN pnpm --dir studio install --frozen-lockfile || pnpm --dir studio install
RUN pnpm --dir studio run build
RUN pnpm --dir mcp install --frozen-lockfile || pnpm --dir mcp install
RUN pnpm --dir mcp run build

RUN mkdir -p /app/projects /app/design_projects /app/templates

EXPOSE 4830

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:4830/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["pnpm", "--dir", "studio", "run", "start"]
