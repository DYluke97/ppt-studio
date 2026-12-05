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
        </div>

        <nav className="nav-tabs" aria-label="主工作区导航">
          <button
            type="button"
            className={`nav-tab ${activeTab === 'workspace' ? 'active' : ''}`}
            onClick={() => onChangeTab('workspace')}
          >
            <FolderKanban size={14} />
            工作台
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'templates' ? 'active' : ''}`}
            onClick={() => onChangeTab('templates')}
          >
            <Layers size={14} />
            模板库
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === 'assets' ? 'active' : ''}`}
            onClick={() => onChangeTab('assets')}
          >
            <Image size={14} />
            素材库
          </button>
        </nav>
      </div>

      <div className="topbar-right">
        <div
          className="topbar-meta-quiet"
          title={`${sseOnline ? '实时同步在线' : '连接重连中'} · 当前进行中 ${activeCount} / 建议并发上限 ${maxRecommended}`}
        >
          <span className={`live-dot ${sseOnline ? 'online' : 'warn'}`} />
          <span
            className="mono"
            style={{
              color: activeCount >= maxRecommended ? 'var(--ink-warn)' : 'var(--text-secondary)',
              fontWeight: 500,
            }}
          >
            {activeCount}/{maxRecommended}
          </span>
        </div>

        <button
          type="button"
          className="btn-icon-ghost"
          onClick={onRefresh}
          title="刷新状态"
          aria-label="刷新状态"
        >
          <RefreshCw size={14} />
        </button>

        {activeTab === 'workspace' && onToggleDock ? (
          <button
            type="button"
            className="btn-icon-ghost"
            onClick={onToggleDock}
            title={dockOpen ? '收起右侧进度栏' : '展开右侧进度栏'}
            aria-label={dockOpen ? '收起右侧进度栏' : '展开右侧进度栏'}
          >
            {dockOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
          </button>
        ) : null}

        <button type="button" className="btn btn-primary" onClick={onOpenNewProject}>
          <Plus size={14} />
          新建项目
        </button>
      </div>
    </header>
  );
};
