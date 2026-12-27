import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ExternalLink, FolderSearch, Search, Upload, Wrench, X } from 'lucide-react';
import {
  DEFAULT_ORDER_RULES,
  DESIGN_CATEGORIES,
  DESIGN_CATEGORY_SPECS,
  isEffortAllowedForModel,
  resolveEffortOnModelChange,
  RUNNER_MODE_OPTIONS,
  STUDIO_EFFORT_OPTIONS,
  STUDIO_MODEL_OPTIONS,
  type OrderRules,
  type ProjectType,
  type RunnerMode,
  type TemplateCatalogItem,
  type TemplateMatchItem,
  type TemplateSelection,
  type ToolkitItem,
} from '@shared/types';
import { createOrderApi, matchTemplatesApi, mediaUrl } from '../api';
import type { LightboxItem } from './LightboxModal';
import { TemplatePickerModal } from './TemplatePickerModal';
import { TextureButton } from './ui/TextureButton';
import { TextureCard } from './ui/TextureCard';

interface NewProjectModalProps {
  projectType?: ProjectType;
  templates: TemplateCatalogItem[];
  toolkits?: ToolkitItem[];
  initialTemplate?: TemplateSelection | null;
  initialToolkits?: string[];
  activeCount: number;
  maxRecommended: number;
  mode?: 'modal' | 'inline';
  onClose?: () => void;
  onCreated: (slug: string, projectType: ProjectType) => void;
  onOpenLightbox?: (items: LightboxItem[], startIndex: number) => void;
  onJumpToToolkits?: () => void;
}

function sanitizeFolderPart(raw: string): string {
  return raw
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[ ._-]+|[ ._-]+$/g, '');
}

function previewProjectFolderName(client: string, topic: string, isDesign = false): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const c = sanitizeFolderPart(client);
  const t = sanitizeFolderPart(topic);
  let combined = '';
  if (c && t) {
    combined = t === c || t.startsWith(`${c}-`) || t.startsWith(`${c}_`) ? t : `${c}-${t}`;
  } else {
    combined = c || t || (isDesign ? '品牌-视觉设计' : '项目-演示文稿');
  }
  return `${y}-${m}-${d}_${combined.slice(0, 52).replace(/[ ._-]+$/g, '')}`;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({
  projectType = 'ppt',
  templates,
  toolkits = [],
  initialTemplate,
  initialToolkits = [],
  activeCount,
  maxRecommended,
  mode = 'modal',
  onClose,
  onCreated,
  onOpenLightbox,
  onJumpToToolkits,
}) => {
  const isDesign = projectType === 'design';
  const [client, setClient] = useState('');
  const [topic, setTopic] = useState('');
  const [designCategory, setDesignCategory] = useState<string>(DESIGN_CATEGORIES[0]);
  const [designSpec, setDesignSpec] = useState<string>(DESIGN_CATEGORY_SPECS[DESIGN_CATEGORIES[0]] || '');
  const [selectedToolkits, setSelectedToolkits] = useState<string[]>(initialToolkits);
  const [runnerMode, setRunnerMode] = useState<RunnerMode>('manual');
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

  const [autoLaunch, setAutoLaunch] = useState(true);
  const [forceCreate, setForceCreate] = useState(false);
  const [rules, setRules] = useState<OrderRules>({ ...DEFAULT_ORDER_RULES });
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (initialTemplate !== undefined) {
      setSelectedTemplate(initialTemplate ?? null);
      if (initialTemplate?.nlQuery) setNlQuery(initialTemplate.nlQuery);
    }
  }, [initialTemplate]);

  useEffect(() => {
    if (initialToolkits && initialToolkits.length > 0) {
      setSelectedToolkits(initialToolkits);
    }
  }, [initialToolkits]);

  const toggleToolkit = (id: string) => {
    setSelectedToolkits((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const folderPreview = previewProjectFolderName(client, topic, isDesign);
  const storageRootPrefix = isDesign ? 'design_projects' : 'projects';
  const isInline = mode === 'inline';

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
      setErr(isDesign ? '请填写客户/品牌简称和视觉设计主题' : '请填写客户/机构简称和 PPT 主题');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      const fd = new FormData();
      fd.append('projectType', projectType);
      if (isDesign) {
        fd.append('designCategory', designCategory);
        fd.append('designSpec', designSpec.trim());
      }
      if (selectedToolkits.length > 0) {
        fd.append('selectedToolkits', JSON.stringify(selectedToolkits));
      }
      fd.append('client', client.trim());
      fd.append('topic', topic.trim());
      fd.append('brief', brief.trim());
      fd.append('runnerMode', runnerMode);
      if (model) fd.append('model', model);
      if (effort) fd.append('effort', effort);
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
      setClient('');
      setTopic('');
      setBrief('');
      setFiles([]);
      onCreated(res.order.slug, projectType);
      if (onClose) onClose();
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

  const formContent = (
    <>
      {isInline ? (
        <div className="create-canvas-head">
          <div>
            <div className="create-canvas-kicker">
              {isDesign ? '00 / NEW VISUAL DESIGN · SKIP SKELETON' : '00 / NEW PRESENTATION'}
            </div>
            <h1 className="create-canvas-title">
              {isDesign ? '新建视觉设计项目' : '新建演示项目'}
            </h1>
            <div className="create-canvas-sub">
              {isDesign
                ? '直接填写视觉需求、品类规格、拖入素材并按需勾选高审美工具包——跳过页面骨架撰写，直出视觉样稿。'
                : '输入客户与主题、挑选参考风格并挂载高审美工具包，系统将在独立目录中按 6 步流程推进制作。'}
            </div>
          </div>
          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {storageRootPrefix}/{folderPreview}
          </span>
        </div>
      ) : (
        <div className="modal-header">
          <div>
            <span className="modal-title">{isDesign ? '新建视觉设计项目' : '新建 PPT 项目'}</span>
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
              每个项目在独立目录（{storageRootPrefix}/）内制作与归档，互不干扰
            </div>
          </div>
          {onClose ? (
            <button type="button" className="btn btn-sm" onClick={onClose}>
              <X size={14} />
            </button>
          ) : null}
        </div>
      )}

      {/* 1. Core Identity */}
      <div className="equal-grid">
        <div className="field-group">
          <label className="field-label">客户 / 品牌简称 *</label>
          <input
            className="field-input"
            value={client}
            onChange={(e) => setClient(e.target.value)}
            placeholder={isDesign ? '例如：星云茶饮 / 峰会组委会 / 某某新消费品牌' : '例如：星云科技 / 咨询项目组 / 高校教研室'}
          />
        </div>
        <div className="field-group">
          <label className="field-label">{isDesign ? '视觉设计主题 *' : 'PPT 主题 *'}</label>
          <input
            className="field-input"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder={isDesign ? '例如：春季新品发布主视觉海报 / 舞台两侧KT展板' : '例如：年度产品增长计划汇报（12页）'}
          />
        </div>
      </div>

      {/* 1.5 Visual Design Category & Physical Spec (Design Mode Only) */}
      {isDesign ? (
        <div className="sub-card" style={{ marginBottom: 14, borderColor: 'rgba(185, 59, 26, 0.25)', background: '#fdfaf8' }}>
          <label className="field-label" style={{ color: '#9f2f12', marginBottom: 8 }}>
            视觉设计品类与物理 / 印刷规格
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {DESIGN_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`pill-btn ${designCategory === cat ? 'active-design' : ''}`}
                onClick={() => {
                  setDesignCategory(cat);
                  setDesignSpec(DESIGN_CATEGORY_SPECS[cat] || '');
                }}
              >
                {cat}
              </button>
            ))}
          </div>
          <input
            className="field-input"
            value={designSpec}
            onChange={(e) => setDesignSpec(e.target.value)}
            placeholder="例如：尺寸 120×240cm，CMYK 300DPI，+3mm 出血，覆防反光哑膜，左右严格镜像对称..."
          />
        </div>
      ) : null}

      {/* 1.8 High-Craft Toolkits Selector (Both PPT & Visual Design) */}
      {toolkits.length > 0 ? (
        <div className="sub-card" style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
            <label className="field-label" style={{ color: 'var(--text-primary)', margin: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Wrench size={13} style={{ color: 'var(--accent-ikb)' }} />
              按需挂载高审美工具包（已选 {selectedToolkits.length} 项 · 自动写入 HANDOFF.md）
            </label>
            {onJumpToToolkits ? (
              <button type="button" className="btn btn-sm" onClick={onJumpToToolkits}>
                <ExternalLink size={11} />
                查看工具包功能与效果预览
              </button>
            ) : null}
          </div>
          <div className="toolkit-picker-grid">
            {toolkits.map((tk) => {
              const checked = selectedToolkits.includes(tk.id);
              return (
                <button
                  key={tk.id}
                  type="button"
                  className={`toolkit-pick-chip ${checked ? 'selected' : ''}`}
                  onClick={() => toggleToolkit(tk.id)}
                >
                  <div className="toolkit-pick-thumb">
                    {tk.previewImages[0] ? (
                      <img src={mediaUrl(tk.previewImages[0])} alt={tk.name} loading="lazy" />
                    ) : (
                      <span>{tk.badge.slice(0, 4)}</span>
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                    <div className="toolkit-pick-name">{tk.name}</div>
                    <div className="toolkit-pick-tag">{tk.tagline}</div>
                  </div>
                  <span className={`toolkit-pick-check ${checked ? 'on' : ''}`}>
                    {checked ? <Check size={11} /> : '+'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* 2. Template & Style Matcher */}
      <div className="sub-card" style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
          <label className="field-label" style={{ color: 'var(--ink-accent)', margin: 0 }}>
            参考模板与视觉体系（可选）
          </label>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            共收录 {templates.length} 套模板与皮肤规范
          </span>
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
            placeholder="描述行业、色调或版式偏好，如：瑞士精密蓝白科技汇报 / 新中式宣纸留白"
          />
          <button
            type="button"
            className="btn"
            onClick={() => setShowPickerModal(true)}
          >
            <FolderSearch size={13} />
            浏览模板库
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
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
            {nlSuggestions.map(({ item, matchPercent }) => (
              <button
                key={item.id}
                type="button"
                className="pill-btn"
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
                    nlQuery: nlQuery.trim(),
                    summary: item.subtitle,
                    palette: item.palette,
                  })
                }
              >
                {item.name} ({matchPercent}%)
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* 3. Brief */}
      <div className="field-group">
        <label className="field-label">
          {isDesign
            ? '视觉设计需求说明（文案、色调情绪、必带 Logo/二维码、避坑点）'
            : '需求说明（汇报对象、预计页数、保留口径与禁用要求）'}
        </label>
        <textarea
          className="field-textarea"
          style={{ minHeight: isInline ? 116 : 96 }}
          value={brief}
          onChange={(e) => setBrief(e.target.value)}
          placeholder={
            isDesign
              ? '写明主标文案、副文/参数信息、使用场景（线上/礼堂印刷/户外车贴）、必须保留的官方品牌标与风格忌讳...'
              : '写明汇报对象、目标页数、哪些核心数据必须原样保留、重点突出哪些章节...'
          }
        />
      </div>

      {/* 4. Raw Material Upload */}
      <div className="field-group">
        <label className="field-label">原始素材（Word / PPTX / Excel / PDF / 图片，直接存入 00_客户原稿/）</label>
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
          <Upload size={17} style={{ color: 'var(--accent-ikb)', marginBottom: 4 }} />
          <div style={{ fontSize: 12.5, color: 'var(--text-primary)', fontWeight: 500 }}>
            点击选择文件或直接拖拽至此（支持多选）
          </div>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => addPickedFiles(e.target.files)}
          />
        </div>
        {files.length > 0 ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {files.map((f, idx) => (
              <span key={`${f.name}-${idx}`} className="badge badge-gold">
                {f.name} ({(f.size / 1024).toFixed(0)} KB)
                <button
                  type="button"
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: '0 2px',
                    color: 'inherit',
                  }}
                  onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {/* 5. Quality Iron Rules */}
      <div className="field-group">
        <label className="field-label">默认质量规范</label>
        <div className="rule-grid">
          {(
            [
              ['no_header_chrome', '禁主标副标题 / 禁页码签 / 禁左上角章节标'],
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

      {/* 6. Collapsible Advanced Runner & Model Settings (OSS Pluggable Runners) */}
      <details className="studio-drawer">
        <summary>
          <span>高级设置（执行引擎 Runner · 模型路由 · 目标目录）</span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 400, color: 'var(--text-muted)' }}>
            {runnerMode}
            {model ? ` · ${model}` : ' · 默认模型'}
            <ChevronDown size={13} />
          </span>
        </summary>
        <div className="studio-drawer-body">
          <div className="equal-grid">
            <div className="field-group">
              <label className="field-label">执行引擎（Pluggable Runner Adapter）</label>
              <select
                className="field-select"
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
            <div className="field-group">
              <label className="field-label">指定模型（可选 · 默认随 Runner 配置）</label>
              <select
                className="field-select"
                value={model}
                onChange={(e) => {
                  const next = e.target.value;
                  setModel(next);
                  setEffort((prev) => resolveEffortOnModelChange(next, prev));
                }}
              >
                {STUDIO_MODEL_OPTIONS.map((opt) => (
                  <option key={opt.value || 'auto'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="equal-grid">
            <div className="field-group" style={{ marginBottom: 10 }}>
              <label className="field-label">思考强度（指定具体模型后生效）</label>
              <select
                className="field-select"
                value={effort}
                disabled={!model}
                onChange={(e) => setEffort(e.target.value)}
              >
                {STUDIO_EFFORT_OPTIONS.map((opt) => (
                  <option
                    key={opt.value || 'auto'}
                    value={opt.value}
                    disabled={!isEffortAllowedForModel(model, opt.value)}
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field-group" style={{ marginBottom: 10 }}>
              <label className="field-label">目标目录（全程直存无副本）</label>
              <div
                className="field-input mono"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  color: 'var(--text-secondary)',
                  background: 'var(--bg-canvas)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontSize: 11.5,
                }}
              >
                {storageRootPrefix}/{folderPreview}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 12 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={autoLaunch}
                onChange={(e) => setAutoLaunch(e.target.checked)}
              />
              {isDesign
                ? '创建后自动触发当前 Runner 进入视觉样稿阶段（跳过骨架）'
                : '创建后自动触发当前 Runner 生成页面骨架 / 刷新 HANDOFF.md'}
            </label>
            {activeCount >= maxRecommended ? (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--ink-warn)', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={forceCreate}
                  onChange={(e) => setForceCreate(e.target.checked)}
                />
                当前已有 {activeCount} 单活跃，允许并发新开
              </label>
            ) : null}
          </div>
        </div>
      </details>

      {err ? (
        <div style={{ color: 'var(--ink-danger)', fontSize: 12, marginBottom: 10 }}>{err}</div>
      ) : null}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 4 }}>
        {!isInline && onClose ? (
          <button type="button" className="btn" onClick={onClose}>
            取消
          </button>
        ) : null}
        <TextureButton
          type="submit"
          variant={isDesign ? 'vermilion' : 'cobalt'}
          size="lg"
          disabled={busy}
        >
          <span>
            {busy
              ? '正在创建项目...'
              : isDesign
                ? '创建视觉项目并直出样稿'
                : '创建项目并开始'}
          </span>
        </TextureButton>
      </div>
    </>
  );

  return (
    <>
      {isInline ? (
        <main className="workspace-main atelier-workspace-bg">
          <div className="create-canvas-scroll">
            <TextureCard variant="elevated" className="atelier-create-card">
              <form className="create-canvas-sheet atelier-create-form" onSubmit={handleSubmit}>
                {formContent}
              </form>
            </TextureCard>
          </div>
        </main>
      ) : (
        <div className="modal-backdrop" onClick={onClose}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
            {formContent}
          </form>
        </div>
      )}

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
