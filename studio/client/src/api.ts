import type {
  DeckSkeleton,
  IconEntry,
  OrcaTranscriptResponse,
  OrderDetail,
  OrderRules,
  OrderSummary,
  RunnerMode,
  StockCatalogResponse,
  StudioJob,
  StudioSseEvent,
  TemplateCatalogItem,
  TemplateMatchResult,
  TemplateSelection,
  ToolkitItem,
  ToolkitRouteResponse,
} from '@shared/types';

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}

export function mediaUrl(absPath: string, download = false, cacheBust?: string | number): string {
  const base = `/api/media?path=${encodeURIComponent(absPath)}`;
  const withDl = download ? `${base}&download=1` : base;
  return cacheBust ? `${withDl}&v=${encodeURIComponent(String(cacheBust))}` : withDl;
}

export function iconSvgUrl(relPath: string, colorHex: string): string {
  const clean = colorHex.replace(/^#/, '');
  return `/api/assets/icon-svg?relPath=${encodeURIComponent(relPath)}&color=${encodeURIComponent(clean)}`;
}

export async function fetchOrders(): Promise<{
  activeCount: number;
  maxRecommended: number;
  orders: OrderSummary[];
  archivedProjects: OrderSummary[];
}> {
  return parseJson(await fetch('/api/orders'));
}

export async function fetchOrderDetail(slug: string): Promise<OrderDetail> {
  const res = await parseJson<{ order: OrderDetail }>(
    await fetch(`/api/orders/${encodeURIComponent(slug)}`),
  );
  return res.order;
}

export async function createOrderApi(formData: FormData): Promise<{
  order: OrderDetail;
  job: StudioJob;
}> {
  return parseJson(
    await fetch('/api/orders', {
      method: 'POST',
      body: formData,
    }),
  );
}

export async function updateOrderApi(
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
  const res = await parseJson<{ order: OrderDetail }>(
    await fetch(`/api/orders/${encodeURIComponent(slug)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }),
  );
  return res.order;
}

export async function uploadOrderAssetsApi(
  slug: string,
  files: File[],
  target: 'raw' | 'assets' | '00_raw' = 'raw',
): Promise<{ uploaded: string[]; order: OrderDetail }> {
  const fd = new FormData();
  fd.append('target', target);
  for (const f of files) {
    fd.append('files', f, f.name);
  }
  return parseJson(
    await fetch(`/api/orders/${encodeURIComponent(slug)}/assets`, {
      method: 'POST',
      body: fd,
    }),
  );
}

export async function importAssetToOrderApi(
  slug: string,
  payload: {
    sourcePath?: string;
    iconRelPath?: string;
    iconColor?: string;
    targetName?: string;
    targetSubdir?: 'raw' | 'assets' | '00_raw' | '00_客户原稿' | '01_图片素材';
  },
): Promise<{ importedPath: string; order: OrderDetail }> {
  return parseJson(
    await fetch(`/api/orders/${encodeURIComponent(slug)}/import-asset`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  );
}

export async function deleteOrderAssetApi(slug: string, filePath: string): Promise<OrderDetail> {
  const res = await parseJson<{ order: OrderDetail }>(
    await fetch(
      `/api/orders/${encodeURIComponent(slug)}/assets?path=${encodeURIComponent(filePath)}`,
      { method: 'DELETE' },
    ),
  );
  return res.order;
}

export async function saveOrderSkeletonApi(
  slug: string,
  skeleton: DeckSkeleton,
): Promise<OrderDetail> {
  const res = await parseJson<{ order: OrderDetail }>(
    await fetch(`/api/orders/${encodeURIComponent(slug)}/skeleton`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skeleton }),
    }),
  );
  return res.order;
}

export async function handoffOrderApi(
  slug: string,
  payload: {
    stage: 'skeleton' | 'sample' | 'sample-redo' | 'full' | 'revise';
    feedback: string;
    samplePages?: number[];
    model?: string;
    effort?: string;
    focusWindow?: boolean;
    noLaunch?: boolean;
    isHandEditedPptx?: boolean;
    files?: File[];
  },
): Promise<{ order: OrderDetail; job: StudioJob }> {
  const fd = new FormData();
  fd.append('stage', payload.stage);
  fd.append('feedback', payload.feedback);
  if (payload.samplePages && payload.samplePages.length > 0) {
    fd.append('samplePages', JSON.stringify(payload.samplePages));
  }
  if (payload.model !== undefined) fd.append('model', payload.model);
  if (payload.effort !== undefined) fd.append('effort', payload.effort);
  fd.append('focusWindow', String(Boolean(payload.focusWindow)));
  fd.append('noLaunch', String(Boolean(payload.noLaunch)));
  fd.append('isHandEditedPptx', String(Boolean(payload.isHandEditedPptx)));
  for (const f of payload.files ?? []) {
    fd.append('files', f, f.name);
  }
  return parseJson(
    await fetch(`/api/orders/${encodeURIComponent(slug)}/handoff`, {
      method: 'POST',
      body: fd,
    }),
  );
}

export async function notifyOrderApi(
  slug: string,
  subject: string,
  message: string,
): Promise<{ order: OrderDetail; job: StudioJob }> {
  return parseJson(
    await fetch(`/api/orders/${encodeURIComponent(slug)}/notify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject, message }),
    }),
  );
}

export async function launchOrderAgentApi(
  slug: string,
  opts:
    | boolean
    | {
        focusWindow?: boolean;
        model?: string;
        effort?: string;
        note?: string;
      } = true,
): Promise<{ order: OrderDetail; job: StudioJob }> {
  const payload = typeof opts === 'boolean' ? { focusWindow: opts } : opts;
  return parseJson(
    await fetch(`/api/orders/${encodeURIComponent(slug)}/launch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),
  );
}

export async function gateOrderApi(
  slug: string,
  allowVideo = false,
): Promise<{ order: OrderDetail; job: StudioJob; output: string }> {
  return parseJson(
    await fetch(`/api/orders/${encodeURIComponent(slug)}/gate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ allowVideo }),
    }),
  );
}

export async function deliverOrderApi(
  slug: string,
  noCloud = false,
  keepWorktree = false,
): Promise<{
  order: OrderDetail;
  job: StudioJob;
  output: string;
  worktreeCleaned?: boolean;
  cleanupWarning?: string;
}> {
  return parseJson(
    await fetch(`/api/orders/${encodeURIComponent(slug)}/deliver`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ noCloud, keepWorktree }),
    }),
  );
}

export async function activateOrcaWindowApi(slug: string): Promise<void> {
  await parseJson(
    await fetch(`/api/orders/${encodeURIComponent(slug)}/activate`, {
      method: 'POST',
    }),
  );
}

export async function fetchAgentTranscript(
  slug: string,
  limit = 12,
): Promise<OrcaTranscriptResponse> {
  return parseJson(
    await fetch(`/api/orders/${encodeURIComponent(slug)}/agent-transcript?limit=${limit}`),
  );
}

export async function fetchTemplates(): Promise<TemplateCatalogItem[]> {
  const res = await parseJson<{ templates: TemplateCatalogItem[] }>(await fetch('/api/templates'));
  return res.templates;
}

export async function matchTemplatesApi(query: string): Promise<TemplateMatchResult> {
  return parseJson(
    await fetch('/api/templates/match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    }),
  );
}

export async function fetchToolkits(): Promise<ToolkitItem[]> {
  const res = await parseJson<{ toolkits: ToolkitItem[] }>(await fetch('/api/toolkits'));
  return res.toolkits;
}

export async function routeUiDesignApi(
  query: string,
  target: 'ppt' | 'web' | 'design' = 'ppt',
  namespace = '',
): Promise<ToolkitRouteResponse> {
  return parseJson(
    await fetch('/api/toolkits/route', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, target, namespace }),
    }),
  );
}

export async function fetchStockAssets(): Promise<StockCatalogResponse> {
  return parseJson(await fetch('/api/assets/stock'));
}

export async function searchIconsApi(
  q: string,
  pack = 'all',
  limit = 60,
): Promise<{ total: number; items: IconEntry[] }> {
  return parseJson(
    await fetch(
      `/api/assets/icons?q=${encodeURIComponent(q)}&pack=${encodeURIComponent(pack)}&limit=${limit}`,
    ),
  );
}

export async function openLocalFileApi(
  filePath: string,
  mode: 'onlyoffice' | 'explorer' | 'default' = 'default',
): Promise<{ ok: boolean; mode: string; opened: string; message?: string }> {
  return parseJson(
    await fetch('/api/system/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: filePath, mode }),
    }),
  );
}

export function subscribeStudioEvents(
  onEvent: (event: StudioSseEvent) => void,
  onStatus: (connected: boolean) => void,
): () => void {
  const es = new EventSource('/api/events');
  es.addEventListener('ready', () => onStatus(true));
  es.onopen = () => onStatus(true);
  es.onerror = () => onStatus(false);

  const eventTypes: StudioSseEvent['type'][] = [
    'job:started',
    'job:log',
    'job:done',
    'job:error',
    'orders:changed',
  ];
  for (const t of eventTypes) {
    es.addEventListener(t, (raw) => {
      try {
        const parsed = JSON.parse((raw as MessageEvent<string>).data) as StudioSseEvent;
        onEvent(parsed);
      } catch {
        // ignore malformed sse event
      }
    });
  }
  return () => {
    es.close();
  };
}
