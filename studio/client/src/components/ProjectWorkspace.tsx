import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  CloudUpload,
  Copy,
  Cpu,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  FolderSearch,
  ImagePlus,
  Layers,
  LayoutGrid,
  MessageSquarePlus,
  Play,
  RefreshCw,
  Rows3,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  isEffortAllowedForModel,
  resolveEffortOnModelChange,
  STUDIO_EFFORT_OPTIONS,
  STUDIO_MODEL_OPTIONS,
  DESIGN_CATEGORIES,
  DESIGN_CATEGORY_SPECS,
  type FileEntry,
  type OrderDetail,
  type OrderRules,
  type TemplateCatalogItem,
  type ToolkitItem,
} from '@shared/types';
import {
  activateOrcaWindowApi,
  deleteOrderAssetApi,
  deliverOrderApi,
  gateOrderApi,
  handoffOrderApi,
  launchOrderAgentApi,
  mediaUrl,
  openLocalFileApi,
  updateOrderApi,
  uploadOrderAssetsApi,
} from '../api';
import type { LightboxItem } from './LightboxModal';
import { SkeletonTabView } from './SkeletonTabView';
import { TemplatePickerModal } from './TemplatePickerModal';
import { AnimatedBackground } from './ui/AnimatedBackground';
import { BorderTrail } from './ui/BorderTrail';

interface ProjectWorkspaceProps {
  order: OrderDetail | null;
  templates: TemplateCatalogItem[];
  toolkits?: ToolkitItem[];
  requestedTab?: { tab: number; seq: number } | null;
  onOrderUpdated: (next: OrderDetail) => void;
  onRefresh: () => void;
  onOpenLightbox: (items: LightboxItem[], startIndex: number) => void;
  onJumpToTemplates: () => void;
  onJumpToToolkits?: () => void;
  onJumpToAssets: () => void;
  onCreateFromOrderStyle: (order: OrderDetail) => void;
  onNotifyToast: (type: 'success' | 'error', msg: string) => void;
}

type WorkspaceTab = 0 | 1 | 2 | 3 | 4 | 5;

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function defaultTabForOrder(order: OrderDetail): WorkspaceTab {
  if (order.source === 'archive' || order.stage === 'S7_DELIVERED') {
    return 5;
  }
  if (
    order.stage === 'S4_FULL_DECK' ||
    order.stage === 'S5_WAIT_CLIENT_FEEDBACK' ||
    order.stage === 'S6_CLIENT_REVISION'
  ) {
    return 4;
  }
  if (order.stage === 'S2_P1P2_SAMPLE' || order.stage === 'S3_WAIT_P1P2_APPROVAL') {
    return 3;
  }
  if (
    order.projectType !== 'design' &&
    (order.stage === 'S1B_WAIT_SKELETON_APPROVAL' ||
      (order.stage === 'S1_INTAKE_OUTLINE' && Boolean(order.skeleton?.slides.length)))
  ) {
    return 2;
  }
  return 0;
}

function stageStepIndex(stage: string): number {
  if (stage === 'S1_INTAKE_OUTLINE') return 0;
  if (stage === 'S1B_WAIT_SKELETON_APPROVAL') return 2;
  if (stage === 'S2_P1P2_SAMPLE' || stage === 'S3_WAIT_P1P2_APPROVAL') return 3;
  if (stage === 'S4_FULL_DECK' || stage === 'S5_WAIT_CLIENT_FEEDBACK' || stage === 'S6_CLIENT_REVISION') return 4;
  if (stage === 'S7_DELIVERED') return 5;
  return 0;
}

export const ProjectWorkspace: React.FC<ProjectWorkspaceProps> = ({
  order,
  templates,
  toolkits = [],
  requestedTab,
  onOrderUpdated,
  onRefresh,
  onOpenLightbox,
  onJumpToTemplates,
  onJumpToToolkits,
  onJumpToAssets,
  onCreateFromOrderStyle,
  onNotifyToast,
}) => {
  const rawInputRef = useRef<HTMLInputElement>(null);
  const revInputRef = useRef<HTMLInputElement>(null);
  const revTextareaRef = useRef<HTMLTextAreaElement>(null);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(0);
  const [reviewGalleryMode, setReviewGalleryMode] = useState<'grid' | 'strip'>('grid');
  const [reviewSource, setReviewSource] = useState<'latest' | 'base'>('latest');
  const [assetFilter, setAssetFilter] = useState<'all' | 'raw' | 'assets'>('all');
  const [briefDraft, setBriefDraft] = useState('');
  const [styleLockDraft, setStyleLockDraft] = useState('');
  const [designCategoryDraft, setDesignCategoryDraft] = useState('');
  const [designSpecDraft, setDesignSpecDraft] = useState('');
  const [toolkitsDraft, setToolkitsDraft] = useState<string[]>([]);
  const [rulesDraft, setRulesDraft] = useState<OrderRules | null>(null);
  const [uploadTarget, setUploadTarget] = useState<'raw' | 'assets'>('raw');
  const [draggingRaw, setDraggingRaw] = useState(false);

  const [sampleRedoText, setSampleRedoText] = useState('');
  const [fullConfirmNote, setFullConfirmNote] = useState('样稿风格与排版已确认通过，按此画风制作全本');
  const [revisionText, setRevisionText] = useState('');
  const [revFiles, setRevFiles] = useState<File[]>([]);
  const [isHandEdited, setIsHandEdited] = useState(false);
  const [runModel, setRunModel] = useState('');
  const [runEffort, setRunEffort] = useState('');
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    setActiveTab(defaultTabForOrder(order));
    setBriefDraft(order.brief || '');
    setStyleLockDraft(order.styleLock || '');
    setDesignCategoryDraft(order.designCategory || '');
    setDesignSpecDraft(order.designSpec || '');
    setToolkitsDraft(order.selectedToolkits || []);
    setRulesDraft(order.rules);
    setFullConfirmNote(
      order.projectType === 'design'
        ? '视觉样稿方向已确认通过，按此色板与规格精修最终高清成稿'
        : '样稿风格与排版已确认通过，按此画风制作全本',
    );
    setRunModel('');
    setRunEffort('');
    setSampleRedoText('');
    setRevisionText('');
    setRevFiles([]);
    setIsHandEdited(false);
    setReviewSource('latest');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.slug]);

  useEffect(() => {
    if (order?.selectedToolkits) {
      setToolkitsDraft(order.selectedToolkits);
    }
  }, [order?.selectedToolkits]);

  useEffect(() => {
    if (!order) return;
    setRunModel('');
    setRunEffort('');
  }, [order?.slug]);

  useEffect(() => {
    if (!requestedTab || !order) return;
    const clampedTab =
      order.projectType === 'design' && requestedTab.tab === 2 ? 3 : requestedTab.tab;
    if (clampedTab >= 0 && clampedTab <= 5) {
      setActiveTab(clampedTab as WorkspaceTab);
    }
  }, [requestedTab, order]);

  if (!order || !rulesDraft) {
    return (
      <main className="workspace-main" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', maxWidth: 460, padding: 24 }}>
          <div style={{ fontSize: 17, fontWeight: 600, marginBottom: 8 }}>
            欢迎使用 PPT 工作台
          </div>
          <div style={{ color: 'var(--text-secondary)', fontSize: 12.5, lineHeight: 1.7 }}>
            左侧可浏览进行中的订单与历史成品项目；点击右上角「新建项目（开新窗）」，即可在独立窗口中按中文目录与阶段标签一步步完成制作。
          </div>
        </div>
      </main>
    );
  }

  const isDesignProject = order.projectType === 'design';
  const isReadOnlyArchive = order.source === 'archive';
  const isDelivered = order.stage === 'S7_DELIVERED';
  const progressStep = stageStepIndex(order.stage);
  const isWindowWorking =
    !isReadOnlyArchive &&
    ((order.orcaLive?.agentState || '').toLowerCase() === 'working' ||
      (order.orcaLive?.worktreeStatus || '').toLowerCase() === 'working');
  const sampleReadyForReview =
    isReadOnlyArchive ||
    !['S1_INTAKE_OUTLINE', 'S1B_WAIT_SKELETON_APPROVAL', 'S2_P1P2_SAMPLE'].includes(
      order.stage,
    );
  const fullReadyForReview =
    isReadOnlyArchive || order.stage !== 'S4_FULL_DECK';

  const openLocal = async (
    targetPath: string,
    mode: 'onlyoffice' | 'explorer' | 'default',
    label: string,
  ) => {
    try {
      const res = await openLocalFileApi(targetPath, mode);
      onNotifyToast('success', res.message || `已打开：${label}`);
    } catch (e) {
      onNotifyToast('error', `打开「${label}」失败：${(e as Error).message}`);
    }
  };

  const handleSaveMeta = async () => {
    setBusyAction('saveMeta');
    try {
      const updated = await updateOrderApi(order.slug, {
        brief: briefDraft,
        styleLock: styleLockDraft,
        rules: rulesDraft,
        designCategory: isDesignProject ? designCategoryDraft : undefined,
        designSpec: isDesignProject ? designSpecDraft : undefined,
        selectedToolkits: toolkitsDraft,
      });
      onOrderUpdated(updated);
      onNotifyToast('success', '需求说明、挂载工具包与制作规范已保存同步');
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || isReadOnlyArchive) return;
    const files: File[] = [];
    for (let i = 0; i < fileList.length; i += 1) {
      const f = fileList.item(i);
      if (f) files.push(f);
    }
    setBusyAction('upload');
    try {
      const res = await uploadOrderAssetsApi(order.slug, files, uploadTarget);
      onOrderUpdated(res.order);
      const folderLabel = uploadTarget === 'raw' ? '00_客户原稿' : '01_图片素材';
      onNotifyToast('success', `已上传 ${res.uploaded.length} 个文件到「${folderLabel}」`);
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteAsset = async (f: FileEntry) => {
    if (isReadOnlyArchive) return;
    setBusyAction(`del_${f.name}`);
    try {
      const updated = await deleteOrderAssetApi(order.slug, f.absPath);
      onOrderUpdated(updated);
      onNotifyToast('success', `已删除文件 ${f.name}`);
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSampleRedo = async () => {
    if (isWindowWorking) return;
    const text = sampleRedoText.trim();
    if (!text) {
      onNotifyToast('error', '请先输入客户补充需求或样稿调整意见');
      return;
    }
    setBusyAction('redoSample');
    try {
      const res = await handoffOrderApi(order.slug, {
        stage: 'sample-redo',
        feedback: text,
        model: runModel || undefined,
        effort: runModel ? runEffort || undefined : undefined,
        focusWindow: true,
      });
      onOrderUpdated(res.order);
      onNotifyToast('success', '已按补充需求重调样稿');
      setSampleRedoText('');
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleProceedFullDeck = async () => {
    if (isWindowWorking) return;
    setBusyAction('full');
    try {
      const res = await handoffOrderApi(order.slug, {
        stage: 'full',
        feedback: fullConfirmNote.trim() || '客户确认样稿通过，开始制作全本',
        model: runModel || undefined,
        effort: runModel ? runEffort || undefined : undefined,
        focusWindow: true,
      });
      onOrderUpdated(res.order);
      onNotifyToast('success', '样稿已确认！已开启干净新会话按骨架制作全本成稿');
      setActiveTab(5);
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSubmitRevision = async () => {
    if (isWindowWorking) return;
    if (!revisionText.trim() && revFiles.length === 0) {
      onNotifyToast('error', '请填写具体的修改意见（或附带回传文件）');
      return;
    }
    setBusyAction('revise');
    try {
      const res = await handoffOrderApi(order.slug, {
        stage: 'revise',
        feedback: revisionText.trim(),
        model: runModel || undefined,
        effort: runModel ? runEffort || undefined : undefined,
        focusWindow: true,
        isHandEditedPptx: isHandEdited,
        files: revFiles,
      });
      onOrderUpdated(res.order);
      setRevisionText('');
      setRevFiles([]);
      onNotifyToast('success', `已发起第 ${res.order.revisionRound} 轮修改`);
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleGate = async () => {
    setBusyAction('gate');
    try {
      const res = await gateOrderApi(order.slug, rulesDraft.allow_video);
      onOrderUpdated(res.order);
      onNotifyToast('success', '去 AI 味质量检查全部通过！');
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeliver = async () => {
    if (isWindowWorking) return;
    setBusyAction('deliver');
    try {
      const res = await deliverOrderApi(order.slug, false);
      onOrderUpdated(res.order);
      setActiveTab(5);
      if (res.worktreeCleaned === false && res.cleanupWarning) {
        onNotifyToast(
          'success',
          '已结单归档（如有临时子工作区被占用，关闭外部编辑器后可重新清理）',
        );
      } else {
        onNotifyToast('success', '审核满意！已去除审阅水印、生成纯净终稿并完成归档');
      }
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleLaunchNow = async () => {
    setBusyAction('launch');
    try {
      const res = await launchOrderAgentApi(order.slug, true);
      onOrderUpdated(res.order);
      onNotifyToast('success', '已启动制作窗口开始出样稿');
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusyAction(null);
    }
  };

  const allInputAssets = [
    ...order.rawFiles.map((f) => ({ ...f, folderType: 'raw' as const, folderLabel: '客户原稿' })),
    ...order.assetFiles.map((f) => ({ ...f, folderType: 'assets' as const, folderLabel: '图片素材' })),
  ];
  const shownInputAssets = allInputAssets.filter(
    (f) => assetFilter === 'all' || f.folderType === assetFilter,
  );

  const latestRevWithFiles = order.revisions.find((r) => r.files.length > 0);
  const hasSeparateRevPreviews =
    Boolean(latestRevWithFiles && latestRevWithFiles.previewImages.length > 0) &&
    order.fullPreviewImages.length > 0;
  const finalFiles =
    latestRevWithFiles && latestRevWithFiles.files.some((f) => f.isPptx)
      ? latestRevWithFiles.files
      : order.fullFiles;
  const finalPreviewImages =
    latestRevWithFiles && latestRevWithFiles.previewImages.length > 0
      ? latestRevWithFiles.previewImages
      : order.fullPreviewImages;
  const activeReviewImages =
    reviewSource === 'base' && order.fullPreviewImages.length > 0
      ? order.fullPreviewImages
      : finalPreviewImages;
  const activeReviewLabel =
    reviewSource === 'base' && hasSeparateRevPreviews
      ? `初版全本（03_成稿 · ${order.fullPreviewImages.length} 页）`
      : latestRevWithFiles && latestRevWithFiles.previewImages.length > 0
        ? `第 ${latestRevWithFiles.round} 轮最新修改稿（${latestRevWithFiles.previewImages.length} 页）`
        : `当前待审全本（${finalPreviewImages.length} 页）`;

  const isWatermarkPreviewPptx = (name: string) => /(_水印预览版|_watermarked)\.pptx$/i.test(name);
  const samplePptx =
    order.sampleFiles.find((f) => f.isPptx && !isWatermarkPreviewPptx(f.name)) ??
    order.sampleFiles.find((f) => f.isPptx);
  const sampleWatermarkPptx = order.sampleFiles.find((f) => f.isPptx && isWatermarkPreviewPptx(f.name));
  const samplePdf = order.sampleFiles.find((f) => f.isPdf);
  const finalPptx =
    finalFiles.find((f) => f.isPptx && !isWatermarkPreviewPptx(f.name)) ??
    finalFiles.find((f) => f.isPptx);
  const finalWatermarkPptx = finalFiles.find((f) => f.isPptx && isWatermarkPreviewPptx(f.name));
  const finalPdf = finalFiles.find((f) => f.isPdf);

  const openSlidesLightbox = (
    images: FileEntry[],
    idx: number,
    pptxFallback?: FileEntry,
    labelPrefix = '第',
  ) => {
    const items: LightboxItem[] = images.map((img, i) => ({
      title: `${order.topic} · ${labelPrefix} ${i + 1} 页 (${img.name})`,
      imagePath: img.absPath,
      openPath: pptxFallback?.absPath || img.absPath,
    }));
    onOpenLightbox(items, idx);
  };

  const allTabs: Array<{ idx: WorkspaceTab; label: string; countText?: string }> = [
    { idx: 0, label: isDesignProject ? '需求与工具' : '需求与模板' },
    {
      idx: 1,
      label: '项目素材',
      countText: allInputAssets.length > 0 ? String(allInputAssets.length) : undefined,
    },
    ...(isDesignProject
      ? []
      : [
          {
            idx: 2 as WorkspaceTab,
            label: '页面骨架',
            countText: order.skeleton?.slides.length ? `${order.skeleton.slides.length}页` : undefined,
          },
        ]),
    {
      idx: 3,
      label: '样稿与确认',
      countText:
        order.samplePreviewImages.length > 0
          ? `${order.samplePreviewImages.length}${isDesignProject ? '张' : '页'}`
          : order.selectedSamplePages.length > 0
            ? `选${order.selectedSamplePages.length}页`
            : undefined,
    },
    {
      idx: 4,
      label: '审核提意见',
      countText:
        order.revisionRound > 0 && finalPreviewImages.length > 0
          ? `第${order.revisionRound}轮 · ${finalPreviewImages.length}${isDesignProject ? '张' : '页'}`
          : finalPreviewImages.length > 0
            ? `${finalPreviewImages.length}${isDesignProject ? '张' : '页'}`
            : order.revisionRound > 0
              ? `第${order.revisionRound}轮`
              : undefined,
    },
    {
      idx: 5,
      label: '最终成稿',
      countText:
        (isDelivered || isReadOnlyArchive) && finalPreviewImages.length > 0
          ? `${finalPreviewImages.length}${isDesignProject ? '张' : '页'}`
          : !isDelivered && !isReadOnlyArchive
            ? '待归档'
            : undefined,
    },
  ];
  const tabs = allTabs;

  return (
    <main className="workspace-main">
      {/* Compact Header */}
      <div className="workspace-header">
        <div style={{ minWidth: 0 }}>
          <h1 className="workspace-title">
            {order.client && order.client !== '历史项目' && order.client !== '历史视觉项目'
              ? `${order.client} · ${order.topic}`
              : order.topic}
          </h1>
          <div className="workspace-meta">
            <span className="badge badge-stage">{order.stageLabel}</span>
            {isDesignProject ? (
              <span className="badge badge-design-cat">
                视觉设计{order.designCategory ? ` · ${order.designCategory}` : ''} · 免骨架
              </span>
            ) : null}
            {order.revisionRound > 0 ? (
              <span className="badge badge-review">已修订 {order.revisionRound} 轮</span>
            ) : null}
            {isReadOnlyArchive ? <span className="badge badge-done">历史归档成品</span> : null}
            <span style={{ color: 'var(--text-muted)' }}>
              目录：{order.storageRootLabel || (isDesignProject ? 'design_projects/' : 'projects/')}
              {order.slug}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {isReadOnlyArchive ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onCreateFromOrderStyle(order)}
            >
              用此项目模板/风格新建订单
            </button>
          ) : null}
          {finalPptx ? (
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => openLocal(finalPptx.absPath, 'onlyoffice', finalPptx.name)}
            >
              <ExternalLink size={13} />
              用 ONLYOFFICE 打开
            </button>
          ) : null}
          <button
            type="button"
            className="btn"
            onClick={() => openLocal(order.orderDir, 'explorer', '项目目录')}
          >
            <FolderOpen size={13} />
            打开文件夹
          </button>
          <button type="button" className="btn btn-sm" onClick={onRefresh} title="刷新当前项目">
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      {/* Pure Exclusive Stepper Switcher (6 steps for PPT, 5 steps for Visual Design) */}
      <div className="stage-stepper atelier-stepper" role="tablist" aria-label="项目制作阶段切换">
        <AnimatedBackground activeId={String(activeTab)} className="atelier-stepper-indicator">
          {tabs.map((t, displayOrderIdx) => {
            const isSelected = activeTab === t.idx;
            const isCompleted = t.idx < progressStep && !isSelected;
            return (
              <button
                key={t.idx}
                data-id={String(t.idx)}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`stepper-item atelier-stepper-item ${isSelected ? 'active' : ''} ${isCompleted ? 'completed' : ''}`}
                onClick={() => setActiveTab(t.idx)}
              >
                <span className="stepper-num">
                  {isCompleted ? '✓' : String(displayOrderIdx + 1).padStart(2, '0')}
                </span>
                <span style={{ fontWeight: isSelected ? 600 : 500, fontSize: 12.5 }}>{t.label}</span>
                {t.countText ? (
                  <span
                    className={`badge ${isSelected ? 'badge-gold' : ''}`}
                    style={{ marginLeft: 'auto', fontSize: 10.5 }}
                  >
                    {t.countText}
                  </span>
                ) : null}
              </button>
            );
          })}
        </AnimatedBackground>
      </div>

      {/* Global Live Running Banner */}
      {isWindowWorking ? (
        <div className="working-banner atelier-working-banner">
          <BorderTrail size={84} tone="amber" duration={4.5} />
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="pulse-dot" />
            <div>
              <div style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--ink-warn)' }}>
                独立窗口正在执行「{order.stageLabel}」
                {order.orcaLive?.comment ? ` · ${order.orcaLive.comment}` : ''}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                页面每 5 秒自动同步最新进展，请等待本轮视觉自检完成后再提修改意见，避免重开多窗口冲突
              </div>
            </div>
          </div>
          {order.worktreeId ? (
            <button
              type="button"
              className="btn btn-sm btn-gold"
              onClick={async () => {
                try {
                  await activateOrcaWindowApi(order.slug);
                  onNotifyToast('success', '已发送窗口聚焦信号');
                } catch (e) {
                  onNotifyToast('error', (e as Error).message);
                }
              }}
            >
              <ExternalLink size={12} />
              聚焦制作窗口
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Exclusive Active Tab Content Area */}
      <div className="workspace-scroll">
        {/* TAB 0: 需求与模板 */}
        {activeTab === 0 ? (
          <section className="studio-section">
            <div className="section-header">
              <div>
                <div className="section-title">
                  <FileText size={15} style={{ color: 'var(--accent-gold)' }} />
                  用户需求描述与风格模板锁定
                </div>
                <div className="section-sub">
                  在这里集中编写或修改制作需求、绑定参考模板并确认默认制作规范
                </div>
              </div>
              {!isReadOnlyArchive ? (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busyAction === 'saveMeta'}
                  onClick={handleSaveMeta}
                >
                  <Save size={12} />
                  {busyAction === 'saveMeta' ? '保存中...' : '保存需求与规范'}
                </button>
              ) : null}
            </div>

            <div className="split-grid">
              <div>
                <div className="field-group">
                  <label className="field-label">
                    {isDesignProject
                      ? '视觉需求正文（文案、色调情绪、必须呈现的 Logo 与物理避坑点）'
                      : '需求正文（跟平时发对话需求一样直接描述页数、结构、保留数据口径、避坑点）'}
                  </label>
                  <textarea
                    className="field-textarea"
                    style={{ minHeight: isDesignProject ? 180 : 210 }}
                    readOnly={isReadOnlyArchive}
                    value={briefDraft}
                    onChange={(e) => setBriefDraft(e.target.value)}
                    placeholder="请写明：受众与用途、色调风格、核心文案与必须保留的官方品牌元素..."
                  />
                </div>

                {isDesignProject ? (
                  <div className="equal-grid" style={{ marginBottom: 12 }}>
                    <div className="field-group" style={{ marginBottom: 0 }}>
                      <label className="field-label">视觉设计品类</label>
                      <select
                        className="field-select"
                        disabled={isReadOnlyArchive}
                        value={designCategoryDraft}
                        onChange={(e) => {
                          setDesignCategoryDraft(e.target.value);
                          if (!designSpecDraft && DESIGN_CATEGORY_SPECS[e.target.value]) {
                            setDesignSpecDraft(DESIGN_CATEGORY_SPECS[e.target.value]);
                          }
                        }}
                      >
                        <option value="">请选择品类</option>
                        {DESIGN_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="field-group" style={{ marginBottom: 0 }}>
                      <label className="field-label">尺寸与物理 / 印刷规格</label>
                      <input
                        className="field-input"
                        readOnly={isReadOnlyArchive}
                        value={designSpecDraft}
                        onChange={(e) => setDesignSpecDraft(e.target.value)}
                        placeholder="尺寸 / CMYK / 出血 / 哑膜 / 镜像说明"
                      />
                    </div>
                  </div>
                ) : null}

                {toolkits.length > 0 ? (
                  <div className="field-group" style={{ marginBottom: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                      <label className="field-label" style={{ margin: 0 }}>
                        已挂载高审美工具包（{toolkitsDraft.length} 项 · 保存后写入交接单）
                      </label>
                      {onJumpToToolkits ? (
                        <button type="button" className="btn btn-sm" onClick={onJumpToToolkits}>
                          查看工具包预览
                        </button>
                      ) : null}
                    </div>
                    <div className="rule-grid">
                      {toolkits.map((tk) => {
                        const on = toolkitsDraft.includes(tk.id);
                        return (
                          <button
                            key={tk.id}
                            type="button"
                            disabled={isReadOnlyArchive}
                            className={`rule-toggle ${on ? 'on' : ''}`}
                            onClick={() =>
                              setToolkitsDraft((prev) =>
                                prev.includes(tk.id)
                                  ? prev.filter((x) => x !== tk.id)
                                  : [...prev, tk.id],
                              )
                            }
                          >
                            {on ? '✓' : '+'} {tk.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                <div className="field-group" style={{ marginBottom: 0 }}>
                  <label className="field-label">默认制作铁律（自动同步到子窗口约束文件）</label>
                  <div className="rule-grid">
                    {(
                      [
                        ['no_header_chrome', '禁主标副标题 / 禁页码签 / 禁左上角章节标'],
                        ['no_speaker_notes', 'PPT下方备注留空不写'],
                        ['pure_chinese', '纯中文（不加多余英文尾巴）'],
                        ['flat_copy', '扁平大白话（禁总分叠罗汉）'],
                        ['no_duplication', '同语义不重复复读'],
                        ['no_red_squiggles', '去除拼写红线'],
                        ['allow_video', '允许视频（默认关闭）'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        disabled={isReadOnlyArchive}
                        className={`rule-toggle ${rulesDraft[key] ? 'on' : ''}`}
                        onClick={() =>
                          setRulesDraft((prev) => (prev ? { ...prev, [key]: !prev[key] } : prev))
                        }
                      >
                        {rulesDraft[key] ? '✓' : '○'} {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div
                className="sub-card"
                style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: 6,
                      marginBottom: 10,
                    }}
                  >
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--accent-gold)' }}>
                      已绑定参考模板 / 案例
                    </span>
                    {!isReadOnlyArchive ? (
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-gold"
                          onClick={() => setShowTemplatePicker(true)}
                        >
                          <FolderSearch size={11} />
                          {order.templateSelection ? '浏览更换模板' : `浏览模板库 (${templates.length})`}
                        </button>
                        <button type="button" className="btn btn-sm" onClick={onJumpToTemplates}>
                          <Layers size={11} />
                          检索匹配
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {order.templateSelection ? (
                    <div>
                      {order.templateSelection.previewPath ? (
                        <img
                          src={mediaUrl(order.templateSelection.previewPath)}
                          alt={order.templateSelection.name}
                          style={{
                            width: '100%',
                            aspectRatio: '16/9',
                            objectFit: 'cover',
                            borderRadius: 3,
                            border: '1px solid var(--border-hairline)',
                            cursor: 'pointer',
                          }}
                          onClick={() =>
                            onOpenLightbox(
                              [
                                {
                                  title: order.templateSelection!.name,
                                  imagePath: order.templateSelection!.previewPath!,
                                  openPath: order.templateSelection!.pptxPath,
                                },
                              ],
                              0,
                            )
                          }
                        />
                      ) : null}
                      <div style={{ fontWeight: 600, fontSize: 13, marginTop: 8 }}>
                        {order.templateSelection.name}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                        {order.templateSelection.summary}
                      </div>
                      {order.templateSelection.palette && order.templateSelection.palette.length > 0 ? (
                        <div className="swatch-row" style={{ marginTop: 8 }}>
                          {order.templateSelection.palette.map((hx) => (
                            <span
                              key={hx}
                              className="swatch-dot"
                              title={`#${hx}`}
                              style={{ background: `#${hx.replace(/^#/, '')}` }}
                            />
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: '28px 10px',
                        textAlign: 'center',
                        color: 'var(--text-muted)',
                        fontSize: 12,
                        border: '1px dashed var(--border-hairline)',
                        borderRadius: 4,
                      }}
                    >
                      暂未指定参考模板。
                      <br />
                      {!isReadOnlyArchive ? '可点击右上角浏览全库模板，或前往模板库按需求检索匹配。' : null}
                    </div>
                  )}
                </div>

                <div className="field-group" style={{ marginBottom: 0 }}>
                  <label className="field-label">视觉风格关键词备注</label>
                  <input
                    className="field-input"
                    style={{ height: 32, fontSize: 12 }}
                    readOnly={isReadOnlyArchive}
                    value={styleLockDraft}
                    onChange={(e) => setStyleLockDraft(e.target.value)}
                    placeholder="如：瑞士精密蓝白商务汇报 · 现代建筑画册风"
                  />
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* TAB 1: 项目素材 */}
        {activeTab === 1 ? (
          <section className="studio-section">
            <div className="section-header">
              <div>
                <div className="section-title">
                  <ImagePlus size={15} style={{ color: 'var(--accent-blue)' }} />
                  项目专属素材库
                </div>
                <div className="section-sub">
                  目录已中文化：原稿放在「00_客户原稿/」，配图与图标放在「01_图片素材/」（已自动屏蔽系统切图杂项）
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <div className="nav-tabs">
                  {(
                    [
                      ['all', `全部 (${allInputAssets.length})`],
                      ['raw', `客户原稿 (${order.rawFiles.length})`],
                      ['assets', `图片素材 (${order.assetFiles.length})`],
                    ] as const
                  ).map(([fid, label]) => (
                    <button
                      key={fid}
                      type="button"
                      className={`nav-tab ${assetFilter === fid ? 'active' : ''}`}
                      onClick={() => setAssetFilter(fid)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {!isReadOnlyArchive ? (
                  <button type="button" className="btn btn-sm btn-gold" onClick={onJumpToAssets}>
                    从云端素材库挑图/图标
                  </button>
                ) : null}
              </div>
            </div>

            {!isReadOnlyArchive ? (
              <div style={{ marginBottom: 14 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>上传存放目录：</span>
                  <select
                    className="field-select"
                    style={{ width: 'auto', height: 28, padding: '0 10px', fontSize: 12 }}
                    value={uploadTarget}
                    onChange={(e) => setUploadTarget(e.target.value as 'raw' | 'assets')}
                  >
                    <option value="raw">00_客户原稿（客户发来的 Word / Excel / 旧PPT / 需求）</option>
                    <option value="assets">01_图片素材（制作时要插入的背景图 / 配图 / 图标）</option>
                  </select>
                </div>

                <div
                  className={`dropzone ${draggingRaw ? 'dragging' : ''}`}
                  onClick={() => rawInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDraggingRaw(true);
                  }}
                  onDragLeave={() => setDraggingRaw(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDraggingRaw(false);
                    handleUploadFiles(e.dataTransfer.files);
                  }}
                >
                  <Upload size={16} style={{ color: 'var(--accent-gold)', marginBottom: 4 }} />
                  <div style={{ fontSize: 12.5 }}>
                    {busyAction === 'upload'
                      ? '正在上传文件...'
                      : `点击选择文件，或直接把 Word / Excel / PPTX / PDF / 图片拖放到此处`}
                  </div>
                  <input
                    ref={rawInputRef}
                    type="file"
                    multiple
                    hidden
                    onChange={(e) => handleUploadFiles(e.target.files)}
                  />
                </div>
              </div>
            ) : null}

            {shownInputAssets.length === 0 ? (
              <div
                style={{
                  padding: '28px 12px',
                  fontSize: 12.5,
                  color: 'var(--text-muted)',
                  textAlign: 'center',
                  border: '1px dashed var(--border-hairline)',
                  borderRadius: 4,
                }}
              >
                当前分类下暂无文件。上传后的原稿与素材都会直接存入该项目对应中文子目录。
              </div>
            ) : (
              <div className="asset-grid">
                {shownInputAssets.map((f) => (
                  <div key={f.absPath} className="asset-card">
                    <div
                      className="asset-preview-box"
                      onClick={() => {
                        if (f.isImage) {
                          onOpenLightbox([{ title: f.name, imagePath: f.absPath }], 0);
                        } else if (f.isPptx || ['.docx', '.xlsx', '.xls', '.doc'].includes(f.ext)) {
                          openLocal(f.absPath, 'onlyoffice', f.name);
                        } else {
                          openLocal(f.absPath, 'default', f.name);
                        }
                      }}
                    >
                      {f.isImage ? (
                        <img src={mediaUrl(f.absPath)} alt={f.name} loading="lazy" />
                      ) : (
                        <div style={{ textAlign: 'center', color: 'var(--text-secondary)', padding: 8 }}>
                          <FileText
                            size={26}
                            style={{
                              marginBottom: 4,
                              color: f.isPptx ? 'var(--accent-terracotta)' : 'var(--accent-blue)',
                            }}
                          />
                          <div className="mono" style={{ fontSize: 11 }}>
                            {f.ext.replace('.', '').toUpperCase() || '文件'}
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="asset-card-body">
                      <div className="asset-name" title={f.name}>
                        {f.name}
                      </div>
                      <div className="asset-meta">
                        <span className={`badge ${f.folderType === 'raw' ? 'badge-stage' : 'badge-gold'}`}>
                          {f.folderLabel}
                        </span>
                        <span className="mono">{formatSize(f.size)}</span>
                      </div>
                      <div className="asset-actions">
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ flex: 1, height: 23, fontSize: 11 }}
                          onClick={() =>
                            openLocal(
                              f.absPath,
                              f.isPptx || ['.docx', '.xlsx'].includes(f.ext) ? 'onlyoffice' : 'explorer',
                              f.name,
                            )
                          }
                        >
                          打开
                        </button>
                        {!isReadOnlyArchive ? (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ height: 23, padding: '0 6px', color: 'var(--ink-danger)' }}
                            title="删除此文件"
                            disabled={busyAction === `del_${f.name}`}
                            onClick={() => handleDeleteAsset(f)}
                          >
                            <Trash2 size={11} />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {/* TAB 2: 页面骨架 */}
        {activeTab === 2 ? (
          <SkeletonTabView
            order={order}
            isReadOnlyArchive={isReadOnlyArchive}
            isWindowWorking={isWindowWorking}
            onOrderUpdated={onOrderUpdated}
            onNotifyToast={onNotifyToast}
            onSampleStarted={() => setActiveTab(3)}
          />
        ) : null}

        {/* TAB 3: 样稿与确认 */}
        {activeTab === 3 ? (
          <section className="studio-section">
            <div className="section-header">
              <div>
                <div className="section-title">
                  <CheckCircle2 size={15} style={{ color: 'var(--accent-green)' }} />
                  {isDesignProject
                    ? '视觉样稿确认 → 补充调整 → 精修最终高清成稿'
                    : '固定样稿确认 → 客户补充需求 → 制作全本成稿'}
                </div>
                <div className="section-sub">
                  {isDesignProject
                    ? '免写页面骨架直出视觉样稿（保存在「02_样稿/」）；确认方向满意后点「样稿通过·制作成稿」，自动开启干净窗口精修最终高清交付物'
                    : '先看选定页面样稿定调（保存在「02_样稿/」）；确认满意后点「样例通过·制作成稿」，自动开启干净新窗口按完整骨架做全本'}
                </div>
              </div>

              {!isReadOnlyArchive && order.sessions.length === 0 && order.worktreeId ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busyAction === 'launch'}
                  onClick={handleLaunchNow}
                >
                  <Play size={13} />
                  {busyAction === 'launch' ? '正在启动...' : '立即启动制作样稿'}
                </button>
              ) : null}
            </div>

            {order.selectedSamplePages.length > 0 ? (
              <div
                className="sub-card"
                style={{
                  marginBottom: 12,
                  padding: '8px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
                  <LayoutGrid size={13} style={{ color: 'var(--accent-gold)' }} />
                  <span style={{ color: 'var(--accent-gold)', fontWeight: 600 }}>
                    本次样稿基于骨架选定页面：
                  </span>
                  <span>
                    {order.selectedSamplePages.map((p) => `第 ${p} 页`).join('、')}
                  </span>
                  {order.skeleton?.slides.length ? (
                    <span style={{ color: 'var(--text-muted)' }}>
                      （全本共 {order.skeleton.slides.length} 页）
                    </span>
                  ) : null}
                </div>
                {!isReadOnlyArchive ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setActiveTab(2)}
                  >
                    去页面骨架修改选页
                  </button>
                ) : null}
              </div>
            ) : null}

            {!sampleReadyForReview ? (
              <>
                <div className="wip-stage-box">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {isWindowWorking ? <span className="pulse-dot" /> : null}
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--ink-warn)' }}>
                        {isWindowWorking
                          ? '样稿正在制作与 144 DPI 视觉自检中...'
                          : order.stage === 'S2_P1P2_SAMPLE'
                            ? '当前阶段为「制作样稿中」（等待质检过审解锁正式样稿）'
                            : '尚未启动样稿制作（请先在「页面骨架」选页后启动）'}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                        {isWindowWorking
                          ? 'AI 仍在完善图文排版、图片视觉与去 AI 审计；只有通过质量门禁进入「待确认样稿」后，才会正式展示完整样稿与确认话术。'
                          : order.stage === 'S2_P1P2_SAMPLE'
                            ? '若 Agent 已完成出图但尚未运行过审门禁，可点击右侧按钮执行质量检查并解锁审阅样稿。'
                            : '在上一页签「页面骨架」勾选 3 页后点「开始制作样稿」即可启动。'}
                      </div>
                    </div>
                  </div>
                  {!isWindowWorking && order.stage === 'S2_P1P2_SAMPLE' ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-gold"
                      disabled={busyAction === 'gate'}
                      onClick={handleGate}
                    >
                      <ShieldCheck size={12} />
                      {busyAction === 'gate' ? '检查中...' : '执行质量检查并解锁正式样稿'}
                    </button>
                  ) : null}
                </div>

                {order.sampleOverviewImage || order.samplePreviewImages.length > 0 ? (
                  <details className="sub-card" style={{ marginBottom: 12 }}>
                    <summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--text-secondary)', fontWeight: 600 }}>
                      查看制作过程中的中间草图（共 {order.samplePreviewImages.length + (order.sampleOverviewImage ? 1 : 0)} 张 · 尚未完成终审，部分细节仍在调整中）
                    </summary>
                    <div style={{ marginTop: 10 }}>
                      {order.sampleOverviewImage ? (
                        <div
                          className="overview-banner"
                          style={{ marginBottom: 10 }}
                          onClick={() =>
                            onOpenLightbox(
                              [
                                {
                                  title: `${order.topic} · 样稿中间合图`,
                                  imagePath: order.sampleOverviewImage!.absPath,
                                  openPath: samplePptx?.absPath,
                                },
                              ],
                              0,
                            )
                          }
                        >
                          <img src={mediaUrl(order.sampleOverviewImage.absPath, false, order.sampleOverviewImage.mtime)} alt="样稿中间合图" />
                        </div>
                      ) : null}
                      {order.samplePreviewImages.length > 0 ? (
                        <div className="slide-gallery">
                          {order.samplePreviewImages.map((img, i) => (
                            <div
                              key={img.absPath}
                              className="slide-thumb-card"
                              onClick={() => openSlidesLightbox(order.samplePreviewImages, i, samplePptx, '草图第')}
                            >
                              <img className="slide-thumb-img" src={mediaUrl(img.absPath, false, img.mtime)} alt={img.name} />
                              <div className="slide-thumb-footer">
                                <span>草图第 {i + 1} 页</span>
                                <span className="mono">{img.name}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </details>
                ) : null}
              </>
            ) : (
              <>
                {order.sampleOverviewImage ? (
                  <div
                    className="overview-banner"
                    style={{ marginBottom: 12 }}
                    onClick={() =>
                      onOpenLightbox(
                        [
                          {
                            title: `${order.topic} · 样稿总览`,
                            imagePath: order.sampleOverviewImage!.absPath,
                            openPath: samplePptx?.absPath,
                          },
                        ],
                        0,
                      )
                    }
                  >
                    <img src={mediaUrl(order.sampleOverviewImage.absPath, false, order.sampleOverviewImage.mtime)} alt="样稿总览" />
                  </div>
                ) : null}

                {order.samplePreviewImages.length > 0 ? (
                  <div className="slide-gallery" style={{ marginBottom: 12 }}>
                    {order.samplePreviewImages.map((img, i) => (
                      <div
                        key={img.absPath}
                        className="slide-thumb-card"
                        onClick={() => openSlidesLightbox(order.samplePreviewImages, i, samplePptx, '样稿第')}
                      >
                        <img className="slide-thumb-img" src={mediaUrl(img.absPath, false, img.mtime)} alt={img.name} />
                        <div className="slide-thumb-footer">
                          <span>样稿第 {i + 1} 页</span>
                          <span className="mono">{img.name}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    className="sub-card"
                    style={{ marginBottom: 12, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12 }}
                  >
                    暂未检测到样稿预览图（等待当前项目制作窗口导出图片存入「02_样稿/」）。
                  </div>
                )}

                {samplePptx || sampleWatermarkPptx ? (
                  <div className="file-row" style={{ marginBottom: 12 }}>
                    <div className="file-row-info">
                      <div className="file-row-name" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span>样稿文件：{(samplePptx ?? sampleWatermarkPptx)!.name}</span>
                        <span className="badge badge-review">样稿审阅水印已启用</span>
                      </div>
                      <div className="file-row-path">{(samplePptx ?? sampleWatermarkPptx)!.absPath}</div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', flexShrink: 0 }}>
                      {samplePptx ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-gold"
                          onClick={() => openLocal(samplePptx.absPath, 'onlyoffice', samplePptx.name)}
                        >
                          ONLYOFFICE 打开编辑原稿
                        </button>
                      ) : null}
                      {sampleWatermarkPptx ? (
                        <a
                          className="btn btn-sm btn-primary"
                          href={mediaUrl(sampleWatermarkPptx.absPath, true, sampleWatermarkPptx.mtime)}
                          download
                        >
                          下载水印样稿 PPTX
                        </a>
                      ) : null}
                      {samplePdf ? (
                        <a
                          className="btn btn-sm"
                          href={mediaUrl(samplePdf.absPath, true, samplePdf.mtime)}
                          download
                        >
                          下载水印 PDF
                        </a>
                      ) : null}
                      {!sampleWatermarkPptx && samplePptx ? (
                        <a className="btn btn-sm" href={mediaUrl(samplePptx.absPath, true, samplePptx.mtime)} download>
                          下载
                        </a>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {order.clientConfirmMsg ? (
                  <div className="sub-card" style={{ marginBottom: 14 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
                      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-gold)' }}>
                        发给客户的样稿确认话术（点击复制即可发送）
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={async () => {
                          await navigator.clipboard?.writeText(order.clientConfirmMsg);
                          onNotifyToast('success', '已复制确认话术');
                        }}
                      >
                        <Copy size={11} />
                        复制话术
                      </button>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>
                      {order.clientConfirmMsg}
                    </div>
                  </div>
                ) : null}
              </>
            )}

            {!isReadOnlyArchive ? (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    flexWrap: 'wrap',
                    marginBottom: 10,
                    padding: '7px 10px',
                    background: 'var(--bg-canvas)',
                    border: '1px solid var(--border-hairline)',
                    borderRadius: 4,
                  }}
                >
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 11.5,
                      color: 'var(--accent-gold)',
                      fontWeight: 600,
                    }}
                  >
                    <Cpu size={13} />
                    下一阶段执行模型：
                  </span>
                  <select
                    className="field-select"
                    style={{ width: 225, height: 28, fontSize: 11.5 }}
                    value={runModel}
                    onChange={(e) => {
                      const next = e.target.value;
                      setRunModel(next);
                      setRunEffort((prev) => resolveEffortOnModelChange(next, prev));
                    }}
                  >
                    {STUDIO_MODEL_OPTIONS.map((opt) => (
                      <option key={opt.value || 'auto'} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <select
                    className="field-select"
                    style={{ width: 125, height: 28, fontSize: 11.5 }}
                    value={runEffort}
                    disabled={!runModel}
                    onChange={(e) => setRunEffort(e.target.value)}
                  >
                    {STUDIO_EFFORT_OPTIONS.map((opt) => (
                      <option
                        key={opt.value || 'auto'}
                        value={opt.value}
                        disabled={!isEffortAllowedForModel(runModel, opt.value)}
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    重调样稿或制作全本时生效（也可在右侧制作窗口随时切换）
                  </span>
                </div>

                <div className="equal-grid">
                  <div className="sub-card sub-card-warn">
                    <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6, color: 'var(--ink-warn)' }}>
                      客户补充需求 / 重调样稿
                    </div>
                    <textarea
                      className="field-textarea"
                      style={{ minHeight: 92, marginBottom: 8 }}
                      value={sampleRedoText}
                      onChange={(e) => setSampleRedoText(e.target.value)}
                      placeholder="写明客户新补充的要求，或者配色/字体/构图需要调整的地方..."
                    />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyAction === 'redoSample' || isWindowWorking}
                        onClick={handleSampleRedo}
                      >
                        {isWindowWorking
                          ? '当前窗口制作中，完成后可操作'
                          : busyAction === 'redoSample'
                            ? '处理中...'
                            : '补充需求并重调样稿'}
                      </button>
                    </div>
                  </div>

                  <div
                    className="sub-card sub-card-highlight"
                    style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 6, color: 'var(--ink-success)' }}>
                        {isDesignProject ? '✓ 样稿确认通过 → 精修最终成稿' : '✓ 样例确认通过 → 制作全本成稿'}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 8 }}>
                        {isDesignProject
                          ? '点击下方按钮将锁定当前视觉样稿方向，并在同项目内启动干净新窗口按既定尺寸与物理规格精修高清成稿（保存到「03_成稿/」）。'
                          : `点击下方按钮将锁死样稿画风，并在同项目内启动干净新窗口按已确认的完整页面骨架（${
                              order.skeleton?.slides.length ? `共 ${order.skeleton.slides.length} 页` : '全本'
                            }）生成全本原版（保存到「03_成稿/」）。`}
                      </div>
                      <input
                        className="field-input"
                        style={{ marginBottom: 10, height: 32, fontSize: 12 }}
                        value={fullConfirmNote}
                        onChange={(e) => setFullConfirmNote(e.target.value)}
                        placeholder="附带确认说明..."
                      />
                    </div>
                    <button
                      type="button"
                      className="btn btn-success btn-lg"
                      style={{ width: '100%' }}
                      disabled={busyAction === 'full' || isWindowWorking || !sampleReadyForReview}
                      onClick={handleProceedFullDeck}
                    >
                      <ArrowRight size={15} />
                      {isWindowWorking
                        ? '当前窗口制作中，完成后可操作'
                        : !sampleReadyForReview
                          ? '等待本轮样稿过审后启用'
                          : busyAction === 'full'
                            ? '正在启动全本制作...'
                            : '样例通过 · 制作成稿'}
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </section>
        ) : null}

        {/* TAB 4: 审核提意见（统一承载待审全本与历轮修改稿的高清预览 + 标注修改） */}
        {activeTab === 4 ? (
          <section className="studio-section">
            <div className="section-header">
              <div>
                <div className="section-title">
                  <MessageSquarePlus size={15} style={{ color: 'var(--accent-ikb)' }} />
                  全本审核与修改意见
                </div>
                <div className="section-sub">
                  点击任意页面高清放大查看，点击「+ 标注」自动在意见框插入【第 X 页】标签；审核满意结单后再正式锁定至「最终成稿」
                </div>
              </div>

              {!isReadOnlyArchive ? (
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {!isDelivered && !isWindowWorking && (order.stage === 'S4_FULL_DECK' || order.stage === 'S6_CLIENT_REVISION' || (order.stage === 'S5_WAIT_CLIENT_FEEDBACK' && !finalWatermarkPptx)) ? (
                    <button
                      type="button"
                      className="btn"
                      disabled={busyAction === 'gate'}
                      onClick={handleGate}
                    >
                      <ShieldCheck size={13} />
                      {busyAction === 'gate'
                        ? '处理中...'
                        : order.stage === 'S5_WAIT_CLIENT_FEEDBACK'
                          ? '生成/刷新审阅水印'
                          : '质量自动检查'}
                    </button>
                  ) : null}
                  {isDelivered ? (
                    <>
                      <span className="badge badge-done">✓ 已满意结单</span>
                      <button
                        type="button"
                        className="btn btn-gold"
                        onClick={() => setActiveTab(5)}
                      >
                        查看归档成稿
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-success"
                      disabled={busyAction === 'deliver' || isWindowWorking}
                      onClick={handleDeliver}
                    >
                      <CheckCircle2 size={13} />
                      {isWindowWorking
                        ? '窗口修改中...'
                        : busyAction === 'deliver'
                          ? '正在结单归档...'
                          : '审核满意 · 结单归档'}
                    </button>
                  )}
                </div>
              ) : null}
            </div>

            {/* 制作/修订进行中提示 */}
            {!isDelivered && (isWindowWorking || order.stage === 'S4_FULL_DECK') ? (
              <div className="wip-stage-box">
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {isWindowWorking ? <span className="pulse-dot" /> : null}
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--ink-warn)' }}>
                      {isWindowWorking
                        ? order.stage === 'S6_CLIENT_REVISION'
                          ? `第 ${order.revisionRound} 轮修改正在执行与重新导出预览...`
                          : '全本成稿正在制作与逐页自检中...'
                        : '当前处于「制作全本成稿中」（等待质量检查过审）'}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                      {isWindowWorking
                        ? '完成后页面将每 5 秒自动刷新最新 144 DPI 预览图，期间暂勿重复发起修改。'
                        : '若全本已完成渲染，可点击右上角「质量自动检查」刷新状态，或直接放大下方预览检查。'}
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            {/* 审核高清预览展台（点击图片全屏放大，点击「+ 标注」插入页码） */}
            {activeReviewImages.length > 0 ? (
              <div style={{ marginBottom: 16 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginBottom: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-primary)' }}>
                      {activeReviewLabel}
                    </span>
                    {!isDelivered && !isReadOnlyArchive ? (
                      <span className="badge badge-review">审阅水印保护 · 归档后自动去水印</span>
                    ) : null}
                    {hasSeparateRevPreviews ? (
                      <div className="nav-tabs" style={{ padding: 2 }}>
                        <button
                          type="button"
                          className={`nav-tab ${reviewSource === 'latest' ? 'active' : ''}`}
                          style={{ padding: '3px 9px', fontSize: 11 }}
                          onClick={() => setReviewSource('latest')}
                        >
                          第 {latestRevWithFiles!.round} 轮修改稿 ({latestRevWithFiles!.previewImages.length}页)
                        </button>
                        <button
                          type="button"
                          className={`nav-tab ${reviewSource === 'base' ? 'active' : ''}`}
                          style={{ padding: '3px 9px', fontSize: 11 }}
                          onClick={() => setReviewSource('base')}
                        >
                          初版全本 ({order.fullPreviewImages.length}页)
                        </button>
                      </div>
                    ) : null}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    {finalPptx ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-gold"
                        onClick={() => openLocal(finalPptx.absPath, 'onlyoffice', finalPptx.name)}
                      >
                        <ExternalLink size={11} />
                        ONLYOFFICE 打开编辑原稿
                      </button>
                    ) : null}
                    {!isDelivered && finalWatermarkPptx ? (
                      <a
                        className="btn btn-sm btn-primary"
                        href={mediaUrl(finalWatermarkPptx.absPath, true, finalWatermarkPptx.mtime)}
                        download
                      >
                        下载水印 PPTX
                      </a>
                    ) : null}
                    {!isDelivered && finalPdf ? (
                      <a
                        className="btn btn-sm"
                        href={mediaUrl(finalPdf.absPath, true, finalPdf.mtime)}
                        download
                      >
                        下载水印 PDF
                      </a>
                    ) : null}
                    <div className="nav-tabs" style={{ padding: 2 }}>
                      <button
                        type="button"
                        className={`nav-tab ${reviewGalleryMode === 'grid' ? 'active' : ''}`}
                        style={{ padding: '3px 8px', fontSize: 11 }}
                        title="网格大图审阅（适合逐页检查排版细节）"
                        onClick={() => setReviewGalleryMode('grid')}
                      >
                        <LayoutGrid size={12} />
                        大图网格
                      </button>
                      <button
                        type="button"
                        className={`nav-tab ${reviewGalleryMode === 'strip' ? 'active' : ''}`}
                        style={{ padding: '3px 8px', fontSize: 11 }}
                        title="单行紧凑条（留出更大输入区域）"
                        onClick={() => setReviewGalleryMode('strip')}
                      >
                        <Rows3 size={12} />
                        紧凑单行
                      </button>
                    </div>
                  </div>
                </div>

                {reviewGalleryMode === 'grid' ? (
                  <div className="slide-gallery">
                    {activeReviewImages.map((img, i) => (
                      <div
                        key={img.absPath}
                        className="slide-thumb-card"
                        onClick={() => openSlidesLightbox(activeReviewImages, i, finalPptx, '待审第')}
                        title={`点击全屏放大查看第 ${i + 1} 页`}
                      >
                        <img
                          className="slide-thumb-img"
                          src={mediaUrl(img.absPath, false, img.mtime)}
                          alt={`第 ${i + 1} 页`}
                          loading="lazy"
                        />
                        <div className="slide-thumb-footer">
                          <span>第 {i + 1} 页</span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
                              title="全屏放大查看"
                              onClick={(e) => {
                                e.stopPropagation();
                                openSlidesLightbox(activeReviewImages, i, finalPptx, '待审第');
                              }}
                            >
                              <Eye size={11} />
                              放大
                            </button>
                            {!isReadOnlyArchive ? (
                              <button
                                type="button"
                                className="btn btn-sm btn-gold"
                                style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
                                title={`插入【第 ${i + 1} 页】到下方修改框`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const tag = `【第 ${i + 1} 页】`;
                                  setRevisionText((prev) => (prev ? `${prev}\n${tag} ` : `${tag} `));
                                  setTimeout(() => revTextareaRef.current?.focus(), 0);
                                }}
                              >
                                + 标注
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 10, overflowX: 'auto', padding: '10px 12px', background: 'var(--bg-stage)', border: '1px solid var(--border-hairline)', borderRadius: 6 }}>
                    {activeReviewImages.map((img, i) => (
                      <div
                        key={img.absPath}
                        className="slide-thumb-card"
                        style={{ width: 176, flexShrink: 0 }}
                        onClick={() => openSlidesLightbox(activeReviewImages, i, finalPptx, '待审第')}
                        title={`点击全屏放大查看第 ${i + 1} 页`}
                      >
                        <img
                          src={mediaUrl(img.absPath, false, img.mtime)}
                          alt={`第 ${i + 1} 页`}
                          className="slide-thumb-img"
                          loading="lazy"
                        />
                        <div className="slide-thumb-footer" style={{ padding: '5px 7px' }}>
                          <span>第 {i + 1} 页</span>
                          {!isReadOnlyArchive ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-gold"
                              style={{ height: 20, padding: '0 6px', fontSize: 10.5 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                const tag = `【第 ${i + 1} 页】`;
                                setRevisionText((prev) => (prev ? `${prev}\n${tag} ` : `${tag} `));
                                setTimeout(() => revTextareaRef.current?.focus(), 0);
                              }}
                            >
                              + 标注
                            </button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : order.fullOverviewImage ? (
              <div
                className="overview-banner"
                style={{ marginBottom: 14 }}
                onClick={() =>
                  onOpenLightbox(
                    [
                      {
                        title: `${order.topic} · 全本待审总览图`,
                        imagePath: order.fullOverviewImage!.absPath,
                        openPath: finalPptx?.absPath,
                      },
                    ],
                    0,
                  )
                }
              >
                <img src={mediaUrl(order.fullOverviewImage.absPath, false, order.fullOverviewImage.mtime)} alt="全本待审总览图" />
              </div>
            ) : (
              <div
                className="sub-card"
                style={{ marginBottom: 14, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12.5, padding: 20 }}
              >
                暂未产出可预览的全本图片。请先在「样稿与确认」通过样稿并启动全本制作。
              </div>
            )}

            {!isReadOnlyArchive ? (
              <>
              <div className="sub-card" style={{ marginBottom: 14 }}>
                <textarea
                  ref={revTextareaRef}
                  className="field-textarea"
                  style={{ minHeight: 150, marginBottom: 10 }}
                  value={revisionText}
                  onChange={(e) => setRevisionText(e.target.value)}
                  placeholder="在这里逐条输入修改意见，例如：&#10;【第 5 页】把当前医疗 29 家数字并入 616 家大盘，各省份同步相加&#10;【全本】去掉页脚多余英文，标题文案改成大白话..."
                />

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => revInputRef.current?.click()}
                    >
                      <Upload size={12} />
                      附带手改文件 / 截图参考
                    </button>
                    <input
                      ref={revInputRef}
                      type="file"
                      multiple
                      hidden
                      onChange={(e) => {
                        const arr: File[] = [];
                        if (e.target.files) {
                          for (let i = 0; i < e.target.files.length; i += 1) {
                            const f = e.target.files.item(i);
                            if (f) arr.push(f);
                          }
                        }
                        setRevFiles(arr);
                      }}
                    />
                    {revFiles.map((f) => (
                      <span key={f.name} className="badge badge-gold">
                        {f.name}
                      </span>
                    ))}

                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 11.5,
                        color: 'var(--ink-warn)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isHandEdited}
                        onChange={(e) => setIsHandEdited(e.target.checked)}
                      />
                      包含人工手改稿（严禁脚本覆盖原文件）
                    </label>

                    <select
                      className="field-select"
                      style={{ width: 205, height: 28, fontSize: 11.5 }}
                      value={runModel}
                      onChange={(e) => {
                        const next = e.target.value;
                        setRunModel(next);
                        setRunEffort((prev) => resolveEffortOnModelChange(next, prev));
                      }}
                      title="指定本轮修改使用的模型"
                    >
                      {STUDIO_MODEL_OPTIONS.map((opt) => (
                        <option key={opt.value || 'auto'} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <select
                      className="field-select"
                      style={{ width: 115, height: 28, fontSize: 11.5 }}
                      value={runEffort}
                      disabled={!runModel}
                      onChange={(e) => setRunEffort(e.target.value)}
                    >
                      {STUDIO_EFFORT_OPTIONS.map((opt) => (
                        <option
                          key={opt.value || 'auto'}
                          value={opt.value}
                          disabled={!isEffortAllowedForModel(runModel, opt.value)}
                        >
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busyAction === 'revise' || isWindowWorking}
                    onClick={handleSubmitRevision}
                  >
                    {isWindowWorking
                      ? '窗口正在执行任务，请等待完成后提交'
                      : busyAction === 'revise'
                        ? '正在提交改稿...'
                        : `发起第 ${order.revisionRound + 1} 轮审核修改`}
                  </button>
                </div>
              </div>

              <div
                className="sub-card sub-card-highlight"
                style={{
                  marginBottom: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 14,
                  flexWrap: 'wrap',
                }}
              >
                {isDelivered ? (
                  <>
                    <div style={{ flex: 1, minWidth: 260 }}>
                      <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--ink-success)', marginBottom: 4 }}>
                        ✓ 本项目已审核满意并结单归档
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        最终成品已去除审阅水印并归档至对应项目目录；如需查看纯净成稿、导出或本地微调，可前往「最终成稿」页签。
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-gold"
                      onClick={() => setActiveTab(5)}
                    >
                      前往最终成稿
                    </button>
                  </>
                ) : (
                  <>
                    <div style={{ flex: 1, minWidth: 260 }}>
                      <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--ink-success)', marginBottom: 4 }}>
                        ✓ 审核满意，无需继续修改？直接结单归档
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        确认当前成稿已达交付标准后，点击右侧按钮将自动去除审阅水印、从无损原件重导纯净终版并标记项目归档完成。
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-success btn-lg"
                      disabled={busyAction === 'deliver' || isWindowWorking}
                      onClick={handleDeliver}
                    >
                      <CloudUpload size={15} />
                      {isWindowWorking
                        ? '窗口修改中，完成后可结单'
                        : busyAction === 'deliver'
                          ? '正在结单归档...'
                          : '审核满意 · 去水印结单归档'}
                    </button>
                  </>
                )}
              </div>
              </>
            ) : null}

            {order.revisions.length > 0 ? (
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 6 }}>
                  历史修改记录 ({order.revisions.length} 轮)
                </div>
                {order.revisions.map((rev) => (
                  <details key={rev.round} className="sub-card" style={{ marginBottom: 8 }}>
                    <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: 12.5 }}>
                      第 {rev.round} 轮修改记录 · 交付文件 {rev.files.length} 个
                    </summary>
                    <pre
                      style={{
                        marginTop: 8,
                        fontSize: 11.5,
                        color: 'var(--text-secondary)',
                        whiteSpace: 'pre-wrap',
                        fontFamily: 'inherit',
                      }}
                    >
                      {rev.feedbackText || '无文本记录'}
                    </pre>
                    {rev.files.map((f) => (
                      <div key={f.absPath} className="file-row" style={{ marginTop: 6 }}>
                        <span className="file-row-name">{f.name}</span>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {f.isPptx ? (
                            <button
                              type="button"
                              className="btn btn-sm btn-gold"
                              onClick={() => openLocal(f.absPath, 'onlyoffice', f.name)}
                            >
                              ONLYOFFICE
                            </button>
                          ) : null}
                          <a className="btn btn-sm" href={mediaUrl(f.absPath, true)} download>
                            下载
                          </a>
                        </div>
                      </div>
                    ))}
                  </details>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', padding: 12 }}>
                暂无历史修订记录。
              </div>
            )}
          </section>
        ) : null}

        {/* TAB 5: 最终成稿（仅在审核满意归档后正式加载展示） */}
        {activeTab === 5 ? (
          <section className="studio-section">
            <div className="section-header">
              <div>
                <div className="section-title">
                  <ShieldCheck size={15} style={{ color: 'var(--accent-ikb)' }} />
                  最终成稿归档区
                  {isDelivered || isReadOnlyArchive ? (
                    <span className="badge badge-done" style={{ marginLeft: 4 }}>正式交付版 · 已去水印</span>
                  ) : null}
                </div>
                <div className="section-sub">
                  {isDelivered || isReadOnlyArchive
                    ? '已审核满意并自动清除审阅水印的正式交付成品，支持高清查看、ONLYOFFICE 打开或下载归档'
                    : '审核满意并完成结单归档后，系统将自动去除审阅水印并重新导出无水印正式成品锁定于此'}
                </div>
              </div>

              {!isReadOnlyArchive && isDelivered ? (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-success"
                    disabled={busyAction === 'deliver' || isWindowWorking}
                    title="重新执行去水印归档与可选备份目录同步"
                    onClick={handleDeliver}
                  >
                    <CloudUpload size={13} />
                    {busyAction === 'deliver' ? '同步归档中...' : '已结单 · 重新同步归档'}
                  </button>
                </div>
              ) : null}
            </div>

            {!isDelivered && !isReadOnlyArchive ? (
              <div
                className="sub-card"
                style={{
                  padding: '36px 24px',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <span className="badge badge-review">尚未结单归档 · 当前阶段：{order.stageLabel}</span>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text-primary)' }}>
                  初稿预览与修订调整请统一在「05 审核提意见」进行
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', maxWidth: 520, lineHeight: 1.7 }}>
                  审核期间所有预览图、PDF 与外发副本均自动加注审阅水印，避免未终审版本外流。「最终成稿」在审核满意归档前不预加载草稿图；确认无误并点击「审核满意 · 结单归档」后，系统将自动移除水印并重新导出无水印正式交付版锁定于此。
                </div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setActiveTab(4)}
                  >
                    前往「05 审核提意见」预览与修改
                  </button>
                  {finalFiles.length > 0 ? (
                    <button
                      type="button"
                      className="btn btn-success"
                      disabled={busyAction === 'deliver' || isWindowWorking}
                      onClick={handleDeliver}
                    >
                      <CloudUpload size={14} />
                      {isWindowWorking
                        ? '窗口修改中...'
                        : busyAction === 'deliver'
                          ? '正在结单归档...'
                          : '已满意 · 立即结单归档'}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : (
              <>
                {order.fullOverviewImage && finalPreviewImages.length === 0 ? (
                  <div
                    className="overview-banner"
                    style={{ marginBottom: 14 }}
                    onClick={() =>
                      onOpenLightbox(
                        [
                          {
                            title: `${order.topic} · 全本总览图`,
                            imagePath: order.fullOverviewImage!.absPath,
                            openPath: finalPptx?.absPath,
                          },
                        ],
                        0,
                      )
                    }
                  >
                    <img src={mediaUrl(order.fullOverviewImage.absPath, false, order.fullOverviewImage.mtime)} alt="全本总览" />
                  </div>
                ) : null}

                {finalPreviewImages.length > 0 ? (
                  <div className="slide-gallery" style={{ marginBottom: 14 }}>
                    {finalPreviewImages.map((img, idx) => (
                      <div
                        key={img.absPath}
                        className="slide-thumb-card"
                        onClick={() => openSlidesLightbox(finalPreviewImages, idx, finalPptx, '成品第')}
                      >
                        <img className="slide-thumb-img" src={mediaUrl(img.absPath, false, img.mtime)} alt={img.name} loading="lazy" />
                        <div className="slide-thumb-footer">
                          <span>第 {idx + 1} 页</span>
                          <span className="mono">{img.name}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    className="sub-card"
                    style={{ marginBottom: 12, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12.5, padding: 24 }}
                  >
                    归档目录内暂未检测到逐页 PNG 预览图，可直接打开下方 PPTX 或 PDF 交付件。
                  </div>
                )}

                {finalFiles
                  .filter(
                    (f) =>
                      !isWatermarkPreviewPptx(f.name) &&
                      (f.isPptx || f.isPdf || /(总览|全览)/i.test(f.name)),
                  )
                  .map((f) => (
                    <div key={f.absPath} className="file-row">
                      <div className="file-row-info">
                        <div className="file-row-name">
                          {f.name}{' '}
                          <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            ({formatSize(f.size)})
                          </span>
                        </div>
                        <div className="file-row-path">{f.absPath}</div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        {f.isPptx ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-gold"
                            onClick={() => openLocal(f.absPath, 'onlyoffice', f.name)}
                          >
                            <ExternalLink size={11} />
                            ONLYOFFICE 打开
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => openLocal(f.absPath, 'explorer', f.name)}
                        >
                          <FolderOpen size={11} />
                          打开目录
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={async () => {
                            await navigator.clipboard?.writeText(f.absPath);
                            onNotifyToast('success', '已复制完整文件路径');
                          }}
                        >
                          <Copy size={11} />
                          复制路径
                        </button>
                        <a className="btn btn-sm" href={mediaUrl(f.absPath, true)} download>
                          下载
                        </a>
                      </div>
                    </div>
                  ))}
              </>
            )}
          </section>
        ) : null}
      </div>

      {showTemplatePicker && !isReadOnlyArchive ? (
        <TemplatePickerModal
          templates={templates}
          selectedId={order.templateSelection?.id}
          onSelect={async (sel) => {
            setShowTemplatePicker(false);
            try {
              const updated = await updateOrderApi(order.slug, {
                templateSelection: sel,
                styleLock: sel.name,
              });
              setStyleLockDraft(sel.name);
              onOrderUpdated(updated);
              onNotifyToast('success', `已绑定模板「${sel.name}」`);
            } catch (e) {
              onNotifyToast('error', (e as Error).message);
            }
          }}
          onClose={() => setShowTemplatePicker(false)}
          onOpenLightbox={onOpenLightbox}
        />
      ) : null}
    </main>
  );
};
