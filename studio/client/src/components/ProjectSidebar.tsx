import React, { useMemo, useState } from 'react';
import { Archive, FolderOpen, Search, Terminal } from 'lucide-react';
import type { OrderSummary } from '@shared/types';
import { mediaUrl } from '../api';

interface ProjectSidebarProps {
  orders: OrderSummary[];
  archivedProjects: OrderSummary[];
  selectedSlug: string | null;
  onSelect: (slug: string) => void;
}

function mapAgentStateLabel(state?: string, wtStatus?: string): string {
  const s = (state || '').toLowerCase();
  const w = (wtStatus || '').toLowerCase();
  if (s === 'working' || s === 'running' || s === 'in-progress' || w === 'working') return '运行中';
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
  orders,
  archivedProjects,
  selectedSlug,
  onSelect,
}) => {
  const [query, setQuery] = useState('');
  const [showArchive, setShowArchive] = useState(true);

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
          {o.worktreeId ? (
            isWorkingCard ? (
              <span className="badge badge-working" title="独立窗口正在执行制作任务">
                <span className="pulse-dot" style={{ width: 6, height: 6 }} />
                运行中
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
      <div className="sidebar-search">
        <div style={{ position: 'relative' }}>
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
            placeholder="搜索客户 / 主题 / 订单号..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
      </div>

      <div className="sidebar-scroll">
        <div className="sidebar-group-title">
          <span>进行中项目 ({filteredOrders.length})</span>
        </div>
        {filteredOrders.length === 0 ? (
          <div
            style={{
              padding: '14px 10px',
              border: '1px dashed var(--border-hairline)',
              borderRadius: 4,
              color: 'var(--text-muted)',
              fontSize: 11.5,
              textAlign: 'center',
              marginBottom: 12,
            }}
          >
            暂无进行中项目
            <br />
            点击右上角「新建项目」或通过 CLI / MCP 创建
          </div>
        ) : (
          filteredOrders.map(renderCard)
        )}

        <div
          className="sidebar-group-title"
          style={{ marginTop: 10, cursor: 'pointer' }}
          onClick={() => setShowArchive((v) => !v)}
        >
          <span>历史交付与参考项目 ({filteredArchives.length})</span>
          <span>{showArchive ? '收起' : '展开'}</span>
        </div>
        {showArchive ? filteredArchives.map(renderCard) : null}
      </div>
    </aside>
  );
};
