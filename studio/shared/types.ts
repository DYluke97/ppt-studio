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
    value: 'gemini-2.5-pro',
    label: 'Gemini Pro（多模态看图自检）',
    hint: '适合结合 144 DPI 预览图做视觉审查与版式精修',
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
  { value: 'high', label: '高（深度精雕）' },
] as const;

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

export interface OrderSummary {
  slug: string;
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
