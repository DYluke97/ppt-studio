import React, { useMemo, useState } from 'react';
import { Check, ExternalLink, Eye, Plus, Sparkles, Wand2 } from 'lucide-react';
import type {
  OrderDetail,
  TemplateCatalogItem,
  TemplateCategory,
  TemplateMatchResult,
  TemplateSelection,
} from '@shared/types';
import { matchTemplatesApi, mediaUrl, openLocalFileApi } from '../api';
import type { LightboxItem } from './LightboxModal';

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
  '东方文化与教育主题宣纸杂志风，留白朱砂与衬线字',
  '高端黑金商业合作提案与 A 轮融资路演 BP',
  '生物医药与大健康临床研究汇报，洁净清透绿蓝',
  '政务国企年度总结，端庄红金与宋体标题',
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
    <div className="library-shell">
      {/* NL Matcher */}
      <div className="nl-matcher-box">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Wand2 size={16} style={{ color: 'var(--accent-gold)' }} />
              自然语言智能选模板引擎
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
              用大白话描述你的汇报行业、受众、色系、是否要动效或地图表格，系统自动匹配实战案例与风格配方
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
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={matching}
            onClick={() => runMatch()}
          >
            <Sparkles size={14} />
            {matching ? '分析中...' : '智能推荐模板'}
          </button>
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
                <div style={{ fontSize: 12, color: '#9dd1b0', fontWeight: 600 }}>
                  最佳全链路组合方案（主模板 + 皮肤 + 字体 + 美学构件）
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

      {/* Category Filter */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <div className="nav-tabs">
          {(
            [
              ['all', `全部 (${templates.length})`],
              [
                'custom_template',
                `自定义母版 (${templates.filter((t) => t.category === 'custom_template').length})`,
              ],
              ['style_preset', '8大高定商业皮肤'],
              ['component_kit', '美学组件库'],
              ['font_recipe', 'SIL OFL 字体配方'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`nav-tab ${category === id ? 'active' : ''}`}
              onClick={() => setCategory(id)}
            >
              {label}
            </button>
          ))}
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
                    style={{
                      width: '100%',
                      height: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--text-muted)',
                    }}
                  >
                    暂无预览图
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
                    <span style={{ color: '#9dd1b0' }}>命中理由：{reasons.join(' · ')}</span>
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
  );
};
