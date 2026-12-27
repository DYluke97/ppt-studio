#!/usr/bin/env node
/**
 * PPT Studio OSS — Spec-Compliant MCP (Model Context Protocol) Stdio Server
 *
 * Implements JSON-RPC 2.0 over stdio (`initialize`, `notifications/initialized`,
 * `ping`, `tools/list`, `tools/call`) with zero heavy runtime dependencies.
 *
 * Dual-mode routing:
 *  - If PPT Studio HTTP server (`PPT_STUDIO_API_URL`, default http://127.0.0.1:4830)
 *    is reachable, calls its REST API (with optional `PPT_STUDIO_API_TOKEN`).
 *  - Automatically falls back to invoking `bin/ppt-studio.py` directly when the
 *    HTTP server is not running, so MCP clients work out-of-the-box with zero setup.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import readline from 'readline';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = process.env.PPT_STUDIO_ROOT
  ? path.resolve(process.env.PPT_STUDIO_ROOT)
  : path.resolve(__dirname, '..', '..');
const CLI_SCRIPT = path.join(REPO_ROOT, 'bin', 'ppt-studio.py');
const API_URL = (process.env.PPT_STUDIO_API_URL || 'http://127.0.0.1:4830').replace(/\/+$/, '');
const API_TOKEN = (process.env.PPT_STUDIO_API_TOKEN || '').trim();
const PYTHON_CMD =
  process.env.PPT_STUDIO_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

const TOOLS: McpToolDef[] = [
  {
    name: 'ppt_list_projects',
    description:
      'List all PPT Studio projects (active and optionally delivered archives) with stage, page count, and directory paths.',
    inputSchema: {
      type: 'object',
      properties: {
        includeArchived: {
          type: 'boolean',
          description: 'Include delivered (S7_DELIVERED) archived projects. Defaults to true.',
        },
      },
    },
  },
  {
    name: 'ppt_create_project',
    description:
      'Create a new PPT (projects/) or Visual Design (design_projects/, skips skeleton) workspace with order.json and HANDOFF.md.',
    inputSchema: {
      type: 'object',
      required: ['client', 'topic'],
      properties: {
        client: { type: 'string', description: 'Client, team, or organization name' },
        topic: { type: 'string', description: 'Presentation or visual design title/topic' },
        projectType: {
          type: 'string',
          enum: ['ppt', 'design'],
          description: 'Workspace type: ppt (projects/) or design (design_projects/, skips slide skeleton)',
        },
        designCategory: {
          type: 'string',
          description: 'Optional visual design category (e.g. 海报主视觉, 舞台KT展板, 包装瓶标, 车身广告)',
        },
        designSpec: {
          type: 'string',
          description: 'Optional dimensions, DPI, bleed, or print/export specifications',
        },
        selectedToolkits: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional aesthetic toolkit IDs to mount (e.g. ["ui-react-bits", "ui-cult-ui"])',
        },
        slug: { type: 'string', description: 'Optional custom folder slug' },
        brief: { type: 'string', description: 'Requirements brief, target audience, and constraints' },
        style: { type: 'string', description: 'Optional style preset ID (e.g. swiss_precision, editorial_xuan)' },
        runner: {
          type: 'string',
          enum: ['manual', 'cli-agent', 'direct-api', 'orca'],
          description: 'Execution runner adapter mode (default: manual)',
        },
      },
    },
  },
  {
    name: 'ppt_get_project',
    description:
      'Get full project details including order.json metadata, 02_skeleton.json, HANDOFF.md path, and files.',
    inputSchema: {
      type: 'object',
      required: ['slug'],
      properties: {
        slug: { type: 'string', description: 'Project slug identifier' },
      },
    },
  },
  {
    name: 'ppt_save_skeleton',
    description:
      'Save or update a project deck skeleton (02_skeleton.json) and auto-sync 02_outline.md.',
    inputSchema: {
      type: 'object',
      required: ['slug', 'skeleton'],
      properties: {
        slug: { type: 'string', description: 'Project slug identifier' },
        skeleton: {
          type: 'object',
          description:
            'DeckSkeleton JSON with title, storyline, selectedSamplePages, and slides array.',
        },
      },
    },
  },
  {
    name: 'ppt_match_templates',
    description:
      'Recommend design skins, aesthetic kits, custom templates, and SIL OFL font recipes for a natural-language query.',
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: {
        query: {
          type: 'string',
          description: 'Natural language description of industry, tone, and presentation style',
        },
      },
    },
  },
  {
    name: 'ppt_run_quality_gate',
    description:
      'Run zero-token deterministic anti-AI, geometry overflow, metadata, and spellcheck quality gate on a project or standalone .pptx file.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'Project slug to run stage gate on' },
        pptxPath: {
          type: 'string',
          description: 'Optional standalone .pptx path for direct precheck without a project slug',
        },
        allowVideo: {
          type: 'boolean',
          description: 'Allow embedded video files (default false for clean static decks)',
        },
      },
    },
  },
  {
    name: 'ppt_export_previews',
    description:
      'Export any .pptx file to PDF, 144 DPI slide PNG previews, and an optional contact-sheet overview image.',
    inputSchema: {
      type: 'object',
      required: ['pptxPath'],
      properties: {
        pptxPath: { type: 'string', description: 'Absolute path to target .pptx file' },
        dpi: { type: 'number', description: 'PNG preview DPI (default 144)' },
        sheetOut: { type: 'string', description: 'Optional output path for contact sheet JPG' },
      },
    },
  },
  {
    name: 'ppt_deliver_project',
    description:
      'Advance a project to S7_DELIVERED and complete final archival.',
    inputSchema: {
      type: 'object',
      required: ['slug'],
      properties: {
        slug: { type: 'string', description: 'Project slug identifier' },
      },
    },
  },
  {
    name: 'design_route_toolkits',
    description:
      '0-Token precision router across the 6 curated UI design sites (React Bits, Cult UI, Animate UI, Aceternity UI, Motion Primitives, Libraries.dev).',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Chinese or English visual/UI need (e.g. "液态金属 纹理卡片")' },
        site: {
          type: 'string',
          description: 'Optional site filter (@react-bits, @cult-ui, @animate-ui, @aceternity, @motion-primitives, libraries.dev)',
        },
        target: {
          type: 'string',
          enum: ['ppt', 'web', 'motion'],
          description: 'Delivery target (default: ppt)',
        },
        top: { type: 'number', description: 'Max recommendations (default: 6)' },
      },
    },
  },
];

async function tryApi<T>(
  method: string,
  endpoint: string,
  body?: unknown,
): Promise<{ ok: true; data: T } | { ok: false; reason: string }> {
  try {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (API_TOKEN) headers.Authorization = `Bearer ${API_TOKEN}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(`${API_URL}${endpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    clearTimeout(timer);
    const data = (await resp.json()) as T & { error?: string };
    if (!resp.ok) {
      return { ok: false, reason: `HTTP ${resp.status}: ${data.error || 'API error'}` };
    }
    return { ok: true, data };
  } catch (err) {
    return { ok: false, reason: (err as Error).message };
  }
}

async function runCli(args: string[]): Promise<unknown> {
  const { stdout } = await execFileAsync(PYTHON_CMD, [CLI_SCRIPT, ...args], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
      PPT_STUDIO_ROOT: REPO_ROOT,
    },
    windowsHide: true,
    timeout: 90000,
    maxBuffer: 10 * 1024 * 1024,
  });
  const text = String(stdout || '').trim();
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

async function executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'ppt_list_projects': {
      const apiRes = await tryApi('GET', '/api/orders');
      if (apiRes.ok) return apiRes.data;
      const includeArchived = args.includeArchived !== false;
      return runCli(includeArchived ? ['list', '--all'] : ['list']);
    }

    case 'ppt_create_project': {
      const client = String(args.client || '').trim();
      const topic = String(args.topic || '').trim();
      if (!client || !topic) throw new Error('client and topic are required');
      const projectType = args.projectType === 'design' ? 'design' : 'ppt';
      const selectedToolkits = Array.isArray(args.selectedToolkits)
        ? args.selectedToolkits.map(String)
        : [];

      const apiRes = await tryApi('POST', '/api/orders', {
        client,
        topic,
        projectType,
        designCategory: args.designCategory ? String(args.designCategory) : '',
        designSpec: args.designSpec ? String(args.designSpec) : '',
        selectedToolkits,
        slug: args.slug ? String(args.slug) : '',
        brief: args.brief ? String(args.brief) : '',
        style: args.style ? String(args.style) : '',
        runnerMode: args.runner ? String(args.runner) : 'manual',
        autoLaunch: false,
      });
      if (apiRes.ok) return apiRes.data;

      const cliArgs = ['new', '--client', client, '--topic', topic, '--type', projectType, '--json'];
      if (args.designCategory) cliArgs.push('--design-category', String(args.designCategory));
      if (args.designSpec) cliArgs.push('--design-spec', String(args.designSpec));
      if (selectedToolkits.length > 0) cliArgs.push('--toolkits', selectedToolkits.join(','));
      if (args.slug) cliArgs.push('--slug', String(args.slug));
      if (args.style) cliArgs.push('--style', String(args.style));
      if (args.runner) cliArgs.push('--runner', String(args.runner));
      let tmpBrief = '';
      if (args.brief) {
        tmpBrief = path.join(os.tmpdir(), `ppt_studio_brief_${Date.now()}.txt`);
        fs.writeFileSync(tmpBrief, String(args.brief), 'utf-8');
        cliArgs.push('--brief-file', tmpBrief);
      }
      try {
        return await runCli(cliArgs);
      } finally {
        if (tmpBrief && fs.existsSync(tmpBrief)) fs.unlinkSync(tmpBrief);
      }
    }

    case 'ppt_get_project': {
      const slug = String(args.slug || '').trim();
      if (!slug) throw new Error('slug is required');
      const apiRes = await tryApi('GET', `/api/orders/${encodeURIComponent(slug)}`);
      if (apiRes.ok) return apiRes.data;
      return runCli(['show', slug]);
    }

    case 'ppt_save_skeleton': {
      const slug = String(args.slug || '').trim();
      if (!slug || typeof args.skeleton !== 'object' || !args.skeleton) {
        throw new Error('slug and skeleton object are required');
      }
      const apiRes = await tryApi('PUT', `/api/orders/${encodeURIComponent(slug)}/skeleton`, {
        skeleton: args.skeleton,
      });
      if (apiRes.ok) return apiRes.data;

      const tmpFile = path.join(os.tmpdir(), `ppt_studio_skel_${Date.now()}.json`);
      fs.writeFileSync(tmpFile, JSON.stringify(args.skeleton, null, 2), 'utf-8');
      try {
        return await runCli(['skeleton', slug, '--set-file', tmpFile]);
      } finally {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      }
    }

    case 'ppt_match_templates': {
      const query = String(args.query || '').trim();
      const apiRes = await tryApi('POST', '/api/templates/match', { query });
      if (apiRes.ok) return apiRes.data;
      return {
        query,
        note: 'HTTP Studio API is offline; returning built-in skin guide.',
        skins: [
          'editorial_xuan (东方宣纸杂志风)',
          'swiss_precision (瑞士国际主义精密网格)',
          'obsidian_gold (黑曜鎏金高端提案)',
          'gov_red_gold (政务庄重红金)',
          'academic_navy (高校学术深蓝)',
          'consumer_warm (新消费暖杏生活)',
          'medical_clean (医疗生命清透绿蓝)',
          'consulting_mck (顶奢咨询战略蓝)',
        ],
      };
    }

    case 'ppt_run_quality_gate': {
      if (args.pptxPath) {
        const cliArgs = ['precheck', String(args.pptxPath)];
        if (args.allowVideo) cliArgs.push('--allow-video');
        return runCli(cliArgs);
      }
      const slug = String(args.slug || '').trim();
      if (!slug) throw new Error('Provide either slug or pptxPath');
      const apiRes = await tryApi('POST', `/api/orders/${encodeURIComponent(slug)}/gate`, {
        allowVideo: Boolean(args.allowVideo),
      });
      if (apiRes.ok) return apiRes.data;
      const cliArgs = ['gate', slug, '--json'];
      if (args.allowVideo) cliArgs.push('--allow-video');
      return runCli(cliArgs);
    }

    case 'ppt_export_previews': {
      const pptxPath = String(args.pptxPath || '').trim();
      if (!pptxPath) throw new Error('pptxPath is required');
      const cliArgs = ['export', pptxPath];
      if (args.dpi) cliArgs.push('--dpi', String(args.dpi));
      if (args.sheetOut) cliArgs.push('--sheet-out', String(args.sheetOut));
      return runCli(cliArgs);
    }

    case 'ppt_deliver_project': {
      const slug = String(args.slug || '').trim();
      if (!slug) throw new Error('slug is required');
      const apiRes = await tryApi('POST', `/api/orders/${encodeURIComponent(slug)}/deliver`, {});
      if (apiRes.ok) return apiRes.data;
      return runCli(['deliver', slug]);
    }

    case 'design_route_toolkits': {
      const query = String(args.query || '').trim();
      const site = String(args.site || '').trim();
      const target = String(args.target || 'ppt').trim();
      const top = Number(args.top || 6);
      const apiRes = await tryApi('POST', '/api/toolkits/route', {
        query,
        target,
        namespace: site,
      });
      if (apiRes.ok) return apiRes.data;
      const cliArgs = ['toolkits', '--target', target, '--top', String(top)];
      if (query) cliArgs.push('--query', query);
      if (site) cliArgs.push('--site', site);
      return runCli(cliArgs);
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function sendResponse(payload: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...payload })}\n`);
}

async function handleMessage(msg: JsonRpcRequest): Promise<void> {
  const { id, method, params } = msg;
  if (!method) return;

  if (method === 'notifications/initialized') {
    return;
  }

  try {
    if (method === 'initialize') {
      sendResponse({
        id: id ?? null,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: 'design-studio-mcp',
            version: '2.0.0',
          },
        },
      });
      return;
    }

    if (method === 'ping') {
      sendResponse({ id: id ?? null, result: {} });
      return;
    }

    if (method === 'tools/list') {
      sendResponse({
        id: id ?? null,
        result: {
          tools: TOOLS,
        },
      });
      return;
    }

    if (method === 'tools/call') {
      const toolName = String(params?.name || '');
      const toolArgs = (params?.arguments || {}) as Record<string, unknown>;
      const output = await executeTool(toolName, toolArgs);
      sendResponse({
        id: id ?? null,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(output, null, 2),
            },
          ],
          isError: false,
        },
      });
      return;
    }

    if (id !== undefined && id !== null) {
      sendResponse({
        id,
        error: {
          code: -32601,
          message: `Method not found: ${method}`,
        },
      });
    }
  } catch (err) {
    if (id !== undefined && id !== null) {
      if (method === 'tools/call') {
        sendResponse({
          id,
          result: {
            content: [{ type: 'text', text: (err as Error).message }],
            isError: true,
          },
        });
      } else {
        sendResponse({
          id,
          error: {
            code: -32000,
            message: (err as Error).message,
          },
        });
      }
    }
  }
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const parsed = JSON.parse(trimmed) as JsonRpcRequest;
    void handleMessage(parsed);
  } catch (err) {
    sendResponse({
      id: null,
      error: {
        code: -32700,
        message: `Parse error: ${(err as Error).message}`,
      },
    });
  }
});
