import React, { useMemo, useState } from 'react';
import { Archive, ChevronDown, ChevronRight, FolderOpen, Plus, Search, Terminal } from 'lucide-react';
import type { OrderSummary, ProjectType } from '@shared/types';
import { mediaUrl } from '../api';

interface ProjectSidebarProps {
  workspaceType: ProjectType;
  orders: OrderSummary[];
  archivedProjects: OrderSummary[];
  selectedSlug: string | null;
  onSelect: (slug: string) => void;
  onStartNewProject: () => void;
}

function mapAgentStateLabel(state?: string, wtStatus?: string): string {
  const s = (state || '').toLowerCase();
  const w = (wtStatus || '').toLowerCase();
  if (s === 'working' || s === 'running' || s === 'in-progress' || w === 'working') return '制作中';
  if (s === 'done' || s === 'completed') return '已完成';
  if (s === 'in-review') return '待确认';
  return '独立窗口';
}

function stageBadgeClass(stage: string): string {
  if (stage === 'S7_DELIVERED') return 'badge badge-done';
  if (stage.startsWith('S1B_') || stage.startsWith('S3_') || stage.startsWith('S5_')) {
    return 'badge badge-review';
  }
  return 'badge badge-stage';
}

export const ProjectSidebar: React.FC<ProjectSidebarProps> = ({
  workspaceType,
  orders,
  archivedProjects,
  selectedSlug,
  onSelect,
  onStartNewProject,
}) => {
  const isDesignMode = workspaceType === 'design';
  const [query, setQuery] = useState('');
  // 历史归档单默认收起，保持首屏清爽
  const [showArchive, setShowArchive] = useState(false);

  const q = query.trim().toLowerCase();
  const filteredOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          !q ||
          o.client.toLowerCase().includes(q) ||
          o.topic.toLowerCase().includes(q) ||
          o.slug.toLowerCase().includes(q),
      ),
    [orders, q],
  );

  const filteredArchives = useMemo(
    () =>
      archivedProjects.filter(
        (o) =>
          !q ||
          o.client.toLowerCase().includes(q) ||
          o.topic.toLowerCase().includes(q) ||
          o.slug.toLowerCase().includes(q),
      ),
    [archivedProjects, q],
  );

  const isArchiveVisible = showArchive || Boolean(q);

  const renderCard = (o: OrderSummary) => {
    const selected = o.slug === selectedSlug;
    const isWorkingCard =
      o.source === 'order' &&
      ((o.orcaLive?.agentState || '').toLowerCase() === 'working' ||
        (o.orcaLive?.worktreeStatus || '').toLowerCase() === 'working');
    return (
      <div
        key={o.slug}
        className={`order-card ${selected ? 'selected' : ''}`}
        onClick={() => onSelect(o.slug)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(o.slug);
          }
        }}
      >
        <div className="order-thumb-row">
          {o.coverThumbPath ? (
            <img
              className="order-mini-thumb"
              src={mediaUrl(o.coverThumbPath)}
              alt={o.topic}
              loading="lazy"
            />
          ) : null}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="order-card-top">
              <span className="order-card-title">
                {o.client && o.client !== '历史项目' ? `${o.client} · ${o.topic}` : o.topic}
              </span>
              {o.orcaLive?.unread ? <span className="badge badge-unread">待看</span> : null}
            </div>
            <div className="order-card-sub" style={{ marginTop: 3 }}>
              <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-muted)' }}>
                {o.slug}
              </span>
            </div>
          </div>
        </div>

        <div className="order-card-sub" style={{ marginTop: 2 }}>
          <span className={stageBadgeClass(o.stage)}>{o.stageLabel}</span>
          {o.designCategory ? (
            <span className="badge badge-design-cat">{o.designCategory}</span>
          ) : null}
          {o.worktreeId ? (
            isWorkingCard ? (
              <span className="badge badge-working" title="正在执行制作任务">
                <span className="pulse-dot" style={{ width: 6, height: 6 }} />
                制作中
              </span>
            ) : (
              <span className="badge" title="独立项目窗口">
                <Terminal size={10} />
                {mapAgentStateLabel(o.orcaLive?.agentState, o.orcaLive?.worktreeStatus)}
              </span>
            )
          ) : (
            <span className="badge">
              {o.source === 'archive' ? <Archive size={10} /> : <FolderOpen size={10} />}
              {o.source === 'archive' ? '归档' : '本地'}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <aside className="sidebar">
      <div className={`sidebar-mode-banner ${isDesignMode ? 'design' : 'ppt'}`}>
        <div style={{ fontWeight: 700, fontSize: 12.5 }}>
          {isDesignMode ? '视觉设计工作台' : 'PPT 演示工作台'}
        </div>
        <div className="mono" style={{ fontSize: 10.5, opacity: 0.78 }}>
          {isDesignMode ? 'design_projects/' : 'projects/'}
        </div>
      </div>
      <div className="sidebar-search">
        <div style={{ position: 'relative' }}>
          <Search
            size={13}
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            className="field-input"
            style={{ paddingLeft: 30, height: 32, fontSize: 12 }}
            placeholder="搜索项目名称或编号..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="sidebar-scroll">
        <button
          type="button"
          className={`sidebar-new-btn ${selectedSlug === null ? 'active' : ''} ${isDesignMode ? 'design' : ''}`}
          onClick={onStartNewProject}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Plus size={14} />
            {isDesignMode ? '新建视觉设计' : '新建演示项目'}
          </span>
          <span className="mono" style={{ fontSize: 10.5, opacity: 0.75 }}>
            NEW
          </span>
        </button>

        <div className="sidebar-group-title">
          <span>进行中 ({filteredOrders.length})</span>
        </div>
        {filteredOrders.length === 0 ? (
          <div
            style={{
              padding: '14px 10px',
              border: '1px solid var(--border-hairline)',
              borderRadius: 5,
              background: 'var(--bg-elevated)',
              color: 'var(--text-muted)',
              fontSize: 11.5,
              textAlign: 'center',
              marginBottom: 14,
            }}
          >
            当前暂无进行中项目
          </div>
        ) : (
          filteredOrders.map(renderCard)
        )}

        <button
          type="button"
          className="sidebar-group-title"
          style={{
            width: '100%',
            background: 'none',
            border: 'none',
            borderTop: '1px solid var(--border-hairline)',
            marginTop: 8,
            paddingTop: 12,
            cursor: 'pointer',
          }}
          onClick={() => setShowArchive((v) => !v)}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            {isArchiveVisible ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            历史归档 ({filteredArchives.length})
          </span>
          <span style={{ fontSize: 10.5, fontWeight: 500 }}>
            {isArchiveVisible ? '收起' : '展开'}
          </span>
        </button>
        {isArchiveVisible ? (
          <div style={{ marginTop: 4 }}>{filteredArchives.map(renderCard)}</div>
        ) : null}
      </div>
    </aside>
  );
};
