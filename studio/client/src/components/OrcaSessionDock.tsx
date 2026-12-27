import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  Cpu,
  ExternalLink,
  Layers,
  RefreshCw,
} from 'lucide-react';
import {
  isEffortAllowedForModel,
  resolveEffortOnModelChange,
  STUDIO_EFFORT_OPTIONS,
  STUDIO_MODEL_OPTIONS,
  type OrderDetail,
  type ProjectType,
} from '@shared/types';
import {
  activateOrcaWindowApi,
  launchOrderAgentApi,
  updateOrderApi,
} from '../api';
import { AnimatedNumber } from './ui/AnimatedNumber';
import { BorderTrail } from './ui/BorderTrail';

interface OrcaSessionDockProps {
  workspaceType?: ProjectType;
  order: OrderDetail | null;
  jobLogs: string[];
  onOrderUpdated: (next: OrderDetail) => void;
  onRefresh?: () => void;
  onJumpStageTab?: (tabIdx: number) => void;
  onNotifyToast: (type: 'success' | 'error', msg: string) => void;
}

interface ProgressStepInfo {
  tabIdx: number;
  code: string;
  title: string;
  detail: string;
  state: 'done' | 'current' | 'pending';
}

function computeProgressMetrics(
  order: OrderDetail | null,
  workspaceType: ProjectType = 'ppt',
): {
  percent: number;
  currentStepIdx: number;
  headline: string;
  caption: string;
  steps: ProgressStepInfo[];
} {
  const isDesign = order ? order.projectType === 'design' : workspaceType === 'design';
  if (!order) {
    if (isDesign) {
      return {
        percent: 0,
        currentStepIdx: 0,
        headline: '准备新建视觉设计',
        caption: '填好需求、规格并勾选高审美工具包，免骨架直出样稿',
        steps: [
          { tabIdx: 0, code: '01', title: '需求与工具挂载', detail: '选品类规格与高审美工具包', state: 'current' },
          { tabIdx: 1, code: '02', title: '素材核验入库', detail: '上传原图、Logo 与参考图', state: 'pending' },
          { tabIdx: 3, code: '03', title: '直出多方案样稿', detail: '跳过骨架，直接产出视觉样稿', state: 'pending' },
          { tabIdx: 4, code: '04', title: '审核反馈修订', detail: '按修改意见迭代与水印审核', state: 'pending' },
          { tabIdx: 5, code: '05', title: '高清成稿归档', detail: '输出无水印成稿至 design_projects/', state: 'pending' },
        ],
      };
    }
    return {
      percent: 0,
      currentStepIdx: 0,
      headline: '准备新建项目',
      caption: '在中间填好主题与参考风格后即可启动',
      steps: [
        { tabIdx: 0, code: '01', title: '需求与风格定调', detail: '填写主题、口径与参考模板', state: 'current' },
        { tabIdx: 1, code: '02', title: '素材核验入库', detail: '上传客户原稿与图片素材', state: 'pending' },
        { tabIdx: 2, code: '03', title: '页面骨架确认', detail: '确认逐页结论标题与样稿页', state: 'pending' },
        { tabIdx: 3, code: '04', title: '样稿制作确认', detail: '核对 3 页 144 DPI 样稿质感', state: 'pending' },
        { tabIdx: 4, code: '05', title: '审核反馈修订', detail: '按修改意见迭代与质检', state: 'pending' },
        { tabIdx: 5, code: '06', title: '最终成稿交付', detail: '导出原生 PPTX、PDF 并归档', state: 'pending' },
      ],
    };
  }

  const stageProgressMap: Record<string, { stepIdx: number; pct: number }> = {
    S1_INTAKE_OUTLINE: { stepIdx: 2, pct: 25 },
    S1B_WAIT_SKELETON_APPROVAL: { stepIdx: 2, pct: 42 },
    S2_P1P2_SAMPLE: { stepIdx: 3, pct: 55 },
    S3_WAIT_P1P2_APPROVAL: { stepIdx: 3, pct: 68 },
    S4_FULL_DECK: { stepIdx: 4, pct: 80 },
    S5_WAIT_CLIENT_FEEDBACK: { stepIdx: 4, pct: 88 },
    S6_CLIENT_REVISION: { stepIdx: 4, pct: 92 },
    S7_DELIVERED: { stepIdx: 6, pct: 100 },
  };

  const mapped = stageProgressMap[order.stage] || { stepIdx: 0, pct: 15 };
  const isDelivered = order.stage === 'S7_DELIVERED' || order.source === 'archive';
  const assetCount = order.rawFiles.length + order.assetFiles.length;
  const skelCount = order.skeleton?.slides.length || order.skeletonPageCount || 0;
  const sampleCount = order.samplePreviewImages.length;
  const fullCount = order.fullPreviewImages.length;
  const finalPptxExists = order.fullFiles.some((f) => f.isPptx) || order.revisions.some((r) => r.files.some((f) => f.isPptx));

  const rawSteps: Array<{ tabIdx: number; code: string; title: string; detail: string }> = [
    {
      tabIdx: 0,
      code: '01',
      title: isDesign ? '需求与工具挂载' : '需求与风格定调',
      detail: order.designCategory || order.templateSelection?.name || order.styleLock || '已建单',
    },
    {
      tabIdx: 1,
      code: '02',
      title: '素材核验入库',
      detail: assetCount > 0 ? `原稿 ${order.rawFiles.length} 份 · 素材 ${order.assetFiles.length} 项` : '暂未上传附件',
    },
    ...(isDesign
      ? []
      : [
          {
            tabIdx: 2,
            code: '03',
            title: '页面骨架确认',
            detail:
              skelCount > 0
                ? `已规划 ${skelCount} 页${order.selectedSamplePages.length ? ` · 选样 ${order.selectedSamplePages.length} 页` : ''}`
                : isDelivered
                  ? '已完成大纲与结构确认'
                  : '待生成页面骨架',
          },
        ]),
    {
      tabIdx: 3,
      code: isDesign ? '03' : '04',
      title: isDesign ? '直出视觉样稿确认' : '样稿制作确认',
      detail:
        sampleCount > 0
          ? `已出样稿预览 ${sampleCount} ${isDesign ? '张' : '页'}`
          : isDelivered
            ? '已完成风格定调'
            : '待生成样稿预览',
    },
    {
      tabIdx: 4,
      code: isDesign ? '04' : '05',
      title: '审核反馈修订',
      detail: order.revisionRound > 0 ? `已完成 ${order.revisionRound} 轮修订` : isDelivered ? '已审核通过' : '待审核或直通交付',
    },
    {
      tabIdx: 5,
      code: isDesign ? '05' : '06',
      title: '最终成稿交付',
      detail: isDelivered
        ? `已交付归档${fullCount > 0 ? ` · ${fullCount} ${isDesign ? '张' : '页'}预览` : ''}`
        : finalPptxExists || fullCount > 0
          ? `已出成稿${fullCount > 0 ? ` · ${fullCount} ${isDesign ? '张' : '页'}预览` : ''}`
          : '待高清成稿输出',
    },
  ];

  const steps: ProgressStepInfo[] = rawSteps.map((s) => {
    let state: 'done' | 'current' | 'pending' = 'pending';
    if (isDelivered) {
      state = 'done';
    } else if (s.tabIdx < mapped.stepIdx) {
      state = 'done';
    } else if (s.tabIdx === mapped.stepIdx) {
      state = 'current';
    }
    return { ...s, state };
  });

  const headline = isDelivered ? '已交付归档' : order.stageLabel;
  const caption = isDelivered
    ? '成稿与预览已完整留档，可随时复用风格新建'
    : order.stage === 'S1B_WAIT_SKELETON_APPROVAL' ||
        order.stage === 'S3_WAIT_P1P2_APPROVAL' ||
        order.stage === 'S5_WAIT_CLIENT_FEEDBACK'
      ? '本阶段质检已通过，等待你在左侧工作区确认'
      : '点击下方任意阶段节点可直达对应工作区';

  return {
    percent: isDelivered ? 100 : mapped.pct,
    currentStepIdx: mapped.stepIdx,
    headline,
    caption,
    steps,
  };
}

export const OrcaSessionDock: React.FC<OrcaSessionDockProps> = ({
  workspaceType = 'ppt',
  order,
  jobLogs,
  onOrderUpdated,
  onRefresh,
  onJumpStageTab,
  onNotifyToast,
}) => {
  const [modelDraft, setModelDraft] = useState('');
  const [effortDraft, setEffortDraft] = useState('');
  const [switchingModel, setSwitchingModel] = useState(false);

  useEffect(() => {
    setModelDraft(order?.preferredModel || '');
    setEffortDraft(order?.preferredEffort || '');
  }, [order?.slug, order?.preferredModel, order?.preferredEffort]);

  const isWorking = Boolean(
    order &&
      order.source === 'order' &&
      ((order.orcaLive?.agentState || '').toLowerCase() === 'working' ||
        (order.orcaLive?.worktreeStatus || '').toLowerCase() === 'working'),
  );

  const isDelivered = Boolean(order && (order.stage === 'S7_DELIVERED' || order.source === 'archive'));
  const progress = computeProgressMetrics(order, workspaceType);

  const radius = 23;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress.percent / 100);

  const handleActivate = async () => {
    if (!order) return;
    try {
      await activateOrcaWindowApi(order.slug);
      onNotifyToast('success', '已切到该项目的独立制作窗口');
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    }
  };

  const handleSaveModelPref = async () => {
    if (!order || order.source === 'archive') return;
    setSwitchingModel(true);
    try {
      const updated = await updateOrderApi(order.slug, {
        preferredModel: modelDraft,
        preferredEffort: effortDraft,
      });
      onOrderUpdated(updated);
      onNotifyToast(
        'success',
        modelDraft ? `已设置后续偏好模型：${modelDraft}` : '已恢复阶段默认模型',
      );
    } catch (err) {
      onNotifyToast('error', (err as Error).message);
    } finally {
      setSwitchingModel(false);
    }
  };

  const handleSwitchModelAndResume = async () => {
    if (!order || order.source === 'archive' || isWorking) return;
    setSwitchingModel(true);
    try {
      const updated = await updateOrderApi(order.slug, {
        preferredModel: modelDraft,
        preferredEffort: effortDraft,
      });
      const res = await launchOrderAgentApi(order.slug, {
        focusWindow: true,
        model: modelDraft,
        effort: effortDraft,
      });
      onOrderUpdated(res.order || updated);
      const label =
        STUDIO_MODEL_OPTIONS.find((m) => m.value === modelDraft)?.label ||
        modelDraft ||
        '自动路由模型';
      onNotifyToast('success', `已切换至「${label}」并继续制作`);
    } catch (err) {
      onNotifyToast('error', (err as Error).message);
    } finally {
      setSwitchingModel(false);
    }
  };

  const isDesignMode = order ? order.projectType === 'design' : workspaceType === 'design';
  const assetTotal = order ? order.rawFiles.length + order.assetFiles.length : 0;
  const skelPages = order ? order.skeleton?.slides.length || order.skeletonPageCount || 0 : 0;
  const toolkitCount = order ? (order.selectedToolkits || []).length : 0;
  const samplePages = order ? order.samplePreviewImages.length : 0;
  const fullPages = order ? order.fullPreviewImages.length : 0;

  return (
    <aside className="orca-dock">
      {/* 1. Header */}
      <div className="dock-section" style={{ paddingBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <span style={{ fontWeight: 700, fontSize: 13.5, letterSpacing: '-0.01em' }}>
              当前制作进度
            </span>
            <span className={`badge ${isDelivered ? 'badge-done' : isWorking ? 'badge-working' : 'badge-stage'}`}>
              {progress.percent}%
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {order?.worktreeId ? (
              <button
                type="button"
                className="btn-icon-ghost"
                onClick={handleActivate}
                title="切到独立制作窗口"
                aria-label="切到独立制作窗口"
              >
                <ExternalLink size={13} />
              </button>
            ) : null}
            {onRefresh ? (
              <button
                type="button"
                className="btn-icon-ghost"
                title="刷新当前进度"
                aria-label="刷新当前进度"
                onClick={onRefresh}
              >
                <RefreshCw size={13} />
              </button>
            ) : null}
          </div>
        </div>

        {/* 2. Visual Progress Ring Hero */}
        <div className={`progress-hero atelier-progress-hero ${isWorking ? 'working' : isDelivered ? 'done' : ''}`}>
          {isWorking ? <BorderTrail size={68} tone="amber" duration={4.2} /> : null}
          <div className="progress-ring-wrap">
            <svg className="progress-ring-svg" viewBox="0 0 56 56" aria-hidden="true">
              <circle className="progress-ring-track" cx="28" cy="28" r={radius} />
              <circle
                className={`progress-ring-fill ${isDelivered ? 'done' : isWorking ? 'working' : ''}`}
                cx="28"
                cy="28"
                r={radius}
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <div className="progress-ring-label">
              <AnimatedNumber value={progress.percent} suffix="%" />
            </div>
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontWeight: 700,
                fontSize: 13,
                color: isWorking
                  ? 'var(--ink-warn)'
                  : isDelivered
                    ? 'var(--ink-success)'
                    : 'var(--text-primary)',
              }}
            >
              {isWorking ? <span className="pulse-dot" /> : null}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {isWorking ? `正在执行 · ${progress.headline}` : progress.headline}
              </span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 3, lineHeight: 1.45 }}>
              {order?.orcaLive?.comment || progress.caption}
            </div>
          </div>
        </div>

        {/* 3. 2x2 Tangible Artifact Readiness Strip */}
        {order ? (
          <div className="progress-metrics-grid">
            <div className="progress-metric-tile">
              <span className="progress-metric-val">{assetTotal}</span>
              <span className="progress-metric-lbl">原始素材项</span>
            </div>
            <div className="progress-metric-tile">
              <span className="progress-metric-val">
                {isDesignMode
                  ? toolkitCount > 0
                    ? `${toolkitCount} 项`
                    : '—'
                  : skelPages > 0
                    ? `${skelPages} 页`
                    : '—'}
              </span>
              <span className="progress-metric-lbl">{isDesignMode ? '已挂工具包' : '页面骨架'}</span>
            </div>
            <div className="progress-metric-tile">
              <span className="progress-metric-val">
                {samplePages > 0 ? `${samplePages} ${isDesignMode ? '张' : '页'}` : '—'}
              </span>
              <span className="progress-metric-lbl">样稿预览图</span>
            </div>
            <div className="progress-metric-tile">
              <span className="progress-metric-val">
                {fullPages > 0 ? `${fullPages} ${isDesignMode ? '张' : '页'}` : '—'}
              </span>
              <span className="progress-metric-lbl">成稿预览图</span>
            </div>
          </div>
        ) : null}
      </div>

      {/* 4. Interactive 6-Stage Vertical Timeline */}
      <div className="dock-scroll">
        <div
          className="mono"
          style={{
            fontSize: 10.5,
            fontWeight: 600,
            color: 'var(--text-muted)',
            letterSpacing: '0.06em',
            padding: '2px 4px 4px',
          }}
        >
          {progress.steps.length} 步制作流水线
        </div>
        <div className="progress-timeline">
          {progress.steps.map((step, idx) => {
            const isLast = idx === progress.steps.length - 1;
            const isActiveWorking = step.state === 'current' && isWorking;
            return (
              <button
                key={step.code}
                type="button"
                className={`timeline-step ${step.state} ${isActiveWorking ? 'working' : ''}`}
                disabled={!order || !onJumpStageTab}
                onClick={() => {
                  if (order && onJumpStageTab) onJumpStageTab(step.tabIdx);
                }}
              >
                <div className="timeline-rail-col">
                  <span
                    className={`timeline-node ${
                      step.state === 'done'
                        ? 'done'
                        : isActiveWorking
                          ? 'working'
                          : step.state === 'current'
                            ? 'current'
                            : ''
                    }`}
                  >
                    {step.state === 'done' ? <Check size={11} strokeWidth={2.5} /> : step.code}
                  </span>
                  {!isLast ? (
                    <span className={`timeline-connector ${step.state === 'done' ? 'done' : ''}`} />
                  ) : null}
                </div>

                <div className="timeline-content">
                  <div className="timeline-title-row">
                    <span className="timeline-title">{step.title}</span>
                    {step.state === 'current' && order ? (
                      <span className={`badge ${isActiveWorking ? 'badge-working' : 'badge-stage'}`} style={{ fontSize: 10 }}>
                        {isActiveWorking ? '执行中' : '当前'}
                      </span>
                    ) : null}
                  </div>
                  <div className="timeline-sub">{step.detail}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 5. Collapsible Model & Window Controls (only for active orders) */}
      {order && order.source === 'order' ? (
        <details className="dock-drawer">
          <summary>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Cpu size={12} />
              模型与会话控制
            </span>
            <ChevronDown size={13} />
          </summary>
          <div className="dock-drawer-body">
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 86px', gap: 6, marginBottom: 6 }}>
              <select
                className="field-select"
                style={{ height: 28, fontSize: 11.5 }}
                value={modelDraft}
                onChange={(e) => {
                  const next = e.target.value;
                  setModelDraft(next);
                  setEffortDraft((prev) => resolveEffortOnModelChange(next, prev));
                }}
                disabled={switchingModel}
              >
                {STUDIO_MODEL_OPTIONS.map((opt) => (
                  <option key={opt.value || 'auto'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                className="field-select"
                style={{ height: 28, fontSize: 11.5 }}
                value={effortDraft}
                onChange={(e) => setEffortDraft(e.target.value)}
                disabled={switchingModel || !modelDraft}
              >
                {STUDIO_EFFORT_OPTIONS.map((opt) => (
                  <option
                    key={opt.value || 'auto'}
                    value={opt.value}
                    disabled={!isEffortAllowedForModel(modelDraft, opt.value)}
                  >
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ flex: 1, height: 26, fontSize: 11 }}
                disabled={switchingModel}
                onClick={handleSaveModelPref}
              >
                仅保存
              </button>
              <button
                type="button"
                className="btn btn-sm btn-gold"
                style={{ flex: 1.5, height: 26, fontSize: 11 }}
                disabled={switchingModel || isWorking || !order.worktreeId}
                onClick={handleSwitchModelAndResume}
              >
                {switchingModel ? '切换中...' : isWorking ? '制作中' : '切换并继续'}
              </button>
            </div>
          </div>
        </details>
      ) : null}

      {/* 6. Collapsible Execution Logs Drawer (collapsed by default!) */}
      <details className="dock-drawer">
        <summary>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Layers size={12} />
            后台执行日志
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
              {jobLogs.length}
            </span>
            <ChevronDown size={13} />
          </span>
        </summary>
        <div className="dock-drawer-body">
          <div className="log-box" style={{ maxHeight: 160 }}>
            {jobLogs.length > 0 ? jobLogs.join('\n') : '暂无执行日志'}
          </div>
        </div>
      </details>
    </aside>
  );
};
