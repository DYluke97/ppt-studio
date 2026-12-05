import React from 'react';
import {
  FolderKanban,
  Image,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RefreshCw,
} from 'lucide-react';

export type StudioTab = 'workspace' | 'templates' | 'assets';

interface TopBarProps {
  activeTab: StudioTab;
  onChangeTab: (tab: StudioTab) => void;
  activeCount: number;
  maxRecommended: number;
  sseOnline: boolean;
  dockOpen?: boolean;
  onToggleDock?: () => void;
  onOpenNewProject: () => void;
  onRefresh: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onChangeTab,
  activeCount,
  maxRecommended,
  sseOnline,
  dockOpen = true,
  onToggleDock,
  onOpenNewProject,
  onRefresh,
}) => {
  return (
    <header className="studio-topbar">
      <div className="topbar-left">
        <div className="brand-mark">
          <span className="brand-dot" />
          <span className="brand-title">PPT Studio</span>
          <span className="brand-sub">Open-Source AI PPT Workbench · CLI / API / MCP</span>
        </div>

        <nav className="nav-tabs" aria-label="主工作区导航">
          <button
            type="button"
            className={`nav-tab ${activeTab === 'workspace' ? 'active' : ''}`}
            onClick={() => onChangeTab('workspace')}
          >
            <FolderKanban size={14} />
            项目工作台
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'templates' ? 'active' : ''}`}
            onClick={() => onChangeTab('templates')}
          >
            <Layers size={14} />
            模板与案例库
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'assets' ? 'active' : ''}`}
            onClick={() => onChangeTab('assets')}
          >
            <Image size={14} />
            扩展素材库
          </button>
        </nav>
      </div>

      <div className="topbar-right">
        <div className="status-chip" title="推荐同时活跃 2-5 个并行项目">
          <span>进行中项目</span>
          <strong
            className="mono"
            style={{ color: activeCount >= maxRecommended ? 'var(--ink-warn)' : 'var(--text-primary)' }}
          >
            {activeCount} / {maxRecommended}
          </strong>
        </div>

        <div className="status-chip">
          <span className={`live-dot ${sseOnline ? 'online' : 'warn'}`} />
          <span>{sseOnline ? '实时在线' : '重连中'}</span>
        </div>

        {activeTab === 'workspace' && onToggleDock ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={onToggleDock}
            title={dockOpen ? '收起右侧执行面板（释放更大看图空间）' : '展开右侧执行面板'}
          >
            {dockOpen ? <PanelRightClose size={13} /> : <PanelRightOpen size={13} />}
          </button>
        ) : null}

        <button type="button" className="btn btn-sm" onClick={onRefresh} title="刷新全部项目与执行器状态">
          <RefreshCw size={13} />
          刷新
        </button>

        <button type="button" className="btn btn-primary" onClick={onOpenNewProject}>
          <Plus size={14} />
          新建项目
        </button>
      </div>
    </header>
  );
};
