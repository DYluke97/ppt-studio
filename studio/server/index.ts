import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import type { DeckSkeleton, OrderRules, ProjectType, RunnerMode, TemplateSelection } from '@shared/types';
import { getStockCatalog, renderRecoloredSvg, searchIcons } from './assetCatalog';
import {
  API_TOKEN,
  buildChildEnv,
  CLIENT_DIST_DIR,
  decodeUploadFilename,
  DEFAULT_RUNNER_MODE,
  DESIGN_PROJECTS_ROOT,
  ENGINE_ROOT,
  isPathInsideAllowedRoots,
  PROJECTS_ROOT,
  REPO_ROOT,
  resolveDesktopEditor,
  resolveOrderDirSafely,
  resolvePython,
  SERVER_HOST,
  SERVER_PORT,
  TEMPLATES_ROOT,
} from './config';
import { eventBus } from './eventBus';
import { buildOpenApiSpec } from './openapi';
import {
  createOrderFlow,
  deliverOrderFlow,
  gateOrderFlow,
  getOrderDetail,
  handoffOrderFlow,
  launchExistingOrderAgent,
  listJobs,
  listOrdersAndArchives,
  notifyOrderFlow,
  saveOrderSkeleton,
  updateOrderMetadata,
} from './projectService';
import { listRunnerStatuses, readOptionalRunnerTranscript } from './runnerService';
import { buildTemplateCatalog, matchTemplatesByNL } from './templateCatalog';
import { buildToolkitCatalog, routeUiDesignComponents } from './toolkitCatalog';

const execFileAsync = promisify(execFile);

const app = express();
app.use(express.json({ limit: '12mb' }));

// Optional Bearer Token protection for all /api/* routes (exempt /api/health & /api/openapi.json)
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  if (!API_TOKEN) {
    next();
    return;
  }
  if (req.path === '/health' || req.path === '/openapi.json') {
    next();
    return;
  }
  const auth = req.headers.authorization || '';
  const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
  const supplied = auth.startsWith('Bearer ') ? auth.slice(7).trim() : queryToken.trim();
  if (supplied !== API_TOKEN) {
    res.status(401).json({ error: 'Unauthorized: invalid or missing Bearer token' });
    return;
  }
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 200 * 1024 * 1024, files: 40 },
});

function parseJsonField<T>(raw: unknown): T | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function parseBoolField(raw: unknown, fallback: boolean): boolean {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    if (raw.toLowerCase() === 'true' || raw === '1') return true;
    if (raw.toLowerCase() === 'false' || raw === '0') return false;
  }
  return fallback;
}

function parseRunnerMode(raw: unknown): RunnerMode | undefined {
  const v = String(raw || '').trim();
  if (v === 'manual' || v === 'cli-agent' || v === 'direct-api' || v === 'orca') return v;
  return undefined;
}

// ---------------------------------------------------------------------------
// Health, Config, Runners, OpenAPI & SSE
// ---------------------------------------------------------------------------

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'design-studio-oss',
    version: '2.0.0',
    port: SERVER_PORT,
    repoRoot: REPO_ROOT,
    defaultRunner: DEFAULT_RUNNER_MODE,
    authEnabled: Boolean(API_TOKEN),
    desktopEditorInstalled: Boolean(resolveDesktopEditor()),
    clientBuilt: fs.existsSync(path.join(CLIENT_DIST_DIR, 'index.html')),
  });
});

app.get('/api/config', (_req: Request, res: Response) => {
  res.json({
    repoRoot: REPO_ROOT,
    projectsDir: PROJECTS_ROOT,
    designProjectsDir: DESIGN_PROJECTS_ROOT,
    templatesDir: TEMPLATES_ROOT,
    defaultRunner: DEFAULT_RUNNER_MODE,
    authEnabled: Boolean(API_TOKEN),
  });
});

app.get('/api/runners', (_req: Request, res: Response) => {
  res.json({
    defaultRunner: DEFAULT_RUNNER_MODE,
    runners: listRunnerStatuses(),
  });
});

app.get('/api/openapi.json', (_req: Request, res: Response) => {
  res.json(buildOpenApiSpec());
});

app.get('/api/events', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: ready\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  const unsubscribe = eventBus.subscribe(res);
  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    unsubscribe();
  });
});

app.get('/api/jobs', (_req: Request, res: Response) => {
  res.json({ jobs: listJobs() });
});

// ---------------------------------------------------------------------------
// Projects / Orders Lifecycle API
// ---------------------------------------------------------------------------

app.get('/api/orders', async (_req: Request, res: Response) => {
  try {
    res.json(await listOrdersAndArchives());
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/orders', upload.array('files', 40), async (req: Request, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const client = String(body.client ?? '').trim();
    const topic = String(body.topic ?? '').trim();
    if (!client || !topic) {
      res.status(400).json({ error: '请填写客户/项目名称与 PPT 主题' });
      return;
    }

    const files = ((req.files as Express.Multer.File[]) || []).map((f) => ({
      filename: decodeUploadFilename(f.originalname),
      buffer: f.buffer,
    }));

    const projectType: ProjectType = body.projectType === 'design' ? 'design' : 'ppt';
    const result = await createOrderFlow({
      slug: String(body.slug ?? '').trim(),
      projectType,
      designCategory: typeof body.designCategory === 'string' ? body.designCategory : '',
      designSpec: typeof body.designSpec === 'string' ? body.designSpec : '',
      selectedToolkits: parseJsonField<string[]>(body.selectedToolkits) ?? [],
      client,
      topic,
      brief: String(body.brief ?? ''),
      runnerMode: parseRunnerMode(body.runnerMode || body.runner),
      model: typeof body.model === 'string' ? body.model : undefined,
      effort: typeof body.effort === 'string' ? body.effort : undefined,
      style: typeof body.style === 'string' ? body.style : '',
      templateSelection: parseJsonField<TemplateSelection | null>(body.templateSelection) ?? null,
      rules: parseJsonField<Partial<OrderRules>>(body.rules),
      autoLaunch: parseBoolField(body.autoLaunch, true),
      uploadedFiles: files,
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/orders/:slug', async (req: Request, res: Response) => {
  try {
    const order = await getOrderDetail(req.params.slug);
    res.json({ order });
  } catch (err) {
    res.status(404).json({ error: (err as Error).message });
  }
});

app.patch('/api/orders/:slug', async (req: Request, res: Response) => {
  try {
    const body = req.body as {
      brief?: string;
      styleLock?: string;
      templateSelection?: TemplateSelection | null;
      rules?: Partial<OrderRules>;
      preferredModel?: string;
      preferredEffort?: string;
      runnerMode?: RunnerMode;
      designCategory?: string;
      designSpec?: string;
      selectedToolkits?: string[];
    };
    const order = await updateOrderMetadata(req.params.slug, body);
    res.json({ order });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/orders/:slug/assets', upload.array('files', 40), async (req: Request, res: Response) => {
  try {
    const detail = await getOrderDetail(req.params.slug);
    if (detail.source === 'archive') {
      res.status(400).json({ error: '已归档项目为只读' });
      return;
    }
    const rawTarget = String(req.body?.target ?? 'raw');
    const targetSub = rawTarget === 'assets' || rawTarget === '01_图片素材' ? 'assets' : 'raw';
    const targetDir = resolveOrderDirSafely(detail.orderDir, targetSub);
    const uploaded: string[] = [];
    for (const f of (req.files as Express.Multer.File[]) || []) {
      const cleanName = decodeUploadFilename(f.originalname);
      fs.writeFileSync(path.join(targetDir, cleanName), f.buffer);
      uploaded.push(cleanName);
    }
    const order = await getOrderDetail(req.params.slug);
    eventBus.emit({ type: 'orders:changed', slug: req.params.slug, timestamp: new Date().toISOString() });
    res.json({ uploaded, order });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/orders/:slug/import-asset', async (req: Request, res: Response) => {
  try {
    const detail = await getOrderDetail(req.params.slug);
    if (detail.source === 'archive') {
      res.status(400).json({ error: '已归档项目为只读' });
      return;
    }
    const body = req.body as {
      sourcePath?: string;
      iconRelPath?: string;
      iconColor?: string;
      targetName?: string;
      targetSubdir?: 'raw' | 'assets' | '00_raw' | '00_客户原稿' | '01_图片素材';
    };
    const isRawTarget =
      body.targetSubdir === 'raw' ||
      body.targetSubdir === '00_raw' ||
      body.targetSubdir === '00_客户原稿';
    const dstDir = resolveOrderDirSafely(detail.orderDir, isRawTarget ? 'raw' : 'assets');

    let dstFile = '';
    if (body.iconRelPath) {
      const { svg, absPath } = renderRecoloredSvg(body.iconRelPath, body.iconColor || '1450A3');
      const stem = path.basename(absPath, '.svg');
      const cleanHex = (body.iconColor || '1450A3').replace(/[^a-fA-F0-9]/g, '').slice(0, 6);
      dstFile = path.join(dstDir, decodeUploadFilename(body.targetName || `icon_${stem}_${cleanHex}.svg`));
      fs.writeFileSync(dstFile, svg, 'utf-8');
    } else if (body.sourcePath) {
      const resolvedSrc = path.resolve(body.sourcePath);
      if (!isPathInsideAllowedRoots(resolvedSrc)) {
        res.status(403).json({ error: '来源路径不在允许目录范围内' });
        return;
      }
      if (!fs.existsSync(resolvedSrc) || !fs.statSync(resolvedSrc).isFile()) {
        res.status(404).json({ error: `来源文件不存在: ${resolvedSrc}` });
        return;
      }
      dstFile = path.join(dstDir, decodeUploadFilename(body.targetName || path.basename(resolvedSrc)));
      fs.copyFileSync(resolvedSrc, dstFile);
    } else {
      res.status(400).json({ error: '请提供 sourcePath 或 iconRelPath' });
      return;
    }

    const order = await getOrderDetail(req.params.slug);
    eventBus.emit({ type: 'orders:changed', slug: req.params.slug, timestamp: new Date().toISOString() });
    res.json({ importedPath: dstFile, order });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/orders/:slug/assets', async (req: Request, res: Response) => {
  try {
    const detail = await getOrderDetail(req.params.slug);
    if (detail.source === 'archive') {
      res.status(400).json({ error: '已归档项目为只读' });
      return;
    }
    const targetPath = typeof req.query.path === 'string' ? req.query.path : '';
    if (!targetPath) {
      res.status(400).json({ error: '缺少 path 参数' });
      return;
    }
    const resolved = path.resolve(targetPath);
    const allowedRoots = ['00_客户原稿', '01_图片素材', '00_raw', 'assets'].map((s) =>
      path.resolve(detail.orderDir, s).toLowerCase(),
    );
    const resLower = resolved.toLowerCase();
    if (!allowedRoots.some((root) => resLower.startsWith(`${root}${path.sep}`))) {
      res.status(403).json({ error: '仅允许删除该项目原稿或图片素材目录内的文件' });
      return;
    }
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      fs.unlinkSync(resolved);
    }
    const order = await getOrderDetail(req.params.slug);
    eventBus.emit({ type: 'orders:changed', slug: req.params.slug, timestamp: new Date().toISOString() });
    res.json({ order });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.put('/api/orders/:slug/skeleton', async (req: Request, res: Response) => {
  try {
    const body = req.body as { skeleton?: DeckSkeleton };
    if (!body?.skeleton || !Array.isArray(body.skeleton.slides)) {
      res.status(400).json({ error: '缺少有效的骨架 slides 数据' });
      return;
    }
    const order = await saveOrderSkeleton(req.params.slug, body.skeleton);
    res.json({ order });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/orders/:slug/handoff', upload.array('files', 20), async (req: Request, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const stage = String(body.stage ?? '');
    if (!['skeleton', 'sample', 'sample-redo', 'full', 'revise'].includes(stage)) {
      res.status(400).json({ error: `无效 handoff 阶段: ${stage}` });
      return;
    }
    let samplePages: number[] | undefined;
    if (typeof body.samplePages === 'string' && body.samplePages.trim()) {
      try {
        const parsed = JSON.parse(body.samplePages);
        if (Array.isArray(parsed)) {
          samplePages = parsed.map((x) => Number(x)).filter((x) => Number.isInteger(x) && x >= 1);
        }
      } catch {
        samplePages = body.samplePages
          .split(/[,，\s]+/)
          .map((x) => Number(x.trim()))
          .filter((x) => Number.isInteger(x) && x >= 1);
      }
    } else if (Array.isArray(body.samplePages)) {
      samplePages = body.samplePages.map((x) => Number(x)).filter((x) => Number.isInteger(x) && x >= 1);
    }

    const attachedFiles = ((req.files as Express.Multer.File[]) || []).map((f) => ({
      filename: decodeUploadFilename(f.originalname),
      buffer: f.buffer,
    }));

    const result = await handoffOrderFlow(req.params.slug, {
      stage: stage as 'skeleton' | 'sample' | 'sample-redo' | 'full' | 'revise',
      feedback: String(body.feedback ?? ''),
      samplePages,
      model: typeof body.model === 'string' ? body.model : undefined,
      effort: typeof body.effort === 'string' ? body.effort : undefined,
      runnerMode: parseRunnerMode(body.runnerMode || body.runner),
      noLaunch: parseBoolField(body.noLaunch, false),
      attachedFiles,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/orders/:slug/launch', async (req: Request, res: Response) => {
  try {
    const result = await launchExistingOrderAgent(req.params.slug, {
      model: typeof req.body?.model === 'string' ? req.body.model : undefined,
      effort: typeof req.body?.effort === 'string' ? req.body.effort : undefined,
      note: typeof req.body?.note === 'string' ? req.body.note : undefined,
      runnerMode: parseRunnerMode(req.body?.runnerMode || req.body?.runner),
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/orders/:slug/notify', async (req: Request, res: Response) => {
  try {
    const body = req.body as { subject?: string; message?: string };
    const msg = (body.message || '').trim();
    if (!msg) {
      res.status(400).json({ error: '请输入补充说明内容' });
      return;
    }
    res.json(await notifyOrderFlow(req.params.slug, body.subject || '补充说明', msg));
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/orders/:slug/gate', async (req: Request, res: Response) => {
  try {
    const allowVideo = parseBoolField(req.body?.allowVideo, false);
    res.json(await gateOrderFlow(req.params.slug, allowVideo));
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/orders/:slug/deliver', async (req: Request, res: Response) => {
  try {
    const keepWorktree = parseBoolField(req.body?.keepWorktree, false);
    res.json(await deliverOrderFlow(req.params.slug, keepWorktree));
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/orders/:slug/activate', (_req: Request, res: Response) => {
  res.json({ ok: true, message: 'Runner focus signal acknowledged.' });
});

app.get('/api/orders/:slug/agent-transcript', async (req: Request, res: Response) => {
  try {
    const detail = await getOrderDetail(req.params.slug);
    const sessionId = detail.orcaLive?.orcaSessionId || detail.lastSessionHandle || '';
    if (!sessionId) {
      res.json({ sessionId: '', state: 'none', entries: [] });
      return;
    }
    res.json(await readOptionalRunnerTranscript(sessionId));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Templates, Natural Language Matcher & Optional Stock Assets
// ---------------------------------------------------------------------------

app.get('/api/templates', (_req: Request, res: Response) => {
  try {
    res.json({ templates: buildTemplateCatalog() });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/templates/match', (req: Request, res: Response) => {
  try {
    res.json(matchTemplatesByNL(String(req.body?.query ?? '')));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ---------------------------------------------------------------------------
// High-Craft Aesthetic Toolkits Hub (6 Curated UI Sites + Local Engines)
// ---------------------------------------------------------------------------

app.get('/api/toolkits', (_req: Request, res: Response) => {
  try {
    res.json({ toolkits: buildToolkitCatalog() });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/toolkits/route', async (req: Request, res: Response) => {
  try {
    const query = String(req.body?.query ?? '');
    const rawTarget = String(req.body?.target ?? 'ppt');
    const target: 'ppt' | 'web' | 'design' =
      rawTarget === 'web' ? 'web' : rawTarget === 'design' ? 'design' : 'ppt';
    const namespace = typeof req.body?.namespace === 'string' ? req.body.namespace : '';
    const data = await routeUiDesignComponents(query, target, namespace);
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/assets/stock', (_req: Request, res: Response) => {
  try {
    res.json(getStockCatalog());
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/assets/icons', (req: Request, res: Response) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const pack = typeof req.query.pack === 'string' ? req.query.pack : 'all';
    const limit = Math.min(120, Math.max(12, Number(req.query.limit || 60)));
    res.json(searchIcons(q, pack, limit));
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.get('/api/assets/icon-svg', (req: Request, res: Response) => {
  try {
    const relPath = typeof req.query.relPath === 'string' ? req.query.relPath : '';
    const color = typeof req.query.color === 'string' ? req.query.color : '1450A3';
    if (!relPath) {
      res.status(400).json({ error: '缺少 relPath 参数' });
      return;
    }
    const { svg } = renderRecoloredSvg(relPath, color);
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(svg);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Secure Local Media Streaming & Cross-Platform File Opener
// ---------------------------------------------------------------------------

app.get('/api/media', (req: Request, res: Response) => {
  const rawPath = typeof req.query.path === 'string' ? req.query.path : '';
  if (!rawPath) {
    res.status(400).json({ error: 'Missing path query parameter' });
    return;
  }
  const resolved = path.resolve(rawPath);
  if (!isPathInsideAllowedRoots(resolved)) {
    res.status(403).json({ error: `Path outside allowed workspace roots: ${resolved}` });
    return;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    res.status(404).json({ error: `File not found: ${resolved}` });
    return;
  }
  if (req.query.download === '1') {
    res.download(resolved, path.basename(resolved));
    return;
  }
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(resolved);
});

app.post('/api/system/open', async (req: Request, res: Response) => {
  try {
    const body = req.body as { path?: string; mode?: 'onlyoffice' | 'explorer' | 'default' };
    if (!body.path) {
      res.status(400).json({ error: '缺少 path 参数' });
      return;
    }
    const resolved = path.resolve(body.path);
    if (!isPathInsideAllowedRoots(resolved)) {
      res.status(403).json({ error: `Path outside allowed roots: ${resolved}` });
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).json({ error: `目标不存在: ${resolved}` });
      return;
    }

    const mode = body.mode || 'default';
    const helper = path.join(ENGINE_ROOT, 'open_local.py');
    const { stdout, stderr } = await execFileAsync(
      resolvePython(),
      [helper, '--path', resolved, '--mode', mode],
      {
        env: buildChildEnv(),
        windowsHide: true,
        timeout: 15000,
      },
    );

    const parsed = JSON.parse(String(stdout || '{}').trim() || '{}') as {
      ok?: boolean;
      mode?: string;
      opened?: string;
      message?: string;
      error?: string;
    };
    if (!parsed.ok) {
      res.status(500).json({ error: parsed.error || stderr || '打开本地文件/目录失败' });
      return;
    }
    res.json({
      ok: true,
      mode: parsed.mode || mode,
      opened: parsed.opened || resolved,
      message: parsed.message || '已触发本地打开',
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// ---------------------------------------------------------------------------
// Production Static SPA Serving
// ---------------------------------------------------------------------------

if (fs.existsSync(CLIENT_DIST_DIR)) {
  app.use(express.static(CLIENT_DIST_DIR));
  app.get('*', (_req: Request, res: Response) => {
    const idx = path.join(CLIENT_DIST_DIR, 'index.html');
    if (fs.existsSync(idx)) {
      res.sendFile(idx);
    } else {
      res.status(404).send('PPT Studio frontend not built yet.');
    }
  });
}

app.listen(SERVER_PORT, SERVER_HOST, () => {
  console.log(`Design Studio OSS listening on http://${SERVER_HOST}:${SERVER_PORT}`);
  console.log(`OpenAPI spec: http://${SERVER_HOST}:${SERVER_PORT}/api/openapi.json`);
});
