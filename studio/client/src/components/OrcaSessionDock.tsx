import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  ExternalLink,
  Layers,
  RefreshCw,
  Terminal,
} from 'lucide-react';
import {
  STUDIO_EFFORT_OPTIONS,
  STUDIO_MODEL_OPTIONS,
  type OrderDetail,
} from '@shared/types';
import {
  activateOrcaWindowApi,
  launchOrderAgentApi,
  updateOrderApi,
} from '../api';

interface OrcaSessionDockProps {
  order: OrderDetail | null;
  jobLogs: string[];
  onOrderUpdated: (next: OrderDetail) => void;
  onRefresh?: () => void;
  onNotifyToast: (type: 'success' | 'error', msg: string) => void;
}

export const OrcaSessionDock: React.FC<OrcaSessionDockProps> = ({
  order,
  jobLogs,
  onOrderUpdated,
  onRefresh,
  onNotifyToast,
}) => {
  const [modelDraft, setModelDraft] = useState('');
  const [effortDraft, setEffortDraft] = useState('');
  const [switchingModel, setSwitchingModel] = useState(false);

  useEffect(() => {
    setModelDraft(order?.preferredModel || '');
    setEffortDraft(order?.preferredEffort || '');
  }, [order?.slug, order?.preferredModel, order?.preferredEffort]);

  if (!order) {
    return (
      <aside className="orca-dock">
        <div className="dock-section">
          <div style={{ fontWeight: 600 }}>Agent 执行与交接面板</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
            在左侧选择一个项目，即可查看当前 Runner 状态、模型配置与 HANDOFF.md 交接指令。
          </div>
        </div>
      </aside>
    );
  }

  const isWorking =
    order.source === 'order' &&
    ((order.orcaLive?.agentState || '').toLowerCase() === 'working' ||
      (order.orcaLive?.worktreeStatus || '').toLowerCase() === 'working');
  const isWaitingConfirm =
    order.source === 'order' &&
    !isWorking &&
    (order.stage === 'S1B_WAIT_SKELETON_APPROVAL' ||
      order.stage === 'S3_WAIT_P1P2_APPROVAL' ||
      order.stage === 'S5_WAIT_CLIENT_FEEDBACK');

  const workingCount = order.orcaLive?.workingAgentCount ?? 0;

  const handleActivate = async () => {
    try {
      await activateOrcaWindowApi(order.slug);
      onNotifyToast('success', '已发送焦点切换指令到执行引擎');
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
        modelDraft ? `已设置后续阶段偏好模型：${modelDraft}` : '已恢复阶段默认推荐模型',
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
      onNotifyToast('success', `已切换至「${label}」并接力继续制作`);
    } catch (err) {
      onNotifyToast('error', (err as Error).message);
    } finally {
      setSwitchingModel(false);
    }
  };

  const activeModel = order.lastSessionModel || order.preferredModel;
  const activeEffort = order.lastSessionEffort || order.preferredEffort;
  const activeModelLabel =
    STUDIO_MODEL_OPTIONS.find((m) => m.value === activeModel)?.label ||
    activeModel ||
    '按阶段默认调度';
  const activeEffortLabel =
    STUDIO_EFFORT_OPTIONS.find((e) => e.value === activeEffort)?.label || activeEffort;
  const activeModelShort = activeModelLabel.replace(/\s*[（(].*$/, '');
  const activeEffortShort = activeEffortLabel
    ? activeEffortLabel.replace(/\s*[（(].*$/, '')
    : '';

  const latestSession =
    order.sessions && order.sessions.length > 0
      ? order.sessions[order.sessions.length - 1]
      : null;

  return (
    <aside className="orca-dock">
      {/* 1. 独立制作窗口实时状态 */}
      <div className="dock-section">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
            <Terminal size={14} style={{ color: 'var(--accent-gold)' }} />
            Runner 与交接状态
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {onRefresh ? (
              <button
                type="button"
                className="btn btn-sm"
                style={{ height: 24, padding: '0 6px' }}
                title="立即刷新窗口状态"
                onClick={onRefresh}
              >
                <RefreshCw size={11} />
              </button>
            ) : null}
            {order.worktreeId ? (
              <button type="button" className="btn btn-sm btn-gold" onClick={handleActivate}>
                <ExternalLink size={11} />
                切到该窗口
              </button>
            ) : null}
          </div>
        </div>

        {/* 醒目运行主状态卡片 */}
        <div
          style={{
            marginTop: 10,
            padding: '10px 11px',
            borderRadius: 4,
            border: isWorking
              ? '1px solid var(--border-warn)'
              : isWaitingConfirm
                ? '1px solid var(--border-success)'
                : '1px solid var(--border-hairline)',
            background: isWorking
              ? 'var(--bg-warn)'
              : isWaitingConfirm
                ? 'var(--bg-success)'
                : 'var(--bg-elevated)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            {isWorking ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600, fontSize: 12.5, color: 'var(--ink-warn)' }}>
                <span className="pulse-dot" />
                独立窗口正在制作中
              </span>
            ) : isWaitingConfirm ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 12.5, color: 'var(--ink-success)' }}>
                <CheckCircle2 size={13} />
                本阶段已完成 · 待你确认
              </span>
            ) : order.source === 'archive' ? (
              <span style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--ink-success)' }}>
                历史归档成品（只读）
              </span>
            ) : (
              <span style={{ fontWeight: 600, fontSize: 12.5, color: 'var(--text-primary)' }}>
                当前 Runner：{order.runnerMode || 'manual'}
              </span>
            )}
            {order.orcaLive?.isActive ? (
              <span className="badge badge-done">当前激活</span>
            ) : null}
          </div>

          <div style={{ marginTop: 6, fontSize: 11.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
            {isWorking
              ? '后台正在执行当前阶段并自检，页面每 5 秒自动同步进度，请勿重复提交或新开会话。'
              : isWaitingConfirm
                ? '本轮制作与质量门禁已通过，请在中间工作区查看并确认。'
                : order.source === 'archive'
                  ? '已完成交付并归档。'
                  : '可在左侧操作或随时通过工作台流转。'}
          </div>

          {workingCount > 1 ? (
            <div style={{ marginTop: 5, fontSize: 11, color: 'var(--ink-danger)' }}>
              提醒：检测到该窗口有 {workingCount} 个并发会话正在运行，建议稍候其一收敛。
            </div>
          ) : null}
        </div>

        {/* 简洁明了的关键状态字段 */}
        <div
          style={{
            marginTop: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            fontSize: 11.5,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>当前阶段</span>
            <span style={{ color: 'var(--text-primary)', fontWeight: 600, textAlign: 'right' }}>
              {order.stageLabel}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>执行模型</span>
            <span style={{ color: 'var(--ink-accent)', fontWeight: 500, textAlign: 'right' }}>
              {activeModelShort}
              {activeEffortShort ? ` · ${activeEffortShort}` : ''}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>会话轮次</span>
            <span style={{ color: 'var(--text-secondary)', textAlign: 'right' }}>
              共 {order.sessions.length} 轮
              {latestSession?.launched_at ? `（最近 ${latestSession.launched_at}）` : ''}
            </span>
          </div>
        </div>

        {order.orcaLive?.comment ? (
          <div
            style={{
              marginTop: 8,
              padding: '6px 8px',
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-hairline)',
              borderRadius: 3,
              fontSize: 11.5,
              color: 'var(--text-secondary)',
            }}
          >
            进度备注：{order.orcaLive.comment}
          </div>
        ) : null}

        <div className="mono" style={{ marginTop: 8, fontSize: 10.5, color: 'var(--text-muted)', wordBreak: 'break-all' }}>
          目录: {order.worktreePath}
        </div>

        {/* 2. 制作途中模型切换 */}
        {order.source === 'order' ? (
          <div
            style={{
              marginTop: 10,
              padding: '8px 9px',
              background: 'var(--bg-canvas)',
              border: '1px solid var(--border-hairline)',
              borderRadius: 4,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 6,
                fontSize: 11.5,
                fontWeight: 600,
                color: 'var(--accent-gold)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Cpu size={12} />
                制作途中模型切换
              </span>
              <span style={{ fontSize: 10.5, color: 'var(--text-muted)', fontWeight: 400 }}>
                {isWorking ? '运行完成后可切换' : '空闲时可接力'}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 92px', gap: 6, marginBottom: 6 }}>
              <select
                className="field-select"
                style={{ height: 28, fontSize: 11.5 }}
                value={modelDraft}
                onChange={(e) => setModelDraft(e.target.value)}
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
                title={modelDraft ? '选择思考深度' : '先选定具体模型才可单独指定思考强度'}
              >
                {STUDIO_EFFORT_OPTIONS.map((opt) => (
                  <option key={opt.value || 'auto'} value={opt.value}>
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
                仅保存偏好
              </button>
              <button
                type="button"
                className="btn btn-sm btn-gold"
                style={{ flex: 1.5, height: 26, fontSize: 11 }}
                disabled={switchingModel || isWorking || !order.worktreeId}
                onClick={handleSwitchModelAndResume}
              >
                {switchingModel
                  ? '切换中...'
                  : isWorking
                    ? '制作中（请稍候）'
                    : '用所选模型接力继续'}
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* 3. 后台操作记录 */}
      <div className="dock-section" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, borderBottom: 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
            <Layers size={12} />
            后台操作记录
          </span>
          <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
            {jobLogs.length} 行
          </span>
        </div>
        <div className="log-box" style={{ flex: 1, maxHeight: 'none' }}>
          {jobLogs.length > 0 ? jobLogs.join('\n') : '等待操作（建单 / 骨架编排 / 制作样稿 / 制作成稿 / 审核修改 / 质量检查 / 归档）...'}
        </div>
      </div>
    </aside>
  );
};
