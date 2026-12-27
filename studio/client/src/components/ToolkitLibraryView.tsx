import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Eye,
  Palette,
  Presentation,
  Search,
  Terminal,
  Wrench,
} from 'lucide-react';
import { motion } from 'motion/react';
import type {
  OrderDetail,
  ProjectType,
  ToolkitCategory,
  ToolkitItem,
  ToolkitRouteResponse,
} from '@shared/types';
import { mediaUrl, routeUiDesignApi } from '../api';
import type { LightboxItem } from './LightboxModal';
import { AnimatedBackground } from './ui/AnimatedBackground';
import { Spotlight } from './ui/Spotlight';
import { TextureButton } from './ui/TextureButton';
import { TextureCard } from './ui/TextureCard';

interface ToolkitLibraryViewProps {
  toolkits: ToolkitItem[];
  currentOrder: OrderDetail | null;
  onToggleToolkitForOrder: (toolkitId: string) => Promise<void>;
  onCreateWithToolkit: (toolkitId: string, projectType: ProjectType) => void;
  onOpenLightbox: (items: LightboxItem[], startIndex: number) => void;
  onNotifyToast: (type: 'success' | 'error', msg: string) => void;
}

const SITE_FILTER_OPTIONS = [
  { ns: 'all', label: '全部 6 站' },
  { ns: '@react-bits', label: 'React Bits' },
  { ns: '@cult-ui', label: 'Cult UI' },
  { ns: '@animate-ui', label: 'Animate UI' },
  { ns: '@aceternity', label: 'Aceternity UI' },
  { ns: '@motion-primitives', label: 'Motion Primitives' },
  { ns: 'libraries.dev', label: 'Libraries.dev' },
] as const;

const ROUTER_EXAMPLES = ['液态金属', '纹理卡片', '流光边框', '聚光灯 3D', '六边形背景'];

export const ToolkitLibraryView: React.FC<ToolkitLibraryViewProps> = ({
  toolkits,
  currentOrder,
  onToggleToolkitForOrder,
  onCreateWithToolkit,
  onOpenLightbox,
  onNotifyToast,
}) => {
  const routerBoxRef = useRef<HTMLDivElement>(null);
  const [category, setCategory] = useState<'all' | ToolkitCategory>('all');
  const [supportFilter, setSupportFilter] = useState<'all' | ProjectType>('all');
  const [activePreviewIdx, setActivePreviewIdx] = useState<Record<string, number>>({});
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [routerQuery, setRouterQuery] = useState('');
  const [routerSite, setRouterSite] = useState('all');
  const [routerTarget, setRouterTarget] = useState<'ppt' | 'web'>('ppt');
  const [routerLoading, setRouterLoading] = useState(false);
  const [routerResult, setRouterResult] = useState<ToolkitRouteResponse | null>(null);

  const uiSiteCount = useMemo(
    () => toolkits.filter((t) => t.category === 'ui_site').length,
    [toolkits],
  );

  const filtered = useMemo(
    () =>
      toolkits.filter((tk) => {
        if (category !== 'all' && tk.category !== category) return false;
        if (supportFilter !== 'all' && !tk.supports.includes(supportFilter)) return false;
        return true;
      }),
    [toolkits, category, supportFilter],
  );

  const boundToolkitIds = new Set(currentOrder?.selectedToolkits || []);
  const canBindCurrent = Boolean(currentOrder && currentOrder.source === 'order');

  const runLiveRoute = async (overrideQuery?: string, overrideNs?: string) => {
    const q = (overrideQuery !== undefined ? overrideQuery : routerQuery).trim();
    const rawNs = overrideNs !== undefined ? overrideNs : routerSite;
    const ns = rawNs === 'all' ? '' : rawNs;
    if (!q && !ns) return;
    if (overrideQuery !== undefined) setRouterQuery(overrideQuery);
    if (overrideNs !== undefined) setRouterSite(overrideNs);
    setRouterLoading(true);
    try {
      const res = await routeUiDesignApi(q, routerTarget, ns);
      setRouterResult(res);
    } catch (e) {
      onNotifyToast('error', `组件检索失败：${(e as Error).message}`);
    } finally {
      setRouterLoading(false);
    }
  };

  const inspectSingleSite = (ns: string) => {
    setRouterSite(ns);
    setRouterQuery('');
    runLiveRoute('', ns);
    routerBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotifyToast('success', `已复制${label}`);
    } catch {
      onNotifyToast('error', '复制失败');
    }
  };

  const handleToggle = async (id: string) => {
    setTogglingId(id);
    try {
      await onToggleToolkitForOrder(id);
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <div className="library-shell atelier-library-shell">
      <div className="atelier-library-inner">
        {/* Tactile Cult-UI Router Panel */}
        <div ref={routerBoxRef}>
          <TextureCard variant="elevated" className="atelier-router-card">
            <div className="atelier-router-head">
              <div className="atelier-router-title">
                <Wrench size={15} />
                <span>高审美工具包</span>
                <span className="atelier-router-count mono">
                  6 大独立 UI 站点 / {toolkits.length - uiSiteCount} 项视觉引擎
                </span>
              </div>
              {currentOrder ? (
                <span className="badge badge-stage">
                  当前项目：{currentOrder.topic}（已挂载 {boundToolkitIds.size}）
                </span>
              ) : null}
            </div>

            <div className="atelier-router-box">
              <div className="atelier-router-bar-top">
                <span className="atelier-router-sublabel">
                  <Terminal size={13} />
                  按单站或跨 6 站精准检索组件
                </span>
                <div className="atelier-seg-rail">
                  <AnimatedBackground activeId={routerTarget} className="atelier-seg-pill">
                    <button
                      data-id="ppt"
                      type="button"
                      className={`atelier-seg-btn ${routerTarget === 'ppt' ? 'is-active' : ''}`}
                      onClick={() => setRouterTarget('ppt')}
                    >
                      PPT / 海报 2× 静图
                    </button>
                    <button
                      data-id="web"
                      type="button"
                      className={`atelier-seg-btn ${routerTarget === 'web' ? 'is-active' : ''}`}
                      onClick={() => setRouterTarget('web')}
                    >
                      网页 / H5 源码
                    </button>
                  </AnimatedBackground>
                </div>
              </div>

              <div className="atelier-site-rail">
                <AnimatedBackground activeId={routerSite} className="atelier-seg-pill is-cobalt">
                  {SITE_FILTER_OPTIONS.map((opt) => (
                    <button
                      key={opt.ns}
                      data-id={opt.ns}
                      type="button"
                      className={`atelier-seg-btn ${routerSite === opt.ns ? 'is-active-light' : ''}`}
                      onClick={() => {
                        setRouterSite(opt.ns);
                        if (opt.ns !== 'all') {
                          runLiveRoute(routerQuery, opt.ns);
                        }
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </AnimatedBackground>
              </div>

              <div className="nl-search-row" style={{ marginTop: 10 }}>
                <input
                  className="field-input atelier-search-input"
                  value={routerQuery}
                  onChange={(e) => setRouterQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') runLiveRoute();
                  }}
                  placeholder="输入想要的质感或交互效果，或直接点击上方站名浏览..."
                />
                <TextureButton
                  variant="ink"
                  size="md"
                  disabled={routerLoading}
                  onClick={() =>
                    runLiveRoute(routerQuery || (routerSite !== 'all' ? '' : '液态金属'), routerSite)
                  }
                >
                  <Search size={13} />
                  <span>{routerLoading ? '检索中...' : '实时检索'}</span>
                </TextureButton>
                {routerResult ? (
                  <TextureButton variant="paper" size="md" onClick={() => setRouterResult(null)}>
                    收起
                  </TextureButton>
                ) : null}
              </div>

              <div className="nl-pills" style={{ marginTop: 8 }}>
                {ROUTER_EXAMPLES.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    className="pill-btn"
                    onClick={() => runLiveRoute(ex, routerSite)}
                  >
                    {ex}
                  </button>
                ))}
              </div>

              {routerResult ? (
                <div className="toolkit-route-results">
                  {routerResult.hits.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: 10 }}>
                      未检索到匹配项，可清空关键词浏览该站精选或切回「全部 6 站」。
                    </div>
                  ) : (
                    routerResult.hits.slice(0, 6).map((hit, i) => (
                      <div key={`${hit.ref}-${i}`} className="toolkit-route-hit atelier-hit-tile">
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                            <span className="badge badge-gold">{hit.site}</span>
                            <strong style={{ fontSize: 12.5 }}>{hit.title || hit.name}</strong>
                          </div>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => handleCopy(hit.install, '安装命令')}
                          >
                            <Copy size={11} />
                            复制
                          </button>
                        </div>
                        {hit.description ? (
                          <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                            {hit.description}
                          </div>
                        ) : null}
                      </div>
                    ))
                  )}
                </div>
              ) : null}
            </div>
          </TextureCard>
        </div>

        {/* Gliding Filter Bar */}
        <div className="atelier-filter-bar">
          <div className="atelier-seg-rail">
            <AnimatedBackground activeId={category} className="atelier-seg-pill">
              {(
                [
                  ['all', `全部 (${toolkits.length})`],
                  ['ui_site', `6 大 UI 设计站 (${uiSiteCount})`],
                  ['web_study', '官网实拍'],
                  ['render_3d', '3D 光追影棚'],
                  ['typography', '字体与图标'],
                  ['image_gpu', '棚拍生图与 GPU'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  data-id={id}
                  type="button"
                  className={`atelier-seg-btn ${category === id ? 'is-active' : ''}`}
                  onClick={() => setCategory(id)}
                >
                  {label}
                </button>
              ))}
            </AnimatedBackground>
          </div>

          <div className="atelier-seg-rail">
            <AnimatedBackground activeId={supportFilter} className="atelier-seg-pill">
              {(
                [
                  ['all', '全品类'],
                  ['ppt', '适用 PPT'],
                  ['design', '适用视觉设计'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  data-id={id}
                  type="button"
                  className={`atelier-seg-btn ${supportFilter === id ? 'is-active' : ''}`}
                  onClick={() => setSupportFilter(id)}
                >
                  {label}
                </button>
              ))}
            </AnimatedBackground>
          </div>
        </div>

        {/* Cult UI Double-Bezel Toolkit Cards */}
        <div className="toolkit-cards-grid">
          {filtered.map((tk, idx) => {
            const isBound = boundToolkitIds.has(tk.id);
            const curImgIdx = activePreviewIdx[tk.id] ?? 0;
            const mainPreview = tk.previewImages[curImgIdx] ?? tk.previewImages[0];

            return (
              <motion.div
                key={tk.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.22, delay: Math.min(idx * 0.03, 0.2), ease: [0.22, 1, 0.36, 1] }}
              >
                <TextureCard
                  variant={isBound ? 'active' : 'default'}
                  className="atelier-tk-card-wrap"
                  innerClassName="atelier-tk-card-inner"
                >
                  <Spotlight size={260} tone="warm" />

                  <div className="atelier-tk-stage-frame">
                    <div className="toolkit-preview-stage atelier-tk-stage">
                      {mainPreview ? (
                        <img
                          src={mediaUrl(mainPreview)}
                          alt={tk.name}
                          loading="lazy"
                          onClick={() => {
                            const items: LightboxItem[] = tk.previewImages.map((p, i) => ({
                              title: `${tk.name} · 预览 ${i + 1}/${tk.previewImages.length}`,
                              imagePath: p,
                            }));
                            onOpenLightbox(items, curImgIdx);
                          }}
                        />
                      ) : (
                        <div className="toolkit-preview-empty">{tk.name}</div>
                      )}
                      <div className="toolkit-preview-overlay-top">
                        <span className="atelier-glass-tag">{tk.badge}</span>
                        <span className={`hub-status-pill ${tk.status}`}>{tk.statusLabel}</span>
                      </div>
                      {mainPreview ? (
                        <button
                          type="button"
                          className="toolkit-preview-zoom-btn"
                          onClick={() => {
                            const items: LightboxItem[] = tk.previewImages.map((p, i) => ({
                              title: `${tk.name} · 预览 ${i + 1}/${tk.previewImages.length}`,
                              imagePath: p,
                            }));
                            onOpenLightbox(items, curImgIdx);
                          }}
                        >
                          <Eye size={12} />
                          大图 ({tk.previewImages.length})
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {tk.previewImages.length > 1 ? (
                    <div className="toolkit-thumb-strip atelier-thumb-strip">
                      {tk.previewImages.map((imgPath, i) => (
                        <button
                          key={imgPath}
                          type="button"
                          className={`toolkit-thumb-dot ${i === curImgIdx ? 'active' : ''}`}
                          onClick={() => setActivePreviewIdx((prev) => ({ ...prev, [tk.id]: i }))}
                        >
                          <img src={mediaUrl(imgPath)} alt={`${tk.name} ${i + 1}`} loading="lazy" />
                        </button>
                      ))}
                    </div>
                  ) : null}

                  <div className="toolkit-detail-body atelier-tk-body">
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <h3 className="toolkit-detail-title">{tk.name}</h3>
                      {tk.statsLabel ? (
                        <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)', flexShrink: 0 }}>
                          {tk.statsLabel}
                        </span>
                      ) : null}
                    </div>
                    <div className="toolkit-detail-tagline">{tk.tagline}</div>
                    <p className="toolkit-detail-desc">{tk.description}</p>

                    {tk.sampleComponents && tk.sampleComponents.length > 0 ? (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {tk.sampleComponents.map((comp) => (
                          <span key={comp} className="atelier-comp-chip mono">
                            {comp}
                          </span>
                        ))}
                      </div>
                    ) : null}

                    <ul className="toolkit-cap-list atelier-cap-clean">
                      {tk.capabilities.map((cap, i) => (
                        <li key={i}>{cap}</li>
                      ))}
                    </ul>

                    <div className="toolkit-detail-actions">
                      {tk.siteNamespace ? (
                        <TextureButton
                          variant="paper"
                          size="sm"
                          onClick={() => inspectSingleSite(tk.siteNamespace!)}
                        >
                          <Search size={12} />
                          <span>浏览组件</span>
                        </TextureButton>
                      ) : null}
                      {tk.siteUrl ? (
                        <a
                          href={tk.siteUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-sm"
                          style={{ textDecoration: 'none' }}
                        >
                          <ExternalLink size={12} />
                          官网
                        </a>
                      ) : null}
                      {canBindCurrent ? (
                        <button
                          type="button"
                          className={`btn btn-sm ${isBound ? 'btn-success' : 'btn-gold'}`}
                          disabled={togglingId === tk.id}
                          onClick={() => handleToggle(tk.id)}
                        >
                          <Check size={12} />
                          {isBound ? '已挂载' : '挂载当前单'}
                        </button>
                      ) : null}
                      <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                        {tk.supports.includes('ppt') ? (
                          <TextureButton
                            variant="ink"
                            size="sm"
                            onClick={() => onCreateWithToolkit(tk.id, 'ppt')}
                          >
                            <Presentation size={12} />
                            <span>建 PPT</span>
                          </TextureButton>
                        ) : null}
                        {tk.supports.includes('design') ? (
                          <TextureButton
                            variant="vermilion"
                            size="sm"
                            onClick={() => onCreateWithToolkit(tk.id, 'design')}
                          >
                            <Palette size={12} />
                            <span>建视觉单</span>
                          </TextureButton>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </TextureCard>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
