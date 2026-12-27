import React, { useMemo, useState } from 'react';
import { Check, ExternalLink, Eye, Plus, Search, SlidersHorizontal } from 'lucide-react';
import type {
  OrderDetail,
  TemplateCatalogItem,
  TemplateCategory,
  TemplateMatchResult,
  TemplateSelection,
} from '@shared/types';
import { matchTemplatesApi, mediaUrl, openLocalFileApi } from '../api';
import type { LightboxItem } from './LightboxModal';
import { AnimatedBackground } from './ui/AnimatedBackground';
import { TextureButton } from './ui/TextureButton';
import { TextureCard } from './ui/TextureCard';

interface TemplateLibraryViewProps {
  templates: TemplateCatalogItem[];
  currentOrder: OrderDetail | null;
  onBindTemplate: (selection: TemplateSelection) => Promise<void>;
  onCreateWithTemplate: (selection: TemplateSelection) => void;
  onOpenLightbox: (items: LightboxItem[], startIndex: number) => void;
  onNotifyToast?: (type: 'success' | 'error', msg: string) => void;
}

const EXAMPLE_PROMPTS = [
  'B2B 咨询管理汇报，纯白海军蓝结论先行图表风格',
  'AI 产品技术分享与研发架构复盘，瑞士国际主义点阵白底蓝青',
  '欧美建筑摄影品牌画册，博物馆留白与黑红斜切排印',
  '东方文化与教育主题宣纸杂志风，留白朱砂与衬线字',
  '原生 Morph 平滑切换暗黑极简圆盘发布会演说',
  '生物医药与大健康临床研究汇报，洁净清透绿蓝',
];

function toSelection(item: TemplateCatalogItem, nlQuery?: string): TemplateSelection {
  return {
    id: item.id,
    name: item.name,
    category: item.category,
    sourcePath: item.sourcePath,
    pptxPath: item.pptxPath,
    previewPath: item.previewImages[0],
    stylePresetId: item.recommendedStyleId,
    fontRecipeId: item.recommendedFontRecipeId,
    aestheticPackId: item.recommendedAestheticPackId,
    nlQuery: nlQuery?.trim() || undefined,
    summary: item.subtitle,
    palette: item.palette,
  };
}

export const TemplateLibraryView: React.FC<TemplateLibraryViewProps> = ({
  templates,
  currentOrder,
  onBindTemplate,
  onCreateWithTemplate,
  onOpenLightbox,
  onNotifyToast,
}) => {
  const [category, setCategory] = useState<'all' | TemplateCategory>('all');
  const [nlQuery, setNlQuery] = useState('');
  const [matchResult, setMatchResult] = useState<TemplateMatchResult | null>(null);
  const [matching, setMatching] = useState(false);

  const runMatch = async (qOverride?: string) => {
    const q = (qOverride ?? nlQuery).trim();
    if (!q) {
      setMatchResult(null);
      return;
    }
    if (qOverride !== undefined) setNlQuery(qOverride);
    setMatching(true);
    try {
      const res = await matchTemplatesApi(q);
      setMatchResult(res);
    } finally {
      setMatching(false);
    }
  };

  const displayList = useMemo(() => {
    if (matchResult) {
      return matchResult.matches
        .filter((m) => category === 'all' || m.item.category === category)
        .map((m) => ({
          item: m.item,
          matchPercent: m.matchPercent,
          reasons: m.reasons,
        }));
    }
    return templates
      .filter((t) => category === 'all' || t.category === category)
      .map((item) => ({
        item,
        matchPercent: undefined as number | undefined,
        reasons: [] as string[],
      }));
  }, [matchResult, templates, category]);

  const boundId = currentOrder?.templateSelection?.id;
  const canBindCurrent = Boolean(currentOrder && currentOrder.source === 'order');

  return (
    <div className="library-shell atelier-library-shell">
      <div className="atelier-library-inner">
      {/* NL Matcher */}
      <TextureCard variant="elevated" className="atelier-router-card">
      <div className="nl-matcher-box" style={{ border: 'none', background: 'transparent', padding: 0, margin: 0, boxShadow: 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, letterSpacing: '-0.01em' }}>
              <SlidersHorizontal size={15} style={{ color: 'var(--accent-ikb)' }} />
              按需求检索模板与视觉体系
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
              输入汇报行业、受众与色系偏好，直接匹配对应母版、皮肤规范与开源字体配方
            </div>
          </div>
          {matchResult ? (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setNlQuery('');
                setMatchResult(null);
              }}
            >
              清空筛选 · 看全库
            </button>
          ) : null}
        </div>

        <div className="nl-search-row">
          <input
            className="field-input"
            style={{ height: 38, fontSize: 13 }}
            value={nlQuery}
            onChange={(e) => setNlQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') runMatch();
            }}
            placeholder="例如：帮我选一个适合世界500强医疗业务汇报、带中国地图且纯静态去AI味的模板..."
          />
          <TextureButton
            variant="ink"
            size="lg"
            disabled={matching}
            onClick={() => runMatch()}
          >
            <Search size={14} />
            <span>{matching ? '检索中...' : '检索匹配方案'}</span>
          </TextureButton>
        </div>

        <div className="nl-pills">
          {EXAMPLE_PROMPTS.map((ex) => (
            <button
              key={ex}
              type="button"
              className="pill-btn"
              onClick={() => runMatch(ex)}
            >
              {ex}
            </button>
          ))}
        </div>

        {/* Recommended Combo Banner */}
        {matchResult?.recommendedCombo.selection ? (
          <div
            className="sub-card sub-card-highlight"
            style={{
              marginTop: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 280 }}>
              {matchResult.recommendedCombo.selection.previewPath ? (
                <img
                  src={mediaUrl(matchResult.recommendedCombo.selection.previewPath)}
                  alt={matchResult.recommendedCombo.selection.name}
                  style={{
                    width: 120,
                    aspectRatio: '16/9',
                    objectFit: 'cover',
                    borderRadius: 3,
                    border: '1px solid var(--border-strong)',
                  }}
                />
              ) : null}
              <div>
                <div style={{ fontSize: 12, color: 'var(--ink-success)', fontWeight: 600 }}>
                  推荐组合方案（主模板 + 视觉皮肤 + 字体 + 版式构件）
                </div>
                <div style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>
                  {matchResult.recommendedCombo.selection.name}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                  {matchResult.recommendedCombo.summaryText}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              {canBindCurrent ? (
                <button
                  type="button"
                  className="btn btn-success"
                  onClick={() => onBindTemplate(matchResult.recommendedCombo.selection!)}
                >
                  <Check size={13} />
                  应用到「{currentOrder!.topic}」
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onCreateWithTemplate(matchResult.recommendedCombo.selection!)}
              >
                <Plus size={13} />
                用此方案新建项目
              </button>
            </div>
          </div>
        ) : null}
      </div>
      </TextureCard>

      {/* Category Filter */}
      <div className="atelier-filter-bar" style={{ marginTop: 14, marginBottom: 14 }}>
        <div className="atelier-seg-rail">
          <AnimatedBackground activeId={category} className="atelier-seg-pill">
          {(
            [
              ['all', `全部 (${templates.length})`],
              [
                'curated_luxury',
                `高定设计精选 (${templates.filter((t) => t.category === 'curated_luxury').length})`,
              ],
              [
                'curated_motion',
                `动效精品 (${templates.filter((t) => t.category === 'curated_motion').length})`,
              ],
              [
                'custom_template',
                `自定义母版 (${templates.filter((t) => t.category === 'custom_template').length})`,
              ],
              ['style_preset', '8大高定皮肤'],
              ['component_kit', '美学组件库'],
              ['font_recipe', 'SIL OFL 字体'],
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

        {currentOrder ? (
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            当前工作项目：<strong style={{ color: 'var(--accent-gold)' }}>{currentOrder.topic}</strong>
          </div>
        ) : null}
      </div>

      {/* Cards Grid */}
      <div className="template-grid">
        {displayList.map(({ item, matchPercent, reasons }) => {
          const isBound = boundId === item.id;
          const preview = item.previewImages[0];
          const sel = toSelection(item, nlQuery);

          return (
            <div key={item.id} className={`template-card ${isBound ? 'bound' : ''}`}>
              <div
                className="template-cover"
                onClick={() => {
                  if (item.previewImages.length > 0) {
                    onOpenLightbox(
                      item.previewImages.map((img, i) => ({
                        title: `${item.name} · 预览 ${i + 1}`,
                        imagePath: img,
                        openPath: item.pptxPath,
                      })),
                      0,
                    );
                  }
                }}
              >
                {preview ? (
                  <img src={mediaUrl(preview)} alt={item.name} loading="lazy" />
                ) : (
                  <div
                    className="specimen-card"
                    style={{
                      background: item.palette[0]
                        ? `#${item.palette[0].replace(/^#/, '')}`
                        : 'var(--bg-elevated)',
                      color: item.palette[1]
                        ? `#${item.palette[1].replace(/^#/, '')}`
                        : 'var(--text-primary)',
                    }}
                  >
                    <div className="mono" style={{ fontSize: 10, opacity: 0.72, letterSpacing: '0.06em' }}>
                      {item.categoryLabel}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ fontSize: 30, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1 }}>
                        Aa
                      </span>
                      <span style={{ fontSize: 12.5, fontWeight: 600, opacity: 0.9, textAlign: 'right' }}>
                        {item.name.replace(/[（(].*?[）)]/g, '').trim()}
                      </span>
                    </div>
                    <div className="specimen-bars">
                      {(item.palette.length ? item.palette : ['#141413', '#1746A2', '#E4E2D9']).map((hx) => (
                        <span key={hx} style={{ background: `#${hx.replace(/^#/, '')}` }} />
                      ))}
                    </div>
                  </div>
                )}
                {matchPercent !== undefined ? (
                  <span className="template-score-tag">匹配 {matchPercent}%</span>
                ) : null}
              </div>

              <div className="template-body">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span className="badge badge-gold">{item.categoryLabel}</span>
                  {item.hasMotion ? (
                    <span className="badge badge-stage">
                      {item.morphCount ? `${item.morphCount} Morph` : `${item.animCount || '多'} 动画`}
                    </span>
                  ) : (
                    <span className="badge badge-done">纯静态轻量化</span>
                  )}
                </div>

                <div style={{ fontWeight: 600, fontSize: 13.5 }}>{item.name}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>{item.subtitle}</div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                  {reasons.length > 0 ? (
                    <span style={{ color: 'var(--ink-success)', fontWeight: 500 }}>命中理由：{reasons.join(' · ')}</span>
                  ) : (
                    item.summary
                  )}
                </div>

                <div className="swatch-row">
                  {item.palette.map((hx) => (
                    <span
                      key={hx}
                      className="swatch-dot"
                      title={`#${hx}`}
                      style={{ background: `#${hx.replace(/^#/, '')}` }}
                    />
                  ))}
                  <span style={{ fontSize: 10.5, color: 'var(--text-muted)', marginLeft: 4 }}>
                    {item.industries.slice(0, 3).join(' · ')}
                  </span>
                </div>

                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 'auto', paddingTop: 6 }}>
                  {item.previewImages.length > 0 ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        onOpenLightbox(
                          item.previewImages.map((img, i) => ({
                            title: `${item.name} · 预览 ${i + 1}`,
                            imagePath: img,
                            openPath: item.pptxPath,
                          })),
                          0,
                        )
                      }
                    >
                      <Eye size={11} />
                      看图 ({item.previewImages.length})
                    </button>
                  ) : null}

                  {item.pptxPath ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        try {
                          await openLocalFileApi(item.pptxPath!, 'onlyoffice');
                          onNotifyToast?.('success', `已触发 ONLYOFFICE 打开「${item.name}」`);
                        } catch (e) {
                          onNotifyToast?.('error', (e as Error).message);
                        }
                      }}
                    >
                      <ExternalLink size={11} />
                      打开模板
                    </button>
                  ) : null}

                  {canBindCurrent ? (
                    <button
                      type="button"
                      className={`btn btn-sm ${isBound ? 'btn-success' : 'btn-gold'}`}
                      onClick={() => onBindTemplate(sel)}
                    >
                      {isBound ? '✓ 已绑定' : '用到当前单'}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => onCreateWithTemplate(sel)}
                  >
                    新建单
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      </div>
    </div>
  );
};
