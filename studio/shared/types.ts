export type ProjectType = 'ppt' | 'design';

export type StudioTab = 'hub' | 'ppt' | 'design' | 'toolkits' | 'templates' | 'assets';

export const DESIGN_CATEGORIES = [
  '海报主视觉',
  '舞台KT展板',
  '车身广告',
  '包装瓶标',
  '模特与写真卡',
  '电商Banner',
  '品牌VI与Logo',
  '宣传折页与画册',
  '网页视觉与H5',
  'Word报告精排',
] as const;

export const DESIGN_CATEGORY_SPECS: Record<string, string> = {
  海报主视觉: '竖版 3:4 或 1080×1920px / 印刷 CMYK 300DPI + 3mm 出血，3 秒抓重点大字标题',
  舞台KT展板: '主舞台两侧严格镜像对称 (L1↔R1..L4↔R4) + 高低错落 + 防反光哑膜 + 150DPI CMYK',
  车身广告: '实车尺寸 1:1 避让门缝/拉手/轮眉，左侧文字严禁镜像翻转，官方高清 Logo 零水印',
  包装瓶标: '净尺寸 +3mm 出血/刀模/CMYK + 小字 K100 单色黑 + 法规配料文本 100% 校验',
  模特与写真卡: '竖版大留白画册构图，单版精选 2-3 图，护头裁切，≤2 中文字体，216DPI 无水印终版',
  电商Banner: '1920×680 或 750×1200 高转化视觉，主体占比 55%+，价格/卖点层级清晰',
  品牌VI与Logo: '矢量 SVG + 透明 PNG + 反白/单色规范 + 应用样机（名片/包装/门头）',
  宣传折页与画册: 'CMYK 300DPI + 3mm 出血，非对称编辑网格与跨页视觉节奏',
  网页视觉与H5: '1440px 桌面 / 390px 移动双端高保真视觉或可交互单页 HTML',
  Word报告精排: '先做前 10% 精排样板确认，严谨标题样式体系与图表编号自动校验',
};

export type OrderStage =
  | 'S1_INTAKE_OUTLINE'
  | 'S1B_WAIT_SKELETON_APPROVAL'
  | 'S2_P1P2_SAMPLE'
  | 'S3_WAIT_P1P2_APPROVAL'
  | 'S4_FULL_DECK'
  | 'S5_WAIT_CLIENT_FEEDBACK'
  | 'S6_CLIENT_REVISION'
  | 'S7_DELIVERED';

export type RunnerMode = 'manual' | 'cli-agent' | 'direct-api' | 'orca';

export interface RunnerStatusInfo {
  mode: RunnerMode;
  label: string;
  available: boolean;
  description: string;
  detail?: string;
}

export const RUNNER_MODE_OPTIONS: Array<{
  value: RunnerMode;
  label: string;
  hint: string;
}> = [
  {
    value: 'manual',
    label: 'Manual / MCP（通用人工与外部 Agent 接力）',
    hint: '刷新 HANDOFF.md 交接指令，适配任意 MCP 客户端、Claude Code、Codex、Cursor 或人工执行',
  },
  {
    value: 'cli-agent',
    label: 'CLI Agent（本地命令行编码代理）',
    hint: '在项目目录自动调用本机 CLI Agent（claude / codex / opencode / 自定义命令）并实时流式回传日志',
  },
  {
    value: 'direct-api',
    label: 'Direct LLM API（OpenAI 兼容接口直连）',
    hint: '通过 OPENAI_BASE_URL + OPENAI_API_KEY 直连任意大模型生成结构化骨架与制作方案',
  },
  {
    value: 'orca',
    label: 'ORCA Worktree（可选插件适配器）',
    hint: '若本机安装了 orca CLI，可按项目创建隔离 Worktree 并派发后台 Agent 会话',
  },
];

export const SLIDE_PAGE_TYPES = [
  '封面页',
  '目录页',
  '过渡页',
  '核心观点页',
  '数据图表页',
  '对比分析页',
  '流程时间轴',
  '案例展示页',
  '总结行动页',
  '封底页',
] as const;

export interface SkeletonSlide {
  page: number;
  section: string;
  pageType: string;
  title: string;
  summary: string;
  points: string[];
  visualIdea: string;
  tone?: 'dark' | 'light';
  notes?: string;
}

export interface DeckSkeleton {
  version: number;
  title: string;
  targetPageCount: number;
  storyline: string;
  selectedSamplePages: number[];
  updatedAt: string;
  slides: SkeletonSlide[];
}

export interface OrderRules {
  no_speaker_notes: boolean;
  no_header_chrome: boolean;
  pure_chinese: boolean;
  flat_copy: boolean;
  no_duplication: boolean;
  no_red_squiggles: boolean;
  allow_video: boolean;
}

export const DEFAULT_ORDER_RULES: OrderRules = {
  no_speaker_notes: true,
  no_header_chrome: true,
  pure_chinese: true,
  flat_copy: true,
  no_duplication: true,
  no_red_squiggles: true,
  allow_video: false,
};

export const STUDIO_MODEL_OPTIONS = [
  {
    value: '',
    label: '默认模型（跟随当前 Runner / 环境变量配置）',
    hint: '未指定时使用 ppt-studio.config.json 或 OPENAI_MODEL / CLI Agent 默认模型',
  },
  {
    value: 'gemini-helium',
    label: 'Gemini Helium（高速主力 · 推荐高档）',
    hint: '适合全本成稿、视觉设计样稿与高频定点精修（ORCA CLI 支持 low/medium/high）',
  },
  {
    value: 'gemini-4-neon',
    label: 'Gemini 4 Neon（高端视觉 · 复杂排版）',
    hint: '适合高审美定调、复杂图表与多模态 144 DPI 视觉审查',
  },
  {
    value: 'claude-sonnet-4-6',
    label: 'Claude Sonnet（均衡规划与代码生成）',
    hint: '适合大多数商务汇报骨架拆解与 python-pptx 排版',
  },
  {
    value: 'gpt-5',
    label: 'GPT-5 / OpenAI 兼容模型',
    hint: '适合 Direct API 与 Codex CLI 链路',
  },
  {
    value: 'deepseek-chat',
    label: 'DeepSeek / 开源兼容端点',
    hint: '适合低成本高吞吐中文文案与结构化骨架生成',
  },
] as const;

export const STUDIO_EFFORT_OPTIONS = [
  { value: '', label: '默认推理强度' },
  { value: 'low', label: '低（极速响应）' },
  { value: 'medium', label: '中（速度与质量均衡）' },
  { value: 'high', label: '高（深度精雕 · CLI 最高档）' },
] as const;

export function isEffortAllowedForModel(_model: string, effort: string): boolean {
  if (effort === 'xhigh') return false;
  return true;
}

export function resolveEffortOnModelChange(nextModel: string, prevEffort: string): string {
  if (!nextModel) return '';
  if (nextModel === 'gemini-helium') return 'high';
  if (prevEffort === 'xhigh') return 'high';
  return prevEffort;
}

export type TemplateCategory =
  | 'curated_luxury'
  | 'curated_motion'
  | 'custom_template'
  | 'style_preset'
  | 'component_kit'
  | 'font_recipe';

export interface TemplateSelection {
  id: string;
  name: string;
  category: TemplateCategory;
  sourcePath: string;
  pptxPath?: string;
  previewPath?: string;
  stylePresetId?: string;
  fontRecipeId?: string;
  aestheticPackId?: string;
  nlQuery?: string;
  summary: string;
  palette?: string[];
}

export interface FileEntry {
  name: string;
  relPath: string;
  absPath: string;
  size: number;
  ext: string;
  isImage: boolean;
  isPptx: boolean;
  isPdf: boolean;
  mtime: string;
}

export interface RevisionRoundInfo {
  round: number;
  feedbackPath: string;
  feedbackText: string;
  deliverableDir: string;
  files: FileEntry[];
  previewImages: FileEntry[];
}

export interface ClientNoteEntry {
  at: string;
  stage: string;
  note: string;
}

export interface SessionEntry {
  stage: string;
  handle: string | null;
  agent: string;
  model: string;
  effort: string;
  launched_at: string;
  runner?: RunnerMode;
}

export interface OrcaLiveInfo {
  worktreeId: string;
  path: string;
  displayName?: string;
  sidebarStatus?: string;
  workspaceStatus?: string;
  worktreeStatus?: string;
  workingAgentCount?: number;
  agentCount?: number;
  unread?: boolean;
  isActive?: boolean;
  agentState?: string;
  lastAssistantMessage?: string;
  orcaSessionId?: string;
  comment?: string;
}

export type ToolkitCategory =
  | 'ui_site'
  | 'web_study'
  | 'render_3d'
  | 'typography'
  | 'image_gpu';

export interface ToolkitItem {
  id: string;
  name: string;
  badge: string;
  category: ToolkitCategory;
  categoryLabel: string;
  tagline: string;
  description: string;
  supports: ProjectType[];
  capabilities: string[];
  howItWorks: string;
  promptDirective: string;
  cliCommand?: string;
  previewImages: string[];
  status: 'ready' | 'degraded';
  statusLabel: string;
  statsLabel?: string;
  interactiveType?: 'ui_router';
  siteNamespace?: string;
  siteUrl?: string;
  sampleComponents?: string[];
  tags: string[];
}

export interface ToolkitRouteHit {
  namespace: string;
  site: string;
  name: string;
  ref: string;
  title?: string;
  description: string;
  install: string;
  score: number;
  usage?: string;
  matched?: string[];
  source_kind?: string;
}

export interface ToolkitRouteResponse {
  query: string;
  target: string;
  hits: ToolkitRouteHit[];
}

export interface OrderSummary {
  slug: string;
  projectType: ProjectType;
  designCategory?: string;
  designSpec?: string;
  selectedToolkits?: string[];
  storageRootLabel?: string;
  client: string;
  topic: string;
  stage: OrderStage;
  stageLabel: string;
  revisionRound: number;
  styleLock: string;
  templateName?: string;
  runnerMode?: RunnerMode;
  worktreeId?: string | null;
  worktreePath: string;
  orderDir: string;
  displayName: string;
  agent: string;
  createdAt: string;
  updatedAt: string;
  lastSessionHandle?: string | null;
  lastSessionModel?: string;
  lastSessionEffort?: string;
  preferredModel?: string;
  preferredEffort?: string;
  source: 'order' | 'archive';
  orcaLive?: OrcaLiveInfo | null;
  hasSamplePreview?: boolean;
  hasFullDeck?: boolean;
  coverThumbPath?: string;
  skeletonPageCount?: number;
  selectedSamplePages?: number[];
}

export interface OrderDetail extends OrderSummary {
  brief: string;
  templateSelection: TemplateSelection | null;
  skeleton: DeckSkeleton | null;
  selectedSamplePages: number[];
  rules: OrderRules;
  clientNotes: ClientNoteEntry[];
  sessions: SessionEntry[];
  rawFiles: FileEntry[];
  assetFiles: FileEntry[];
  sampleDir: string;
  sampleFiles: FileEntry[];
  samplePreviewImages: FileEntry[];
  sampleOverviewImage?: FileEntry | null;
  clientConfirmMsg: string;
  fullDir: string;
  fullFiles: FileEntry[];
  fullPreviewImages: FileEntry[];
  fullOverviewImage?: FileEntry | null;
  revisions: RevisionRoundInfo[];
  intakeBriefMd: string;
  outlineMd: string;
  handoffMd: string;
}

export interface TemplateCatalogItem {
  id: string;
  name: string;
  category: TemplateCategory;
  categoryLabel: string;
  subtitle: string;
  summary: string;
  industries: string[];
  tones: string[];
  tags: string[];
  palette: string[];
  hasMotion: boolean;
  morphCount?: number;
  animCount?: number;
  slideCount?: number;
  sourcePath: string;
  pptxPath?: string;
  pdfPath?: string;
  previewImages: string[];
  recommendedStyleId?: string;
  recommendedFontRecipeId?: string;
  recommendedAestheticPackId?: string;
  fontDetails?: {
    heading: string;
    subhead: string;
    body: string;
    num: string;
    mono: string;
  };
}

export interface TemplateMatchItem {
  item: TemplateCatalogItem;
  score: number;
  matchPercent: number;
  reasons: string[];
}

export interface TemplateMatchResult {
  query: string;
  expandedKeywords: string[];
  matches: TemplateMatchItem[];
  recommendedCombo: {
    primaryTemplate: TemplateCatalogItem | null;
    stylePreset: TemplateCatalogItem | null;
    fontRecipe: TemplateCatalogItem | null;
    aestheticPack: TemplateCatalogItem | null;
    summaryText: string;
    selection: TemplateSelection | null;
  };
}

export interface StockAssetItem {
  id: string;
  name: string;
  category: string;
  absPath: string;
  ext: string;
  size: number;
  isImage: boolean;
  isPptx: boolean;
  isPdf: boolean;
}

export interface FontEntry {
  id: string;
  displayCn: string;
  family: string;
  category: string;
  lang: string;
  license: string;
  styleTags: string[];
  aliases: string[];
  installed: boolean;
}

export interface IconEntry {
  id: string;
  stem: string;
  pack: string;
  relPath: string;
  absPath: string;
}

export interface StockCatalogResponse {
  cloudMounted: boolean;
  cloudRoot: string;
  catalogImages: StockAssetItem[];
  industryBackgrounds: StockAssetItem[];
  ossTemplates: StockAssetItem[];
  fonts: FontEntry[];
  preinstalledFonts: Array<{ id: string; display_cn: string; family: string; aliases: string[] }>;
  totalIconCount: number;
}

export interface StudioJob {
  jobId: string;
  slug: string;
  action: 'new' | 'handoff' | 'gate' | 'notify' | 'deliver' | 'launch';
  status: 'running' | 'done' | 'error';
  startedAt: string;
  finishedAt?: string;
  logs: string[];
  error?: string;
  result?: Record<string, unknown>;
}

export type StudioSseEvent =
  | {
      type: 'job:started';
      job: StudioJob;
      timestamp: string;
    }
  | {
      type: 'job:log';
      jobId: string;
      slug: string;
      line: string;
      timestamp: string;
    }
  | {
      type: 'job:done';
      job: StudioJob;
      timestamp: string;
    }
  | {
      type: 'job:error';
      job: StudioJob;
      error: string;
      timestamp: string;
    }
  | {
      type: 'orders:changed';
      slug?: string;
      timestamp: string;
    };

export interface OrcaTranscriptResponse {
  sessionId: string;
  state: string;
  entries: Array<{
    role: string;
    text: string;
    createdAt?: string;
  }>;
  rawText?: string;
}
