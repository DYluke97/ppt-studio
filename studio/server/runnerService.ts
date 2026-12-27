import fs from 'fs';
import path from 'path';
import { execFile, spawn } from 'child_process';
import { promisify } from 'util';
import type {
  DeckSkeleton,
  OrcaLiveInfo,
  OrcaTranscriptResponse,
  ProjectType,
  RunnerMode,
  RunnerStatusInfo,
} from '@shared/types';
import {
  buildChildEnv,
  DEFAULT_RUNNER_MODE,
  FILE_CONFIG,
  REPO_ROOT,
  resolveCliAgentCommand,
  resolveOrcaCommand,
} from './config';
import { writeOrderSkeleton } from './skeletonHelper';
import { formatToolkitsForPrompt } from './toolkitCatalog';

const execFileAsync = promisify(execFile);

export interface RunnerExecutionContext {
  slug: string;
  projectType?: ProjectType;
  designCategory?: string;
  designSpec?: string;
  selectedToolkits?: string[];
  client: string;
  topic: string;
  brief: string;
  stage: string;
  orderDir: string;
  handoffPath: string;
  runnerMode?: RunnerMode;
  model?: string;
  effort?: string;
  feedback?: string;
  samplePages?: number[];
  onLog: (line: string) => void;
}

export interface RunnerExecutionResult {
  runner: RunnerMode;
  status: 'ready_for_manual' | 'dispatched' | 'completed';
  message: string;
  prompt: string;
  handle?: string | null;
  skeletonGenerated?: DeckSkeleton | null;
}

export function listRunnerStatuses(): RunnerStatusInfo[] {
  const cliCmd = resolveCliAgentCommand();
  const hasApiKey = Boolean(process.env.OPENAI_API_KEY?.trim());
  const apiBase =
    process.env.OPENAI_BASE_URL || FILE_CONFIG.runner?.openaiBaseUrl || 'https://api.openai.com/v1';
  const apiModel =
    process.env.OPENAI_MODEL || FILE_CONFIG.runner?.openaiModel || 'gpt-4o-mini';
  const orcaCmd = resolveOrcaCommand();

  return [
    {
      mode: 'manual',
      label: 'Manual / MCP',
      available: true,
      description: '刷新 HANDOFF.md 交接清单，供 MCP 客户端（Claude / Cursor / Codex / Antigravity）或人工接力执行。',
      detail: 'Always available (zero external dependencies)',
    },
    {
      mode: 'cli-agent',
      label: 'CLI Agent',
      available: Boolean(cliCmd),
      description: '在项目目录直接派生本机命令行 Agent 进程并实时回传 SSE 日志。',
      detail: cliCmd
        ? `Detected: ${cliCmd}`
        : 'Set PPT_STUDIO_CLI_AGENT or install claude / codex / opencode / agy in PATH',
    },
    {
      mode: 'direct-api',
      label: 'Direct LLM API',
      available: hasApiKey,
      description: '通过 OpenAI 兼容 /chat/completions 接口直接生成结构化页面骨架（02_skeleton.json）与制作方案。',
      detail: hasApiKey
        ? `Endpoint: ${apiBase} · Model: ${apiModel}`
        : 'Set OPENAI_API_KEY (and optional OPENAI_BASE_URL / OPENAI_MODEL) to enable',
    },
    {
      mode: 'orca',
      label: 'ORCA Adapter (Optional)',
      available: Boolean(orcaCmd),
      description: '可选插件：在 ORCA 桌面工作台内拉起独立 Worktree 窗口与后台 Agent 会话。',
      detail: orcaCmd ? `Detected: ${orcaCmd}` : 'Optional: install ORCA CLI or set ORCA_CLI_COMMAND',
    },
  ];
}

export function buildStageAgentPrompt(ctx: RunnerExecutionContext): string {
  const isDesign = ctx.projectType === 'design';
  const pagesHint =
    !isDesign && ctx.samplePages && ctx.samplePages.length > 0
      ? `（指定样稿页：${ctx.samplePages.map((p) => `第${p}页`).join('、')}）`
      : '';
  const designMeta = isDesign
    ? `\n视觉品类：${ctx.designCategory || '视觉设计'}${ctx.designSpec ? ` · 规格：${ctx.designSpec}` : ''}（免页面骨架，直出高保真视觉样稿）。`
    : '';
  const toolkitBlock = formatToolkitsForPrompt(ctx.selectedToolkits);
  const toolkitSection = toolkitBlock ? `\n\n已挂载高审美工具包：\n${toolkitBlock}` : '';
  const feedbackBlock = ctx.feedback?.trim()
    ? `\n\n本轮补充要求 / 反馈意见：\n${ctx.feedback.trim()}`
    : '';

  return [
    `请接管 Design Studio ${isDesign ? '视觉设计' : 'PPT 演示'}项目「${ctx.slug}」（客户/项目：${ctx.client}，主题：${ctx.topic}）。`,
    `当前阶段：${ctx.stage}${pagesHint}。${designMeta}`,
    `请先完整读取项目交接单：${ctx.handoffPath}`,
    isDesign
      ? `并按品类规格与高审美铁律直接制作视觉成品，完成后运行：`
      : `并严格遵守交接单中的 02_skeleton.json、风格规范与去 AI 味质量门禁，完成后运行：`,
    `  python bin/ppt-studio.py gate ${ctx.slug} --json`,
    toolkitSection,
    feedbackBlock,
  ]
    .filter(Boolean)
    .join('\n');
}

async function runDirectApiAdapter(ctx: RunnerExecutionContext): Promise<RunnerExecutionResult> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const baseUrl = (
    process.env.OPENAI_BASE_URL ||
    FILE_CONFIG.runner?.openaiBaseUrl ||
    'https://api.openai.com/v1'
  ).replace(/\/+$/, '');
  const model =
    ctx.model?.trim() ||
    process.env.OPENAI_MODEL ||
    FILE_CONFIG.runner?.openaiModel ||
    'gpt-4o-mini';

  const prompt = buildStageAgentPrompt(ctx);

  if (!apiKey) {
    ctx.onLog('[direct-api] OPENAI_API_KEY 未配置，已自动降级为 Manual / MCP 交接模式。');
    return {
      runner: 'direct-api',
      status: 'ready_for_manual',
      message: '未检测到 OPENAI_API_KEY，已生成 HANDOFF.md，可配置环境变量后重试或通过 MCP/CLI 执行。',
      prompt,
    };
  }

  const isSkeletonStage = ctx.stage === 'S1_INTAKE_OUTLINE' || ctx.stage === 'skeleton';
  ctx.onLog(`[direct-api] Calling ${baseUrl}/chat/completions (model=${model}, stage=${ctx.stage})...`);

  const handoffText = fs.existsSync(ctx.handoffPath)
    ? fs.readFileSync(ctx.handoffPath, 'utf-8').slice(0, 6000)
    : '';

  const systemPrompt = isSkeletonStage
    ? [
        'You are a senior commercial PPT architect. Return ONLY valid JSON (no markdown fences) matching:',
        '{"version":1,"title":"string","storyline":"string","selectedSamplePages":[1,3,5],"slides":[{"page":1,"section":"封面","pageType":"封面页","title":"结论式主标题","summary":"一句话核心内容","points":["要点1","要点2"],"visualIdea":"构图与图表建议","tone":"dark"}]}',
        'Rules: 8-12 slides, plain business language (no AI buzzwords like 赋能/闭环/生态/抓手), alternating visual layouts, no speaker notes.',
      ].join('\n')
    : 'You are a senior PPT Studio build engineer. Output a concise, executable action plan and python-pptx layout code outline for the requested stage based on HANDOFF.md.';

  const userPrompt = isSkeletonStage
    ? `项目：${ctx.client} - ${ctx.topic}\n需求简报：\n${ctx.brief || '（按主题规划商业演示）'}\n补充要求：${ctx.feedback || '无'}\n请直接输出 02_skeleton.json JSON 对象。`
    : `${prompt}\n\n--- HANDOFF.md ---\n${handoffText}`;

  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Direct LLM API HTTP ${resp.status}: ${errText.slice(0, 300)}`);
  }

  const payload = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content?.trim() || '';
  if (!content) {
    throw new Error('Direct LLM API returned empty content.');
  }

  if (isSkeletonStage) {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('Direct LLM API did not return a valid JSON skeleton object.');
    }
    const parsed = JSON.parse(jsonMatch[0]) as Partial<DeckSkeleton>;
    const saved = writeOrderSkeleton(ctx.orderDir, parsed, {
      slug: ctx.slug,
      client: ctx.client,
      topic: ctx.topic,
    });
    const orderJsonPath = path.join(ctx.orderDir, 'order.json');
    if (fs.existsSync(orderJsonPath)) {
      const orderData = JSON.parse(fs.readFileSync(orderJsonPath, 'utf-8')) as Record<string, unknown>;
      orderData.stage = 'S1B_WAIT_SKELETON_APPROVAL';
      orderData.skeleton_page_count = saved.slides.length;
      orderData.selected_sample_pages = saved.selectedSamplePages;
      fs.writeFileSync(orderJsonPath, JSON.stringify(orderData, null, 2), 'utf-8');
    }
    ctx.onLog(`[direct-api] 已直接生成 ${saved.slides.length} 页骨架并写入 02_skeleton.json + 02_outline.md`);
    return {
      runner: 'direct-api',
      status: 'completed',
      message: `已通过 Direct LLM API (${model}) 生成 ${saved.slides.length} 页骨架。`,
      prompt,
      handle: `direct-api:${model}`,
      skeletonGenerated: saved,
    };
  }

  const planPath = path.join(ctx.orderDir, `ai_plan_${ctx.stage}.md`);
  fs.writeFileSync(planPath, content, 'utf-8');
  ctx.onLog(`[direct-api] 已写入阶段执行方案：${planPath}`);
  return {
    runner: 'direct-api',
    status: 'completed',
    message: `已通过 Direct LLM API (${model}) 生成阶段执行方案 (${path.basename(planPath)})。`,
    prompt,
    handle: `direct-api:${model}`,
  };
}

async function runCliAgentAdapter(ctx: RunnerExecutionContext): Promise<RunnerExecutionResult> {
  const cliCmd = resolveCliAgentCommand();
  const prompt = buildStageAgentPrompt(ctx);
  if (!cliCmd) {
    ctx.onLog('[cli-agent] 未检测到本地 CLI Agent，已回退为 Manual / MCP 交接模式。');
    return {
      runner: 'cli-agent',
      status: 'ready_for_manual',
      message: '未检测到本地 CLI Agent（claude / codex / opencode / PPT_STUDIO_CLI_AGENT），已刷新 HANDOFF.md。',
      prompt,
    };
  }

  const extraArgs = Array.isArray(FILE_CONFIG.runner?.cliArgs)
    ? FILE_CONFIG.runner!.cliArgs!
    : [];
  const baseName = path.basename(cliCmd).toLowerCase();
  const args = [...extraArgs];
  if (args.length === 0) {
    if (baseName.includes('claude')) {
      args.push('-p', prompt);
    } else if (baseName.includes('codex')) {
      args.push('exec', prompt);
    } else {
      args.push(prompt);
    }
  } else {
    args.push(prompt);
  }

  ctx.onLog(`[cli-agent] Spawning ${cliCmd} in ${ctx.orderDir}...`);
  await new Promise<void>((resolve, reject) => {
    const child = spawn(cliCmd, args, {
      cwd: ctx.orderDir,
      env: buildChildEnv(),
      windowsHide: true,
    });
    child.stdout.setEncoding('utf-8');
    child.stderr.setEncoding('utf-8');
    child.stdout.on('data', (chunk: string) => {
      for (const line of chunk.split(/\r?\n/)) {
        if (line.trim()) ctx.onLog(line);
      }
    });
    child.stderr.on('data', (chunk: string) => {
      for (const line of chunk.split(/\r?\n/)) {
        if (line.trim()) ctx.onLog(`[stderr] ${line}`);
      }
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`CLI Agent exited with code ${code}`));
    });
  });

  return {
    runner: 'cli-agent',
    status: 'completed',
    message: `本地 CLI Agent (${path.basename(cliCmd)}) 已执行完成。`,
    prompt,
    handle: `cli:${path.basename(cliCmd)}`,
  };
}

async function runOrcaAdapter(ctx: RunnerExecutionContext): Promise<RunnerExecutionResult> {
  const orcaCmd = resolveOrcaCommand();
  const prompt = buildStageAgentPrompt(ctx);
  if (!orcaCmd) {
    ctx.onLog('[orca] 未检测到 orca CLI，已回退为 Manual / MCP 交接模式。');
    return {
      runner: 'orca',
      status: 'ready_for_manual',
      message: '未检测到本机 ORCA CLI，已刷新 HANDOFF.md 供其他 Agent 读取。',
      prompt,
    };
  }

  const args = [
    'agent',
    'launch',
    '--cwd',
    ctx.orderDir,
    '--prompt',
    prompt,
    '--json',
  ];
  if (ctx.model?.trim()) {
    args.push('--model', ctx.model.trim());
  }
  const safeEffort = ctx.effort?.trim() === 'xhigh' ? 'high' : (ctx.effort?.trim() || '');
  if (safeEffort) {
    args.push('--effort', safeEffort);
  }
  ctx.onLog(`[orca] Launching agent via ${orcaCmd}...`);
  const { stdout } = await execFileAsync(orcaCmd, args, {
    cwd: REPO_ROOT,
    env: buildChildEnv(),
    windowsHide: true,
    timeout: 25000,
  });
  let handle: string | null = null;
  try {
    const parsed = JSON.parse(stdout) as { handle?: string; id?: string; sessionId?: string };
    handle = parsed.handle || parsed.sessionId || parsed.id || null;
  } catch {
    handle = null;
  }
  ctx.onLog(`[orca] Agent dispatched${handle ? ` (handle=${handle})` : ''}.`);
  return {
    runner: 'orca',
    status: 'dispatched',
    message: '已通过 ORCA 适配器派发后台 Agent 会话。',
    prompt,
    handle,
  };
}

export async function dispatchRunner(
  ctx: RunnerExecutionContext,
): Promise<RunnerExecutionResult> {
  const mode: RunnerMode = ctx.runnerMode || DEFAULT_RUNNER_MODE;
  const prompt = buildStageAgentPrompt(ctx);

  if (mode === 'manual') {
    ctx.onLog('[manual] 已刷新 HANDOFF.md。你可以通过 MCP 客户端、Claude/Codex 或本地 CLI 接力继续。');
    return {
      runner: 'manual',
      status: 'ready_for_manual',
      message: '已刷新 HANDOFF.md 交接清单（Manual / MCP 模式）。',
      prompt,
    };
  }
  if (mode === 'direct-api') {
    return runDirectApiAdapter(ctx);
  }
  if (mode === 'cli-agent') {
    return runCliAgentAdapter(ctx);
  }
  if (mode === 'orca') {
    return runOrcaAdapter(ctx);
  }
  return {
    runner: 'manual',
    status: 'ready_for_manual',
    message: '已刷新 HANDOFF.md 交接清单。',
    prompt,
  };
}

export async function getOptionalOrcaLiveMap(): Promise<Map<string, OrcaLiveInfo>> {
  const map = new Map<string, OrcaLiveInfo>();
  const orcaCmd = resolveOrcaCommand();
  if (!orcaCmd) return map;
  try {
    const { stdout } = await execFileAsync(orcaCmd, ['worktree', 'ps', '--json'], {
      cwd: REPO_ROOT,
      env: buildChildEnv(),
      windowsHide: true,
      timeout: 5000,
    });
    const parsed = JSON.parse(stdout) as Array<Record<string, unknown>> | { worktrees?: Array<Record<string, unknown>> };
    const list = Array.isArray(parsed) ? parsed : parsed.worktrees || [];
    for (const item of list) {
      const id = String(item.id || item.worktreeId || '');
      const wtPath = String(item.path || '');
      if (!wtPath) continue;
      const info: OrcaLiveInfo = {
        worktreeId: id,
        path: wtPath,
        displayName: String(item.displayName || item.name || ''),
        workspaceStatus: String(item.status || ''),
      };
      map.set(path.resolve(wtPath).toLowerCase(), info);
      if (id) map.set(id, info);
    }
  } catch {
    // ORCA is strictly optional; fail silently when unavailable
  }
  return map;
}

export async function readOptionalRunnerTranscript(
  sessionId: string,
): Promise<OrcaTranscriptResponse> {
  const orcaCmd = resolveOrcaCommand();
  if (!orcaCmd || !sessionId || sessionId.startsWith('direct-api:') || sessionId.startsWith('cli:')) {
    return { sessionId, state: 'idle', entries: [] };
  }
  try {
    const { stdout } = await execFileAsync(orcaCmd, ['agent', 'read', sessionId, '--json'], {
      cwd: REPO_ROOT,
      env: buildChildEnv(),
      windowsHide: true,
      timeout: 6000,
    });
    const parsed = JSON.parse(stdout) as OrcaTranscriptResponse;
    return {
      sessionId,
      state: parsed.state || 'idle',
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch {
    return { sessionId, state: 'unavailable', entries: [] };
  }
}
