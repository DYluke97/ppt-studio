import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type {
  ClientNoteEntry,
  DeckSkeleton,
  FileEntry,
  OrderDetail,
  OrderRules,
  OrderStage,
  OrderSummary,
  ProjectType,
  RevisionRoundInfo,
  RunnerMode,
  SessionEntry,
  StudioJob,
  TemplateSelection,
} from '@shared/types';
import {
  buildChildEnv,
  CLI_SCRIPT,
  DEFAULT_RUNNER_MODE,
  DESIGN_PROJECTS_ROOT,
  ensureSafeTempDir,
  pickOrderSubdir,
  PROJECTS_ROOT,
  REPO_ROOT,
  resolveOrderDirSafely,
  resolvePython,
} from './config';
import { eventBus } from './eventBus';
import { dispatchRunner, getOptionalOrcaLiveMap } from './runnerService';
import { readOrderSkeleton, writeOrderSkeleton } from './skeletonHelper';

const execFileAsync = promisify(execFile);

const STAGE_LABELS: Record<string, string> = {
  S1_INTAKE_OUTLINE: '规划页面骨架',
  S1B_WAIT_SKELETON_APPROVAL: '待确认页面骨架',
  S2_P1P2_SAMPLE: '制作样稿中',
  S3_WAIT_P1P2_APPROVAL: '待确认样稿',
  S4_FULL_DECK: '制作全本成稿中',
  S5_WAIT_CLIENT_FEEDBACK: '待审核与反馈',
  S6_CLIENT_REVISION: '按意见修改中',
  S7_DELIVERED: '已交付归档',
};

const DEFAULT_RULES: OrderRules = {
  no_speaker_notes: true,
  no_header_chrome: true,
  pure_chinese: true,
  flat_copy: true,
  no_duplication: true,
  no_red_squiggles: true,
  allow_video: false,
};

interface RawOrderJson {
  slug: string;
  project_type?: ProjectType;
  design_category?: string;
  design_spec?: string;
  selected_toolkits?: string[];
  client: string;
  topic: string;
  brief?: string;
  stage?: OrderStage;
  revision_round?: number;
  style_lock?: string;
  template_selection?: TemplateSelection | null;
  rules?: Partial<OrderRules>;
  preferred_model?: string;
  preferred_effort?: string;
  skeleton_page_count?: number;
  selected_sample_pages?: number[];
  runner?: RunnerMode;
  order_dir?: string;
  worktree_id?: string | null;
  worktree_path?: string;
  display_name?: string;
  agent?: string;
  created_at?: string;
  updated_at?: string;
  client_notes?: ClientNoteEntry[];
  sessions?: SessionEntry[];
}

const jobs = new Map<string, StudioJob>();

function nowMinuteStr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function createJob(slug: string, action: StudioJob['action']): StudioJob {
  const job: StudioJob = {
    jobId: crypto.randomUUID(),
    slug,
    action,
    status: 'running',
    startedAt: new Date().toISOString(),
    logs: [],
  };
  jobs.set(job.jobId, job);
  eventBus.emit({ type: 'job:started', job, timestamp: new Date().toISOString() });
  return job;
}

function pushJobLog(job: StudioJob, line: string): void {
  job.logs.push(line);
  if (job.logs.length > 400) job.logs.shift();
  eventBus.emit({
    type: 'job:log',
    jobId: job.jobId,
    slug: job.slug,
    line,
    timestamp: new Date().toISOString(),
  });
}

function finishJob(job: StudioJob, result?: Record<string, unknown>): void {
  job.status = 'done';
  job.finishedAt = new Date().toISOString();
  job.result = result;
  eventBus.emit({ type: 'job:done', job, timestamp: new Date().toISOString() });
}

function failJob(job: StudioJob, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  job.status = 'error';
  job.error = message;
  job.finishedAt = new Date().toISOString();
  eventBus.emit({ type: 'job:error', job, error: message, timestamp: new Date().toISOString() });
}

export function listJobs(): StudioJob[] {
  return Array.from(jobs.values())
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    .slice(0, 40);
}

async function runCliJson<T = Record<string, unknown>>(
  args: string[],
  onLog?: (line: string) => void,
): Promise<{ parsed: T; raw: string }> {
  const py = resolvePython();
  const { stdout, stderr } = await execFileAsync(py, [CLI_SCRIPT, ...args], {
    cwd: REPO_ROOT,
    env: buildChildEnv(),
    windowsHide: true,
    timeout: 240000,
    maxBuffer: 10 * 1024 * 1024,
  });
  if (stderr?.trim() && onLog) {
    for (const line of stderr.split(/\r?\n/)) {
      if (line.trim()) onLog(`[stderr] ${line}`);
    }
  }
  const raw = String(stdout || '').trim();
  let parsed = {} as T;
  if (raw) {
    try {
      parsed = JSON.parse(raw) as T;
    } catch {
      const m = raw.match(/\{[\s\S]*\}$/);
      if (m) parsed = JSON.parse(m[0]) as T;
    }
  }
  return { parsed, raw };
}

function classifyFileEntry(absPath: string, rootDir: string): FileEntry {
  const stat = fs.statSync(absPath);
  const ext = path.extname(absPath).toLowerCase();
  return {
    name: path.basename(absPath),
    relPath: path.relative(rootDir, absPath).replace(/\\/g, '/'),
    absPath,
    size: stat.size,
    ext,
    isImage: ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg'].includes(ext),
    isPptx: ext === '.pptx' || ext === '.potx',
    isPdf: ext === '.pdf',
    mtime: stat.mtime.toISOString(),
  };
}

function listDirFiles(
  dir: string,
  rootForRel?: string,
  includeSubdirs = true,
  excludedDirs: Set<string> = new Set(['_tmp_export']),
): FileEntry[] {
  if (!fs.existsSync(dir)) return [];
  const base = rootForRel || dir;
  const out: FileEntry[] = [];
  const walk = (cur: string, depth: number) => {
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      if (entry.name.startsWith('~$') || entry.name.startsWith('.')) continue;
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        if (includeSubdirs && depth < 2 && !excludedDirs.has(entry.name.toLowerCase())) {
          walk(full, depth + 1);
        }
      } else if (entry.isFile()) {
        out.push(classifyFileEntry(full, base));
      }
    }
  };
  walk(dir, 0);
  out.sort((a, b) => a.relPath.localeCompare(b.relPath, 'zh-CN'));
  return out;
}

const PREVIEW_EXCLUDE_DIRS = new Set([
  '_tmp_export',
  '00_raw',
  '00_客户原稿',
  'assets',
  '01_图片素材',
  'node_modules',
]);

function collectPreviewImages(dir: string): { previews: FileEntry[]; overview: FileEntry | null } {
  if (!fs.existsSync(dir)) return { previews: [], overview: null };
  const allFiles = listDirFiles(dir, dir, true, PREVIEW_EXCLUDE_DIRS);
  const imgs = allFiles.filter((f) => f.isImage && f.ext !== '.svg');
  const overview =
    imgs.find((f) => /(总览|全览|合图|overview|sheet)/i.test(f.name) && !f.relPath.includes('/')) ??
    imgs.find((f) => /(总览|全览|合图|overview|sheet)/i.test(f.name)) ??
    null;
  const pageImgs = imgs.filter(
    (f) =>
      f !== overview &&
      (/page-\d+/i.test(f.name) || /(预览|previews|preview_)/i.test(f.relPath) || !f.relPath.includes('/')),
  );
  pageImgs.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
  return { previews: pageImgs, overview };
}

function readTextIfExists(filePath: string): string {
  if (!fs.existsSync(filePath)) return '';
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return '';
  }
}

interface DiscoveredRecord {
  orderDir: string;
  data: RawOrderJson;
  source: 'order' | 'archive';
}

function discoverAllRecords(): { active: DiscoveredRecord[]; archived: DiscoveredRecord[] } {
  fs.mkdirSync(PROJECTS_ROOT, { recursive: true });
  fs.mkdirSync(DESIGN_PROJECTS_ROOT, { recursive: true });
  const active: DiscoveredRecord[] = [];
  const archived: DiscoveredRecord[] = [];

  const roots: Array<{ dir: string; defaultType: ProjectType }> = [
    { dir: PROJECTS_ROOT, defaultType: 'ppt' },
    { dir: DESIGN_PROJECTS_ROOT, defaultType: 'design' },
  ];

  for (const rootInfo of roots) {
    if (!fs.existsSync(rootInfo.dir)) continue;
    for (const entry of fs.readdirSync(rootInfo.dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const projDir = path.join(rootInfo.dir, entry.name);
      const orderJsonPath = path.join(projDir, 'order.json');
      if (fs.existsSync(orderJsonPath)) {
        try {
          const data = JSON.parse(fs.readFileSync(orderJsonPath, 'utf-8')) as RawOrderJson;
          const slug = data.slug || entry.name;
          const stage = data.stage || (rootInfo.defaultType === 'design' ? 'S2_P1P2_SAMPLE' : 'S1_INTAKE_OUTLINE');
          const project_type: ProjectType = data.project_type === 'design' || rootInfo.defaultType === 'design' ? 'design' : 'ppt';
          if (stage !== 'S7_DELIVERED') {
            active.push({ orderDir: projDir, data: { ...data, slug, stage, project_type }, source: 'order' });
          } else {
            archived.push({
              orderDir: projDir,
              data: { ...data, slug, stage: 'S7_DELIVERED', project_type },
              source: 'archive',
            });
          }
        } catch {
          // skip invalid order.json
        }
      } else {
        const st = fs.statSync(projDir);
        archived.push({
          orderDir: projDir,
          data: {
            slug: entry.name,
            project_type: rootInfo.defaultType,
            client: entry.name,
            topic: entry.name,
            stage: 'S7_DELIVERED',
            created_at: st.birthtime.toISOString().slice(0, 16).replace('T', ' '),
            updated_at: st.mtime.toISOString().slice(0, 16).replace('T', ' '),
          },
          source: 'archive',
        });
      }
    }
  }
  return { active, archived };
}

function findRecordBySlug(slug: string): DiscoveredRecord | null {
  const { active, archived } = discoverAllRecords();
  return (
    active.find((r) => r.data.slug === slug || path.basename(r.orderDir) === slug) ||
    archived.find((r) => r.data.slug === slug || path.basename(r.orderDir) === slug) ||
    null
  );
}

function toSummary(
  rec: DiscoveredRecord,
  orcaMap: Map<string, import('@shared/types').OrcaLiveInfo>,
): OrderSummary {
  const { orderDir, data, source } = rec;
  const stage: OrderStage = data.stage || 'S1_INTAKE_OUTLINE';
  const sampleDir = pickOrderSubdir(orderDir, 'sample');
  const fullDir = pickOrderSubdir(orderDir, 'full');
  const sampleMedia = collectPreviewImages(sampleDir);
  const fullMedia = collectPreviewImages(fullDir);
  const sessions = Array.isArray(data.sessions) ? data.sessions : [];
  const lastSess = sessions.length > 0 ? sessions[sessions.length - 1] : null;
  const skeleton = readOrderSkeleton(orderDir, data.topic || data.slug);

  const orcaLive =
    (data.worktree_id ? orcaMap.get(data.worktree_id) : undefined) ||
    orcaMap.get(path.resolve(orderDir).toLowerCase()) ||
    null;

  const projectType: ProjectType = data.project_type === 'design' ? 'design' : 'ppt';
  return {
    slug: data.slug,
    projectType,
    designCategory: data.design_category || '',
    designSpec: data.design_spec || '',
    selectedToolkits: Array.isArray(data.selected_toolkits) ? data.selected_toolkits : [],
    storageRootLabel: projectType === 'design' ? 'design_projects/' : 'projects/',
    client: data.client || data.slug,
    topic: data.topic || data.slug,
    stage,
    stageLabel: STAGE_LABELS[stage] || stage,
    revisionRound: Number(data.revision_round || 0),
    styleLock: data.style_lock || '',
    templateName: data.template_selection?.name || '',
    runnerMode: data.runner || DEFAULT_RUNNER_MODE,
    worktreeId: data.worktree_id || null,
    worktreePath: data.worktree_path || orderDir,
    orderDir,
    displayName: data.display_name || `${data.client || ''} - ${data.topic || ''}`.trim(),
    agent: data.agent || data.runner || DEFAULT_RUNNER_MODE,
    createdAt: data.created_at || '',
    updatedAt: data.updated_at || '',
    lastSessionHandle: lastSess?.handle || null,
    lastSessionModel: lastSess?.model || data.preferred_model || '',
    lastSessionEffort: lastSess?.effort || data.preferred_effort || '',
    preferredModel: data.preferred_model || '',
    preferredEffort: data.preferred_effort || '',
    source,
    orcaLive,
    hasSamplePreview: sampleMedia.previews.length > 0 || Boolean(sampleMedia.overview),
    hasFullDeck: fullMedia.previews.length > 0 || listDirFiles(fullDir).some((f) => f.isPptx),
    coverThumbPath:
      fullMedia.previews[0]?.absPath ||
      sampleMedia.previews[0]?.absPath ||
      fullMedia.overview?.absPath ||
      sampleMedia.overview?.absPath,
    skeletonPageCount: skeleton?.slides.length || Number(data.skeleton_page_count || 0),
    selectedSamplePages: skeleton?.selectedSamplePages || data.selected_sample_pages || [],
  };
}

export async function listOrdersAndArchives(): Promise<{
  activeCount: number;
  maxRecommended: number;
  orders: OrderSummary[];
  archivedProjects: OrderSummary[];
}> {
  const { active, archived } = discoverAllRecords();
  const orcaMap = await getOptionalOrcaLiveMap();
  const orders = active
    .map((r) => toSummary(r, orcaMap))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const archivedProjects = archived
    .map((r) => toSummary(r, orcaMap))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return {
    activeCount: orders.length,
    maxRecommended: 5,
    orders,
    archivedProjects,
  };
}

export async function getOrderDetail(slug: string): Promise<OrderDetail> {
  const rec = findRecordBySlug(slug);
  if (!rec) throw new Error(`项目不存在: ${slug}`);
  const orcaMap = await getOptionalOrcaLiveMap();
  const summary = toSummary(rec, orcaMap);
  const { orderDir, data } = rec;

  const rawDir = pickOrderSubdir(orderDir, 'raw');
  const assetsDir = pickOrderSubdir(orderDir, 'assets');
  const sampleDir = pickOrderSubdir(orderDir, 'sample');
  const fullDir = pickOrderSubdir(orderDir, 'full');
  const revRoot = pickOrderSubdir(orderDir, 'revisions');

  const sampleMedia = collectPreviewImages(sampleDir);
  const fullMedia = collectPreviewImages(fullDir);

  const revisions: RevisionRoundInfo[] = [];
  if (fs.existsSync(revRoot)) {
    const revEntries = fs
      .readdirSync(revRoot, { withFileTypes: true })
      .filter((e) => e.isDirectory() && /^(R\d+|第\d+轮)/i.test(e.name))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
    for (const rev of revEntries) {
      const m = /(\d+)/.exec(rev.name);
      const roundNum = m ? Number(m[1]) : revisions.length + 1;
      const revDir = path.join(revRoot, rev.name);
      const fbPath = fs.existsSync(path.join(revDir, '修改意见.md'))
        ? path.join(revDir, '修改意见.md')
        : path.join(revDir, 'feedback.md');
      const media = collectPreviewImages(revDir);
      revisions.push({
        round: roundNum,
        feedbackPath: fbPath,
        feedbackText: readTextIfExists(fbPath),
        deliverableDir: revDir,
        files: listDirFiles(revDir, revDir),
        previewImages: media.previews,
      });
    }
  }

  const skeleton = readOrderSkeleton(orderDir, data.topic || data.slug);

  return {
    ...summary,
    brief: data.brief || '',
    templateSelection: data.template_selection ?? null,
    skeleton,
    selectedSamplePages: skeleton?.selectedSamplePages || data.selected_sample_pages || [],
    rules: { ...DEFAULT_RULES, ...(data.rules || {}) },
    clientNotes: Array.isArray(data.client_notes) ? data.client_notes : [],
    sessions: Array.isArray(data.sessions) ? data.sessions : [],
    rawFiles: listDirFiles(rawDir, rawDir),
    assetFiles: listDirFiles(assetsDir, assetsDir),
    sampleDir,
    sampleFiles: listDirFiles(sampleDir, sampleDir),
    samplePreviewImages: sampleMedia.previews,
    sampleOverviewImage: sampleMedia.overview,
    clientConfirmMsg: readTextIfExists(path.join(sampleDir, '发给客户的确认话术.md')),
    fullDir,
    fullFiles: listDirFiles(fullDir, fullDir),
    fullPreviewImages: fullMedia.previews,
    fullOverviewImage: fullMedia.overview,
    revisions,
    intakeBriefMd: readTextIfExists(path.join(orderDir, '01_intake_brief.md')),
    outlineMd: readTextIfExists(path.join(orderDir, '02_outline.md')),
    handoffMd: readTextIfExists(path.join(orderDir, 'HANDOFF.md')),
  };
}

export interface CreateOrderInput {
  slug?: string;
  projectType?: ProjectType;
  designCategory?: string;
  designSpec?: string;
  selectedToolkits?: string[];
  client: string;
  topic: string;
  brief: string;
  runnerMode?: RunnerMode;
  model?: string;
  effort?: string;
  style?: string;
  templateSelection?: TemplateSelection | null;
  rules?: Partial<OrderRules>;
  autoLaunch?: boolean;
  uploadedFiles?: Array<{ filename: string; buffer: Buffer }>;
}

export async function createOrderFlow(
  input: CreateOrderInput,
): Promise<{ order: OrderDetail; job: StudioJob }> {
  const tempDir = ensureSafeTempDir();
  const tmpId = crypto.randomUUID().slice(0, 8);
  const projectType: ProjectType = input.projectType === 'design' ? 'design' : 'ppt';
  const args = ['new', '--client', input.client, '--topic', input.topic, '--type', projectType, '--json'];
  const runnerMode: RunnerMode = input.runnerMode || DEFAULT_RUNNER_MODE;
  args.push('--runner', runnerMode);
  if (input.slug?.trim()) args.push('--slug', input.slug.trim());
  if (input.style?.trim()) args.push('--style', input.style.trim());
  if (projectType === 'design' && input.designCategory?.trim()) {
    args.push('--design-category', input.designCategory.trim());
  }
  if (projectType === 'design' && input.designSpec?.trim()) {
    args.push('--design-spec', input.designSpec.trim());
  }
  if (input.selectedToolkits && input.selectedToolkits.length > 0) {
    args.push('--toolkits', input.selectedToolkits.join(','));
  }

  const cleanupPaths: string[] = [];
  if (input.brief?.trim()) {
    const bf = path.join(tempDir, `brief_${tmpId}.txt`);
    fs.writeFileSync(bf, input.brief, 'utf-8');
    cleanupPaths.push(bf);
    args.push('--brief-file', bf);
  }
  if (input.templateSelection) {
    const tf = path.join(tempDir, `tpl_${tmpId}.json`);
    fs.writeFileSync(tf, JSON.stringify(input.templateSelection, null, 2), 'utf-8');
    cleanupPaths.push(tf);
    args.push('--template-json', tf);
  }
  if (input.rules) {
    const rf = path.join(tempDir, `rules_${tmpId}.json`);
    fs.writeFileSync(rf, JSON.stringify({ ...DEFAULT_RULES, ...input.rules }, null, 2), 'utf-8');
    cleanupPaths.push(rf);
    args.push('--rules-json', rf);
  }

  const job = createJob(input.slug || 'new-project', 'new');
  try {
    pushJobLog(job, `正在创建${projectType === 'design' ? '视觉设计' : 'PPT'}项目目录 (${input.client} / ${input.topic})...`);
    const { parsed } = await runCliJson<{ slug: string; orderDir: string; handoffPath: string }>(
      args,
      (line) => pushJobLog(job, line),
    );
    const slug = parsed.slug;
    job.slug = slug;

    const orderJsonPath = path.join(parsed.orderDir, 'order.json');
    if (fs.existsSync(orderJsonPath)) {
      const raw = JSON.parse(fs.readFileSync(orderJsonPath, 'utf-8')) as RawOrderJson;
      if (input.model) raw.preferred_model = input.model;
      if (input.effort) raw.preferred_effort = input.effort === 'xhigh' ? 'high' : input.effort;
      raw.runner = runnerMode;
      fs.writeFileSync(orderJsonPath, JSON.stringify(raw, null, 2), 'utf-8');
    }

    if (input.uploadedFiles && input.uploadedFiles.length > 0) {
      const rawDir = resolveOrderDirSafely(parsed.orderDir, 'raw');
      for (const f of input.uploadedFiles) {
        fs.writeFileSync(path.join(rawDir, f.filename), f.buffer);
      }
      pushJobLog(job, `已写入 ${input.uploadedFiles.length} 个原始素材文件到 00_客户原稿/`);
    }

    const initialStage = projectType === 'design' ? 'S2_P1P2_SAMPLE' : 'S1_INTAKE_OUTLINE';
    if (input.autoLaunch) {
      const runRes = await dispatchRunner({
        slug,
        projectType,
        designCategory: input.designCategory,
        designSpec: input.designSpec,
        selectedToolkits: input.selectedToolkits,
        client: input.client,
        topic: input.topic,
        brief: input.brief,
        stage: initialStage,
        orderDir: parsed.orderDir,
        handoffPath: parsed.handoffPath,
        runnerMode,
        model: input.model,
        effort: input.effort,
        onLog: (line) => pushJobLog(job, line),
      });
      pushJobLog(job, runRes.message);
      recordSessionEntry(parsed.orderDir, {
        stage: initialStage,
        handle: runRes.handle || null,
        agent: runnerMode,
        runner: runnerMode,
        model: input.model || '',
        effort: input.effort || '',
        launched_at: nowMinuteStr(),
      });
    }

    finishJob(job, { slug, orderDir: parsed.orderDir });
    const order = await getOrderDetail(slug);
    eventBus.emit({ type: 'orders:changed', slug, timestamp: new Date().toISOString() });
    return { order, job };
  } catch (err) {
    failJob(job, err);
    throw err;
  } finally {
    for (const p of cleanupPaths) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // ignore
      }
    }
  }
}

function recordSessionEntry(orderDir: string, entry: SessionEntry): void {
  const orderJsonPath = path.join(orderDir, 'order.json');
  if (!fs.existsSync(orderJsonPath)) return;
  try {
    const raw = JSON.parse(fs.readFileSync(orderJsonPath, 'utf-8')) as RawOrderJson;
    raw.sessions = Array.isArray(raw.sessions) ? raw.sessions : [];
    raw.sessions.push(entry);
    raw.updated_at = nowMinuteStr();
    fs.writeFileSync(orderJsonPath, JSON.stringify(raw, null, 2), 'utf-8');
  } catch {
    // ignore
  }
}

export async function updateOrderMetadata(
  slug: string,
  patch: {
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
  },
): Promise<OrderDetail> {
  const rec = findRecordBySlug(slug);
  if (!rec) throw new Error(`项目不存在: ${slug}`);
  const orderJsonPath = path.join(rec.orderDir, 'order.json');
  const raw = JSON.parse(fs.readFileSync(orderJsonPath, 'utf-8')) as RawOrderJson;

  if (patch.brief !== undefined) raw.brief = patch.brief;
  if (patch.styleLock !== undefined) raw.style_lock = patch.styleLock;
  if (patch.templateSelection !== undefined) raw.template_selection = patch.templateSelection;
  if (patch.rules !== undefined) raw.rules = { ...DEFAULT_RULES, ...(raw.rules || {}), ...patch.rules };
  if (patch.preferredModel !== undefined) raw.preferred_model = patch.preferredModel;
  if (patch.preferredEffort !== undefined) {
    raw.preferred_effort = patch.preferredEffort === 'xhigh' ? 'high' : patch.preferredEffort;
  }
  if (patch.runnerMode !== undefined) raw.runner = patch.runnerMode;
  if (patch.designCategory !== undefined) raw.design_category = patch.designCategory;
  if (patch.designSpec !== undefined) raw.design_spec = patch.designSpec;
  if (patch.selectedToolkits !== undefined) raw.selected_toolkits = patch.selectedToolkits;
  raw.updated_at = nowMinuteStr();

  fs.writeFileSync(orderJsonPath, JSON.stringify(raw, null, 2), 'utf-8');
  eventBus.emit({ type: 'orders:changed', slug, timestamp: new Date().toISOString() });
  return getOrderDetail(slug);
}

export async function saveOrderSkeleton(slug: string, skeleton: DeckSkeleton): Promise<OrderDetail> {
  const rec = findRecordBySlug(slug);
  if (!rec) throw new Error(`项目不存在: ${slug}`);
  const saved = writeOrderSkeleton(rec.orderDir, skeleton, {
    slug,
    client: rec.data.client || slug,
    topic: rec.data.topic || slug,
  });
  const orderJsonPath = path.join(rec.orderDir, 'order.json');
  if (fs.existsSync(orderJsonPath)) {
    const raw = JSON.parse(fs.readFileSync(orderJsonPath, 'utf-8')) as RawOrderJson;
    raw.skeleton_page_count = saved.slides.length;
    raw.selected_sample_pages = saved.selectedSamplePages;
    if (raw.stage === 'S1_INTAKE_OUTLINE') {
      raw.stage = 'S1B_WAIT_SKELETON_APPROVAL';
    }
    raw.updated_at = nowMinuteStr();
    fs.writeFileSync(orderJsonPath, JSON.stringify(raw, null, 2), 'utf-8');
  }
  eventBus.emit({ type: 'orders:changed', slug, timestamp: new Date().toISOString() });
  return getOrderDetail(slug);
}

export async function handoffOrderFlow(
  slug: string,
  opts: {
    stage: 'skeleton' | 'sample' | 'sample-redo' | 'full' | 'revise';
    feedback?: string;
    samplePages?: number[];
    model?: string;
    effort?: string;
    runnerMode?: RunnerMode;
    noLaunch?: boolean;
    attachedFiles?: Array<{ filename: string; buffer: Buffer }>;
  },
): Promise<{ order: OrderDetail; job: StudioJob }> {
  const rec = findRecordBySlug(slug);
  if (!rec) throw new Error(`项目不存在: ${slug}`);

  const job = createJob(slug, 'handoff');
  const tempDir = ensureSafeTempDir();
  let fbFile = '';
  try {
    if (opts.attachedFiles && opts.attachedFiles.length > 0) {
      const targetSub = opts.stage === 'revise' ? 'revisions' : 'assets';
      const targetDir = resolveOrderDirSafely(rec.orderDir, targetSub);
      for (const f of opts.attachedFiles) {
        fs.writeFileSync(path.join(targetDir, f.filename), f.buffer);
      }
      pushJobLog(job, `已保存 ${opts.attachedFiles.length} 个附件。`);
    }

    const args = ['handoff', slug, '--stage', opts.stage];
    if (opts.samplePages && opts.samplePages.length > 0) {
      args.push('--sample-pages', opts.samplePages.join(','));
    }
    if (opts.feedback?.trim()) {
      fbFile = path.join(tempDir, `fb_${crypto.randomUUID().slice(0, 8)}.txt`);
      fs.writeFileSync(fbFile, opts.feedback, 'utf-8');
      args.push('--feedback-file', fbFile);
    }

    pushJobLog(job, `正在流转阶段 -> ${opts.stage} 并刷新 HANDOFF.md...`);
    const { parsed } = await runCliJson<{ handoffPath: string; stage: string }>(args, (l) =>
      pushJobLog(job, l),
    );

    const runnerMode = opts.runnerMode || rec.data.runner || DEFAULT_RUNNER_MODE;
    if (!opts.noLaunch) {
      const runRes = await dispatchRunner({
        slug,
        projectType: rec.data.project_type || 'ppt',
        designCategory: rec.data.design_category,
        designSpec: rec.data.design_spec,
        selectedToolkits: rec.data.selected_toolkits,
        client: rec.data.client || slug,
        topic: rec.data.topic || slug,
        brief: rec.data.brief || '',
        stage: opts.stage,
        orderDir: rec.orderDir,
        handoffPath: parsed.handoffPath || path.join(rec.orderDir, 'HANDOFF.md'),
        runnerMode,
        model: opts.model || rec.data.preferred_model,
        effort: opts.effort || rec.data.preferred_effort,
        feedback: opts.feedback,
        samplePages: opts.samplePages,
        onLog: (l) => pushJobLog(job, l),
      });
      pushJobLog(job, runRes.message);
      recordSessionEntry(rec.orderDir, {
        stage: parsed.stage || opts.stage,
        handle: runRes.handle || null,
        agent: runnerMode,
        runner: runnerMode,
        model: opts.model || rec.data.preferred_model || '',
        effort: opts.effort || rec.data.preferred_effort || '',
        launched_at: nowMinuteStr(),
      });
    }

    finishJob(job, { stage: parsed.stage });
    const order = await getOrderDetail(slug);
    eventBus.emit({ type: 'orders:changed', slug, timestamp: new Date().toISOString() });
    return { order, job };
  } catch (err) {
    failJob(job, err);
    throw err;
  } finally {
    if (fbFile && fs.existsSync(fbFile)) {
      try {
        fs.unlinkSync(fbFile);
      } catch {
        // ignore
      }
    }
  }
}

export async function launchExistingOrderAgent(
  slug: string,
  opts: {
    model?: string;
    effort?: string;
    note?: string;
    runnerMode?: RunnerMode;
  },
): Promise<{ order: OrderDetail; job: StudioJob }> {
  const rec = findRecordBySlug(slug);
  if (!rec) throw new Error(`项目不存在: ${slug}`);
  const job = createJob(slug, 'launch');
  try {
    const runnerMode = opts.runnerMode || rec.data.runner || DEFAULT_RUNNER_MODE;
    const runRes = await dispatchRunner({
      slug,
      projectType: rec.data.project_type || 'ppt',
      designCategory: rec.data.design_category,
      designSpec: rec.data.design_spec,
      selectedToolkits: rec.data.selected_toolkits,
      client: rec.data.client || slug,
      topic: rec.data.topic || slug,
      brief: rec.data.brief || '',
      stage: rec.data.stage || 'S1_INTAKE_OUTLINE',
      orderDir: rec.orderDir,
      handoffPath: path.join(rec.orderDir, 'HANDOFF.md'),
      runnerMode,
      model: opts.model || rec.data.preferred_model,
      effort: opts.effort || rec.data.preferred_effort,
      feedback: opts.note,
      onLog: (l) => pushJobLog(job, l),
    });
    pushJobLog(job, runRes.message);
    recordSessionEntry(rec.orderDir, {
      stage: rec.data.stage || 'S1_INTAKE_OUTLINE',
      handle: runRes.handle || null,
      agent: runnerMode,
      runner: runnerMode,
      model: opts.model || rec.data.preferred_model || '',
      effort: opts.effort || rec.data.preferred_effort || '',
      launched_at: nowMinuteStr(),
    });
    finishJob(job, { runner: runRes.runner, status: runRes.status });
    const order = await getOrderDetail(slug);
    eventBus.emit({ type: 'orders:changed', slug, timestamp: new Date().toISOString() });
    return { order, job };
  } catch (err) {
    failJob(job, err);
    throw err;
  }
}

export async function notifyOrderFlow(
  slug: string,
  subject: string,
  message: string,
): Promise<{ order: OrderDetail; job: StudioJob }> {
  const rec = findRecordBySlug(slug);
  if (!rec) throw new Error(`项目不存在: ${slug}`);
  const job = createJob(slug, 'notify');
  try {
    const orderJsonPath = path.join(rec.orderDir, 'order.json');
    const raw = JSON.parse(fs.readFileSync(orderJsonPath, 'utf-8')) as RawOrderJson;
    raw.client_notes = Array.isArray(raw.client_notes) ? raw.client_notes : [];
    raw.client_notes.push({
      at: nowMinuteStr(),
      stage: raw.stage || 'S1_INTAKE_OUTLINE',
      note: `[${subject}] ${message}`,
    });
    raw.updated_at = nowMinuteStr();
    fs.writeFileSync(orderJsonPath, JSON.stringify(raw, null, 2), 'utf-8');
    pushJobLog(job, `已记录补充说明：${subject}`);
    finishJob(job, { ok: true });
    const order = await getOrderDetail(slug);
    eventBus.emit({ type: 'orders:changed', slug, timestamp: new Date().toISOString() });
    return { order, job };
  } catch (err) {
    failJob(job, err);
    throw err;
  }
}

export async function gateOrderFlow(
  slug: string,
  allowVideo = false,
): Promise<{ order: OrderDetail; job: StudioJob; output: string }> {
  const job = createJob(slug, 'gate');
  try {
    const args = ['gate', slug, '--json'];
    if (allowVideo) args.push('--allow-video');
    pushJobLog(job, `正在执行 0-Token 去 AI 味与几何预检门禁 (${slug})...`);
    const { parsed, raw } = await runCliJson<{ ok: boolean; report?: string }>(args, (l) =>
      pushJobLog(job, l),
    );
    finishJob(job, parsed as Record<string, unknown>);
    const order = await getOrderDetail(slug);
    eventBus.emit({ type: 'orders:changed', slug, timestamp: new Date().toISOString() });
    return { order, job, output: parsed.report || raw };
  } catch (err) {
    failJob(job, err);
    throw err;
  }
}

export async function deliverOrderFlow(
  slug: string,
  keepWorktree = false,
): Promise<{ order: OrderDetail; job: StudioJob; output: string }> {
  const job = createJob(slug, 'deliver');
  try {
    const args = ['deliver', slug];
    if (keepWorktree) args.push('--keep-worktree');
    pushJobLog(job, `正在完成交付归档 (${slug})...`);
    const { parsed, raw } = await runCliJson<Record<string, unknown>>(args, (l) =>
      pushJobLog(job, l),
    );
    finishJob(job, parsed);
    const order = await getOrderDetail(slug);
    eventBus.emit({ type: 'orders:changed', slug, timestamp: new Date().toISOString() });
    return { order, job, output: raw };
  } catch (err) {
    failJob(job, err);
    throw err;
  }
}
