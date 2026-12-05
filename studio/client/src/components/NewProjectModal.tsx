import React, { useRef, useState } from 'react';
import { FolderSearch, Search, Upload, X } from 'lucide-react';
import {
  DEFAULT_ORDER_RULES,
  RUNNER_MODE_OPTIONS,
  STUDIO_EFFORT_OPTIONS,
  STUDIO_MODEL_OPTIONS,
  type OrderRules,
  type RunnerMode,
  type TemplateCatalogItem,
  type TemplateMatchItem,
  type TemplateSelection,
} from '@shared/types';
import { createOrderApi, matchTemplatesApi, mediaUrl } from '../api';
import { TemplatePickerModal } from './TemplatePickerModal';
import type { LightboxItem } from './LightboxModal';

interface NewProjectModalProps {
  templates: TemplateCatalogItem[];
  initialTemplate?: TemplateSelection | null;
  activeCount: number;
  maxRecommended: number;
  onClose: () => void;
  onCreated: (slug: string) => void;
  onOpenLightbox?: (items: LightboxItem[], startIndex: number) => void;
}

function sanitizeFolderPart(raw: string): string {
  return raw
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^[ ._-]+|[ ._-]+$/g, '');
}

function previewProjectFolderName(client: string, topic: string): string {
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const c = sanitizeFolderPart(client);
  const t = sanitizeFolderPart(topic);
  let combined = '';
  if (c && t) {
    combined = t === c || t.startsWith(`${c}-`) || t.startsWith(`${c}_`) ? t : `${c}-${t}`;
  } else {
    combined = c || t || '客户-PPT项目';
  }
  if (combined.length > 52) {
    combined = combined.slice(0, 52).replace(/[ ._-]+$/g, '');
  }
  return `${today}_${combined}`;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  templates,
  initialTemplate,
  activeCount,
  maxRecommended,
  onClose,
  onCreated,
  onOpenLightbox,
}) => {
  const [client, setClient] = useState('');
  const [topic, setTopic] = useState('');
  const [tier, setTier] = useState<'fast' | 'premium'>('premium');
  const [model, setModel] = useState('');
  const [effort, setEffort] = useState('');
  const [brief, setBrief] = useState('');
  const [nlQuery, setNlQuery] = useState(initialTemplate?.nlQuery || '');
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateSelection | null>(
    initialTemplate ?? null,
  );
  const [showPickerModal, setShowPickerModal] = useState(false);
  const [nlSuggestions, setNlSuggestions] = useState<TemplateMatchItem[]>([]);
  const [matching, setMatching] = useState(false);

  const [runnerMode, setRunnerMode] = useState<RunnerMode>('manual');
  const [autoLaunch, setAutoLaunch] = useState(true);
  const [forceCreate, setForceCreate] = useState(false);
  const [rules, setRules] = useState<OrderRules>({ ...DEFAULT_ORDER_RULES });
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const folderPreview = previewProjectFolderName(client, topic);

  const runNlMatch = async () => {
    const q = nlQuery.trim() || brief.trim() || topic.trim();
    if (!q) return;
    setMatching(true);
    try {
      const res = await matchTemplatesApi(q);
      setNlSuggestions(res.matches.slice(0, 3));
      if (res.recommendedCombo.selection) {
        setSelectedTemplate({
          ...res.recommendedCombo.selection,
          nlQuery: q,
        });
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setMatching(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!client.trim() || !topic.trim()) {
      setErr('请填写客户/品牌简称和 PPT 主题');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const fd = new FormData();
      fd.append('client', client.trim());
      fd.append('topic', topic.trim());
      fd.append('brief', brief.trim());
      fd.append('tier', tier);
      if (model) fd.append('model', model);
      if (effort) fd.append('effort', effort);
      fd.append('runnerMode', runnerMode);
      fd.append('autoLaunch', String(autoLaunch));
      fd.append('force', String(forceCreate || activeCount >= maxRecommended));
      fd.append('rules', JSON.stringify(rules));
      if (selectedTemplate) {
        fd.append('style', selectedTemplate.name);
        fd.append('templateSelection', JSON.stringify(selectedTemplate));
      }
      for (const f of files) {
        fd.append('files', f, f.name);
      }
      const res = await createOrderApi(fd);
      onCreated(res.order.slug);
      onClose();
    } catch (error) {
      setErr((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const addPickedFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...files];
    for (let i = 0; i < list.length; i += 1) {
      const f = list.item(i);
      if (f && !next.some((x) => x.name === f.name && x.size === f.size)) {
        next.push(f);
      }
    }
    setFiles(next);
  };

  return (
    <>
      <div className="modal-backdrop" onClick={onClose}>
        <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div className="modal-header">
          <div>
            <span className="modal-title">新建 PPT 项目并开启独立制作窗口</span>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
              每个项目都会隔离在独立文件夹和独立窗口里制作，不会跟其他项目混在一起
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div className="equal-grid">
          <div className="field-group">
            <label className="field-label">客户 / 机构简称 *</label>
            <input
              className="field-input"
              value={client}
              onChange={(e) => setClient(e.target.value)}
              placeholder="例如：Acme Cloud / 研发架构组 / 品牌市场部"
            />
          </div>
          <div className="field-group">
            <label className="field-label">PPT 主题 *</label>
            <input
              className="field-input"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="例如：年度工作增长计划汇报（12页）"
            />
          </div>
        </div>

        <div className="equal-grid">
          <div className="field-group">
            <label className="field-label">项目目录（自动与 projects/ 统一格式，全程直存不产生副本）</label>
            <div
              className="field-input"
              style={{
                display: 'flex',
                alignItems: 'center',
                color: 'var(--text-secondary)',
                background: 'var(--bg-canvas)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={`projects/${folderPreview}`}
            >
              projects/{folderPreview}
            </div>
          </div>
          <div className="field-group">
            <label className="field-label">制作档位</label>
            <select
              className="field-select"
              value={tier}
              onChange={(e) => setTier(e.target.value as 'fast' | 'premium')}
            >
              <option value="premium">标准精制流（推荐：Neon High 定骨架与样稿 → Hydrogen High 量产全本）</option>
              <option value="fast">极速快单流（全程 Hydrogen High 极速出稿）</option>
            </select>
          </div>
        </div>

        <div className="equal-grid">
          <div className="field-group">
            <label className="field-label">指定模型（可选 · 默认按阶段路由）</label>
            <select
              className="field-select"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            >
              {STUDIO_MODEL_OPTIONS.map((opt) => (
                <option key={opt.value || 'auto'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label">思考强度（可选 · 指定具体模型后生效）</label>
            <select
              className="field-select"
              value={effort}
              disabled={!model}
              onChange={(e) => setEffort(e.target.value)}
            >
              {STUDIO_EFFORT_OPTIONS.map((opt) => (
                <option key={opt.value || 'auto'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Natural Language Template Selector */}
        <div className="sub-card" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <label className="field-label" style={{ color: 'var(--accent-gold)' }}>
              自然语言选模板 / 风格匹配（支持用大白话描述行业、配色、是否要动效）
            </label>
          </div>
          <div className="nl-search-row">
            <input
              className="field-input"
              value={nlQuery}
              onChange={(e) => setNlQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  runNlMatch();
                }
              }}
              placeholder="例如：世界500强医疗区域汇报，需要深蓝图表和地图 / 中国风手绘工笔声乐说课"
            />
            <button
              type="button"
              className="btn"
              onClick={() => setShowPickerModal(true)}
            >
              <FolderSearch size={13} />
              浏览模板库 ({templates.length})
            </button>
            <button
              type="button"
              className="btn btn-gold"
              disabled={matching}
              onClick={runNlMatch}
            >
              <Search size={13} />
              {matching ? '检索中...' : '按需求匹配'}
            </button>
          </div>

          {selectedTemplate ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                marginTop: 10,
                padding: '9px 11px',
                border: '1px solid var(--border-accent)',
                borderRadius: 5,
                background: 'var(--bg-accent)',
              }}
            >
              {selectedTemplate.previewPath ? (
                <img
                  src={mediaUrl(selectedTemplate.previewPath)}
                  alt={selectedTemplate.name}
                  style={{ width: 88, height: 50, objectFit: 'cover', borderRadius: 3 }}
                />
              ) : null}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--ink-accent)' }}>
                  已选定：{selectedTemplate.name}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  {selectedTemplate.summary}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSelectedTemplate(null)}
              >
                清除
              </button>
            </div>
          ) : null}

          {nlSuggestions.length > 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginTop: 9 }}>
              {nlSuggestions.map(({ item, matchPercent, reasons }) => {
                const isBound = selectedTemplate?.id === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() =>
                      setSelectedTemplate({
                        id: item.id,
                        name: item.name,
                        category: item.category,
                        sourcePath: item.sourcePath,
                        pptxPath: item.pptxPath,
                        previewPath: item.previewImages[0],
                        stylePresetId: item.recommendedStyleId,
                        fontRecipeId: item.recommendedFontRecipeId,
                        aestheticPackId: item.recommendedAestheticPackId,
                        nlQuery: nlQuery.trim() || undefined,
                        summary: item.subtitle,
                        palette: item.palette,
                      })
                    }
                    style={{
                      border: `1px solid ${isBound ? 'var(--accent-gold)' : 'var(--border-hairline)'}`,
                      borderRadius: 4,
                      background: 'var(--bg-panel)',
                      padding: 6,
                      cursor: 'pointer',
                    }}
                  >
                    {item.previewImages[0] ? (
                      <img
                        src={mediaUrl(item.previewImages[0])}
                        alt={item.name}
                        style={{ width: '100%', aspectRatio: '16/9', objectFit: 'cover', borderRadius: 2 }}
                      />
                    ) : null}
                    <div style={{ fontSize: 11.5, fontWeight: 600, marginTop: 4 }}>{item.name}</div>
                    <div style={{ fontSize: 10.5, color: 'var(--accent-gold)' }}>
                      匹配度 {matchPercent}% · {reasons[0]}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        {/* User Brief */}
        <div className="field-group">
          <label className="field-label">用户需求描述区（跟对话框一样自然描述页数、结构、特殊要求、禁用词汇）</label>
          <textarea
            className="field-textarea"
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            placeholder="写明：汇报对象、预计页数、哪些数据必须保留原数字、哪些页面延续参考模板风格、需要避免哪些表述..."
          />
        </div>

        {/* Upload Dropzone */}
        <div className="field-group">
          <label className="field-label">首期客户素材（直接放入「00_客户原稿/」，支持 Word / PPTX / Excel / 图片 / PDF）</label>
          <div
            className={`dropzone ${dragging ? 'dragging' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addPickedFiles(e.dataTransfer.files);
            }}
          >
            <Upload size={16} style={{ color: 'var(--accent-gold)', marginBottom: 4 }} />
            <div style={{ fontSize: 12 }}>点击选择文件或直接把素材拖拽到这里（支持多选）</div>
            {files.length > 0 ? (
              <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
                {files.map((f) => (
                  <span key={f.name + f.size} className="badge badge-gold">
                    {f.name}
                  </span>
                ))}
              </div>
            ) : null}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              hidden
              onChange={(e) => addPickedFiles(e.target.files)}
            />
          </div>
        </div>

        {/* Iron Rules */}
        <div className="field-group">
          <label className="field-label">默认制作铁律（自动同步约束新窗口）</label>
          <div className="rule-grid">
            {(
              [
                ['no_speaker_notes', '备注栏留空不写'],
                ['pure_chinese', '纯中文无英文尾巴'],
                ['flat_copy', '扁平大白话（禁总分套话）'],
                ['no_duplication', '同语义不重复复读'],
                ['no_red_squiggles', '零拼写红线'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`rule-toggle ${rules[k] ? 'on' : ''}`}
                onClick={() => setRules((prev) => ({ ...prev, [k]: !prev[k] }))}
              >
                {rules[k] ? '✓' : '○'} {label}
              </button>
            ))}
          </div>
        </div>

        {/* Pluggable Runner Adapter Selector */}
        <div className="sub-card" style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <label className="field-label" style={{ marginBottom: 0 }}>
              Agent 执行引擎（Pluggable Runner Adapter）
            </label>
            <select
              className="field-input"
              style={{ maxWidth: 360, height: 32, fontSize: 12 }}
              value={runnerMode}
              onChange={(e) => setRunnerMode(e.target.value as RunnerMode)}
            >
              {RUNNER_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
            {RUNNER_MODE_OPTIONS.find((o) => o.value === runnerMode)?.hint}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoLaunch}
                onChange={(e) => setAutoLaunch(e.target.checked)}
              />
              创建后立即触发当前 Runner（刷新 HANDOFF.md / 生成骨架）
            </label>
            {activeCount >= maxRecommended ? (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ink-warn)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={forceCreate}
                  onChange={(e) => setForceCreate(e.target.checked)}
                />
                当前已有 {activeCount} 个活跃项目，继续新建
              </label>
            ) : null}
          </div>
        </div>

        {err ? (
          <div style={{ color: 'var(--ink-danger)', fontSize: 12, marginBottom: 10 }}>{err}</div>
        ) : null}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn btn-primary btn-lg" disabled={busy}>
            {busy ? '正在创建项目工作区...' : '创建项目并开始'}
          </button>
        </div>
      </form>
      </div>
      {showPickerModal ? (
        <TemplatePickerModal
          templates={templates}
          selectedId={selectedTemplate?.id}
          onSelect={(sel) => {
            setSelectedTemplate(sel);
            setShowPickerModal(false);
          }}
          onClose={() => setShowPickerModal(false)}
          onOpenLightbox={onOpenLightbox}
        />
      ) : null}
    </>
  );
};
