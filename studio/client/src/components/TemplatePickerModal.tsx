import React, { useMemo, useState } from 'react';
import { Check, Eye, Search, X } from 'lucide-react';
import type {
  TemplateCatalogItem,
  TemplateCategory,
  TemplateSelection,
} from '@shared/types';
import { mediaUrl } from '../api';
import type { LightboxItem } from './LightboxModal';

interface TemplatePickerModalProps {
  templates: TemplateCatalogItem[];
  selectedId?: string | null;
  onSelect: (selection: TemplateSelection) => void;
  onClose: () => void;
  onOpenLightbox?: (items: LightboxItem[], startIndex: number) => void;
}

function itemToSelection(item: TemplateCatalogItem): TemplateSelection {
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
    summary: item.subtitle,
    palette: item.palette,
  };
}

export const TemplatePickerModal: React.FC<TemplatePickerModalProps> = ({
  templates,
  selectedId,
  onSelect,
  onClose,
  onOpenLightbox,
}) => {
  const [category, setCategory] = useState<'all' | TemplateCategory>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return templates.filter((t) => {
      if (category !== 'all' && t.category !== category) return false;
      if (!q) return true;
      const hay = [
        t.name,
        t.subtitle,
        t.summary,
        ...t.industries,
        ...t.tones,
        ...t.tags,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [templates, category, query]);

  return (
    <div className="modal-backdrop modal-backdrop-top" onClick={onClose}>
      <div className="modal-card picker-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header" style={{ flexShrink: 0 }}>
          <div>
            <span className="modal-title">选择参考模板 / 视觉风格</span>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
              点击卡片右下角「选中此模板」直接带入项目，共收录 {templates.length} 套真实可用模板与风格配方
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div className="picker-toolbar">
          <div className="nav-tabs" style={{ flexWrap: 'wrap' }}>
            {(
              [
                ['all', `全部 (${templates.length})`],
                [
                  'curated_luxury',
                  `高定设计 (${templates.filter((t) => t.category === 'curated_luxury').length})`,
                ],
                [
                  'curated_motion',
                  `动效精品 (${templates.filter((t) => t.category === 'curated_motion').length})`,
                ],
                [
                  'custom_template',
                  `自定义 (${templates.filter((t) => t.category === 'custom_template').length})`,
                ],
                ['style_preset', '商业皮肤 (8)'],
                ['component_kit', '美学组件'],
                ['font_recipe', '字体配方'],
              ] as const
            ).map(([cat, label]) => (
              <button
                key={cat}
                type="button"
                className={`nav-tab ${category === cat ? 'active' : ''}`}
                onClick={() => setCategory(cat)}
              >
                {label}
              </button>
            ))}
          </div>

          <div style={{ position: 'relative', minWidth: 230 }}>
            <Search
              size={13}
              style={{
                position: 'absolute',
                left: 9,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              className="field-input"
              style={{ paddingLeft: 28, height: 30, fontSize: 12 }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="筛选关键词：医疗 / AI / 国风 / 融资..."
            />
          </div>
        </div>

        <div className="picker-scroll-body">
          {filtered.length === 0 ? (
            <div className="picker-empty">
              <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
                未找到匹配的模板或风格方案
              </div>
              <div style={{ fontSize: 12 }}>
                尝试更换关键词（如：医疗 / AI / 国风 / 融资）或切换全部分类
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setQuery('');
                  setCategory('all');
                }}
              >
                清空筛选条件
              </button>
            </div>
          ) : (
            <div className="picker-grid">
          {filtered.map((item) => {
            const isBound = item.id === selectedId;
            const preview = item.previewImages[0];
            return (
              <div
                key={item.id}
                className={`template-card ${isBound ? 'bound' : ''}`}
              >
                <div
                  className="template-cover"
                  onClick={() => {
                    if (onOpenLightbox && item.previewImages.length > 0) {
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
                      <div className="mono" style={{ fontSize: 10, opacity: 0.72 }}>
                        {item.categoryLabel}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                        <span style={{ fontSize: 28, fontWeight: 700, letterSpacing: '-0.03em', lineHeight: 1 }}>
                          Aa
                        </span>
                        <span style={{ fontSize: 12, fontWeight: 600, opacity: 0.9, textAlign: 'right' }}>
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
                  {isBound ? (
                    <span className="template-score-tag">当前已选</span>
                  ) : null}
                </div>

                <div className="template-body">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span className="badge badge-gold">{item.categoryLabel}</span>
                    {item.hasMotion ? (
                      <span className="badge badge-stage">含动效</span>
                    ) : (
                      <span className="badge badge-done">纯静态</span>
                    )}
                  </div>

                  <div style={{ fontWeight: 600, fontSize: 12.5 }}>{item.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{item.subtitle}</div>

                  <div className="swatch-row">
                    {item.palette.map((hx) => (
                      <span
                        key={hx}
                        className="swatch-dot"
                        title={`#${hx}`}
                        style={{ background: `#${hx.replace(/^#/, '')}` }}
                      />
                    ))}
                  </div>

                  <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 6 }}>
                    {onOpenLightbox && item.previewImages.length > 0 ? (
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
                        看图
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className={`btn btn-sm ${isBound ? 'btn-success' : 'btn-primary'}`}
                      style={{ flex: 1 }}
                      onClick={() => {
                        onSelect(itemToSelection(item));
                        onClose();
                      }}
                    >
                      <Check size={12} />
                      {isBound ? '保持当前选中' : '选中此模板'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
