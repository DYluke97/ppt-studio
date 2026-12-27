import React from 'react';
import {
  Compass,
  Image,
  Layers,
  Palette,
  PanelRightClose,
  PanelRightOpen,
  Presentation,
  RefreshCw,
  Wrench,
} from 'lucide-react';
import type { StudioTab } from '@shared/types';
import { AnimatedBackground } from './ui/AnimatedBackground';

export type { StudioTab };

interface TopBarProps {
  activeTab: StudioTab;
  onChangeTab: (tab: StudioTab) => void;
  activeCount: number;
  maxRecommended: number;
  pptActiveCount: number;
  designActiveCount: number;
  toolkitCount: number;
  sseOnline: boolean;
  dockOpen?: boolean;
  onToggleDock?: () => void;
  onOpenNewProject?: () => void;
  onRefresh: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onChangeTab,
  activeCount,
  maxRecommended,
  pptActiveCount,
  designActiveCount,
  toolkitCount,
  sseOnline,
  dockOpen = true,
  onToggleDock,
  onRefresh,
}) => {
  const isWorkspaceTab = activeTab === 'ppt' || activeTab === 'design';
  const isDesignActive = activeTab === 'design';

  const navItems: Array<{
    id: StudioTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }> = [
    { id: 'hub', label: '总入口', icon: <Compass size={14} /> },
    {
      id: 'ppt',
      label: 'PPT 工作台',
      icon: <Presentation size={14} />,
      count: pptActiveCount > 0 ? pptActiveCount : undefined,
    },
    {
      id: 'design',
      label: '视觉设计台',
      icon: <Palette size={14} />,
      count: designActiveCount > 0 ? designActiveCount : undefined,
    },
    {
      id: 'toolkits',
      label: '工具包',
      icon: <Wrench size={14} />,
      count: toolkitCount > 0 ? toolkitCount : undefined,
    },
    { id: 'templates', label: '模板与配方', icon: <Layers size={14} /> },
    { id: 'assets', label: '素材库', icon: <Image size={14} /> },
  ];

  return (
    <header className="studio-topbar atelier-topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="brand-mark brand-mark-btn atelier-brand-btn"
          onClick={() => onChangeTab('hub')}
          title="返回 Design 设计台总入口"
        >
          <span className={`atelier-brand-glyph ${isDesignActive ? 'is-design' : ''}`} aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
              <rect x="2" y="3" width="10" height="14" rx="2" stroke="currentColor" strokeWidth="1.6" />
              <rect
                x="8.5"
                y="6"
                width="9.5"
                height="11"
                rx="2"
                fill="currentColor"
                fillOpacity="0.16"
                stroke="currentColor"
                strokeWidth="1.6"
              />
            </svg>
          </span>
          <span className="brand-title atelier-brand-title">Design 设计台</span>
        </button>

        <nav className="atelier-nav-rail" aria-label="主工作区导航">
          <AnimatedBackground
            activeId={activeTab}
            className={`atelier-nav-indicator ${isDesignActive ? 'is-design' : ''}`}
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                data-id={item.id}
                type="button"
                className={`atelier-nav-btn ${activeTab === item.id ? 'is-active' : ''} ${
                  item.id === 'design' && activeTab === 'design' ? 'is-design' : ''
                }`}
                onClick={() => onChangeTab(item.id)}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.count !== undefined ? (
                  <span className="atelier-nav-badge mono">{item.count}</span>
                ) : null}
              </button>
            ))}
          </AnimatedBackground>
        </nav>
      </div>

      <div className="topbar-right">
        <div
          className="atelier-status-pill"
          title={`${sseOnline ? '实时同步在线' : '连接重连中'} · 当前进行中 ${activeCount} / 建议并发上限 ${maxRecommended}`}
        >
          <span className={`live-dot ${sseOnline ? 'online' : 'warn'}`} />
          <span
            className="mono"
            style={{
              color: activeCount >= maxRecommended ? 'var(--ink-warn)' : 'var(--text-secondary)',
              fontWeight: 600,
              fontSize: 11.5,
            }}
          >
            {activeCount}/{maxRecommended}
          </span>
        </div>

        <button
          type="button"
          className="btn-icon-ghost atelier-icon-btn"
          onClick={onRefresh}
          title="刷新状态"
          aria-label="刷新状态"
        >
          <RefreshCw size={14} />
        </button>

        {isWorkspaceTab && onToggleDock ? (
          <button
            type="button"
            className="btn-icon-ghost atelier-icon-btn"
            onClick={onToggleDock}
            title={dockOpen ? '收起右侧进度栏' : '展开右侧进度栏'}
            aria-label={dockOpen ? '收起右侧进度栏' : '展开右侧进度栏'}
          >
            {dockOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
          </button>
        ) : null}
      </div>
    </header>
  );
};
