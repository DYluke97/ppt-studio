import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type {
  OrderDetail,
  OrderSummary,
  ProjectType,
  StockCatalogResponse,
  StudioTab,
  TemplateCatalogItem,
  TemplateSelection,
  ToolkitItem,
} from '@shared/types';
import {
  fetchOrderDetail,
  fetchOrders,
  fetchStockAssets,
  fetchTemplates,
  fetchToolkits,
  subscribeStudioEvents,
  updateOrderApi,
} from './api';
import { AssetLibraryView } from './components/AssetLibraryView';
import { DesignHubLanding } from './components/DesignHubLanding';
import { LightboxModal, type LightboxItem } from './components/LightboxModal';
import { NewProjectModal } from './components/NewProjectModal';
import { OrcaSessionDock } from './components/OrcaSessionDock';
import { ProjectSidebar } from './components/ProjectSidebar';
import { ProjectWorkspace } from './components/ProjectWorkspace';
import { TemplateLibraryView } from './components/TemplateLibraryView';
import { ToolkitLibraryView } from './components/ToolkitLibraryView';
import { TopBar } from './components/TopBar';

export const App: React.FC = () => {
  // 默认落到「双工作台总入口」，清晰分成 PPT 演示工作台 与 视觉设计工作台
  const [activeTab, setActiveTab] = useState<StudioTab>('hub');
  const [activeCount, setActiveCount] = useState(0);
  const [maxRecommended, setMaxRecommended] = useState(3);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [archivedProjects, setArchivedProjects] = useState<OrderSummary[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<OrderDetail | null>(null);
  const [templates, setTemplates] = useState<TemplateCatalogItem[]>([]);
  const [toolkits, setToolkits] = useState<ToolkitItem[]>([]);
  const [stockAssets, setStockAssets] = useState<StockCatalogResponse | null>(null);
  const [sseOnline, setSseOnline] = useState(false);
  const [jobLogs, setJobLogs] = useState<string[]>([]);

  const [modalInitialTpl, setModalInitialTpl] = useState<TemplateSelection | null>(null);
  const [modalInitialToolkits, setModalInitialToolkits] = useState<string[]>([]);
  const [requestedTab, setRequestedTab] = useState<{ tab: number; seq: number } | null>(null);
  const [lightbox, setLightbox] = useState<{ items: LightboxItem[]; index: number } | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [dockOpen, setDockOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ppt_studio_dock_open') !== '0';
    } catch {
      return true;
    }
  });

  const toggleDock = useCallback(() => {
    setDockOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ppt_studio_dock_open', next ? '1' : '0');
      } catch {
        // ignore storage error
      }
      return next;
    });
  }, []);

  const showToast = useCallback((type: 'success' | 'error', msg: string) => {
    setToast({ type, msg });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const currentWorkspaceType: ProjectType = activeTab === 'design' ? 'design' : 'ppt';

  const pptOrders = useMemo(() => orders.filter((o) => o.projectType !== 'design'), [orders]);
  const pptArchives = useMemo(
    () => archivedProjects.filter((o) => o.projectType !== 'design'),
    [archivedProjects],
  );
  const designOrders = useMemo(() => orders.filter((o) => o.projectType === 'design'), [orders]);
  const designArchives = useMemo(
    () => archivedProjects.filter((o) => o.projectType === 'design'),
    [archivedProjects],
  );

  const loadOrderList = useCallback(
    async (preferSlug?: string | null) => {
      const res = await fetchOrders();
      setActiveCount(res.activeCount);
      setMaxRecommended(res.maxRecommended);
      setOrders(res.orders);
      setArchivedProjects(res.archivedProjects);
      const allSlugs = [...res.orders, ...res.archivedProjects].map((o) => o.slug);
      const nextSlug =
        preferSlug && allSlugs.includes(preferSlug)
          ? preferSlug
          : selectedSlug && allSlugs.includes(selectedSlug)
            ? selectedSlug
            : null;
      setSelectedSlug(nextSlug);
      return nextSlug;
    },
    [selectedSlug],
  );

  const loadSelectedDetail = useCallback(
    async (slug: string | null) => {
      if (!slug) {
        setSelectedDetail(null);
        return;
      }
      try {
        const detail = await fetchOrderDetail(slug);
        setSelectedDetail(detail);
      } catch (e) {
        showToast('error', (e as Error).message);
      }
    },
    [showToast],
  );

  useEffect(() => {
    (async () => {
      try {
        const [slug, tplList, tkList, stock] = await Promise.all([
          loadOrderList(null),
          fetchTemplates(),
          fetchToolkits().catch(() => []),
          fetchStockAssets().catch(() => null),
        ]);
        setTemplates(tplList);
        setToolkits(tkList);
        setStockAssets(stock);
        await loadSelectedDetail(slug);
      } catch (e) {
        showToast('error', (e as Error).message);
      }
    })();
    // run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadSelectedDetail(selectedSlug);
  }, [selectedSlug, loadSelectedDetail]);

  useEffect(() => {
    const unsubscribe = subscribeStudioEvents(
      (ev) => {
        if (ev.type === 'job:started') {
          setJobLogs((prev) => [
            ...prev.slice(-160),
            `=== [${ev.job.action.toUpperCase()}] ${ev.job.slug} ===`,
          ]);
        } else if (ev.type === 'job:log') {
          setJobLogs((prev) => [...prev.slice(-160), ev.line]);
        } else if (ev.type === 'job:done') {
          setJobLogs((prev) => [...prev.slice(-160), `[DONE] ${ev.job.slug} (${ev.job.action})`]);
          loadOrderList(ev.job.slug)
            .then((s) => loadSelectedDetail(s))
            .catch(() => {});
        } else if (ev.type === 'job:error') {
          setJobLogs((prev) => [...prev.slice(-160), `[ERROR] ${ev.error}`]);
          showToast('error', ev.error);
        } else if (ev.type === 'orders:changed') {
          loadOrderList(selectedSlug)
            .then((s) => {
              if (!ev.slug || ev.slug === s) return loadSelectedDetail(s);
              return undefined;
            })
            .catch(() => {});
        }
      },
      setSseOnline,
    );
    return unsubscribe;
  }, [loadOrderList, loadSelectedDetail, selectedSlug, showToast]);

  const handleRefreshAll = useCallback(async () => {
    const slug = await loadOrderList(selectedSlug);
    await loadSelectedDetail(slug);
  }, [loadOrderList, loadSelectedDetail, selectedSlug]);

  useEffect(() => {
    if ((activeTab !== 'ppt' && activeTab !== 'design') || orders.length === 0) return;
    const timer = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetchOrders();
        setActiveCount(res.activeCount);
        setMaxRecommended(res.maxRecommended);
        setOrders(res.orders);
        setArchivedProjects(res.archivedProjects);
        if (selectedSlug) {
          const detail = await fetchOrderDetail(selectedSlug);
          setSelectedDetail(detail);
        }
      } catch {
        // ignore transient polling failure
      }
    }, 5000);
    return () => clearInterval(timer);
  }, [activeTab, orders.length, selectedSlug]);

  const handleEnterWorkspace = (type: ProjectType, startNew = false) => {
    setActiveTab(type);
    const matchingActive = type === 'design' ? designOrders : pptOrders;
    if (startNew || matchingActive.length === 0) {
      setSelectedSlug(null);
      setSelectedDetail(null);
    } else if (!selectedDetail || selectedDetail.projectType !== type) {
      setSelectedSlug(matchingActive[0].slug);
    }
  };

  const handleChangeTab = (nextTab: StudioTab) => {
    if (nextTab === 'ppt' || nextTab === 'design') {
      handleEnterWorkspace(nextTab, false);
      return;
    }
    setActiveTab(nextTab);
  };

  const handleBindTemplate = async (sel: TemplateSelection) => {
    if (!selectedDetail || selectedDetail.source === 'archive') {
      showToast('error', '请先在工作台选择或新建一个进行中项目');
      return;
    }
    try {
      const updated = await updateOrderApi(selectedDetail.slug, {
        templateSelection: sel,
        styleLock: sel.name,
      });
      setSelectedDetail(updated);
      setActiveTab(updated.projectType === 'design' ? 'design' : 'ppt');
      showToast('success', `已将模板「${sel.name}」应用到当前项目`);
    } catch (e) {
      showToast('error', (e as Error).message);
    }
  };

  const handleToggleToolkitForOrder = async (toolkitId: string) => {
    if (!selectedDetail || selectedDetail.source === 'archive') {
      showToast('error', '请先在工作台选择或新建一个进行中项目');
      return;
    }
    const existing = selectedDetail.selectedToolkits || [];
    const nextList = existing.includes(toolkitId)
      ? existing.filter((x) => x !== toolkitId)
      : [...existing, toolkitId];
    try {
      const updated = await updateOrderApi(selectedDetail.slug, {
        selectedToolkits: nextList,
      });
      setSelectedDetail(updated);
      showToast(
        'success',
        nextList.includes(toolkitId)
          ? `已将工具包挂载到「${updated.topic}」并同步交接单`
          : `已从「${updated.topic}」移除该工具包`,
      );
    } catch (e) {
      showToast('error', (e as Error).message);
    }
  };

  const openNewProjectCanvas = (
    targetType: ProjectType,
    tpl: TemplateSelection | null = null,
    initToolkits: string[] = [],
  ) => {
    setModalInitialTpl(tpl);
    setModalInitialToolkits(initToolkits);
    setSelectedSlug(null);
    setSelectedDetail(null);
    setActiveTab(targetType);
  };

  const handleCreateWithTemplate = (sel: TemplateSelection) => {
    const targetType: ProjectType = activeTab === 'design' ? 'design' : 'ppt';
    openNewProjectCanvas(targetType, sel, []);
  };

  const handleCreateWithToolkit = (toolkitId: string, projectType: ProjectType) => {
    openNewProjectCanvas(projectType, null, [toolkitId]);
  };

  const handleCreateFromArchive = (archiveOrder: OrderDetail) => {
    const sel: TemplateSelection = archiveOrder.templateSelection || {
      id: `archive_${archiveOrder.slug}`,
      name: `参考历史成品：${archiveOrder.topic}`,
      category: 'custom_template',
      sourcePath: archiveOrder.orderDir,
      pptxPath: archiveOrder.fullFiles.find((f) => f.isPptx)?.absPath,
      previewPath: archiveOrder.fullOverviewImage?.absPath || archiveOrder.fullPreviewImages[0]?.absPath,
      summary: `复用项目「${archiveOrder.topic}」的配色、字体系与版式设计`,
    };
    openNewProjectCanvas(archiveOrder.projectType === 'design' ? 'design' : 'ppt', sel, archiveOrder.selectedToolkits || []);
  };

  const isWorkspaceTab = activeTab === 'ppt' || activeTab === 'design';
  const sidebarOrders = activeTab === 'design' ? designOrders : pptOrders;
  const sidebarArchives = activeTab === 'design' ? designArchives : pptArchives;
  const activeDetailInScope =
    selectedDetail && selectedDetail.projectType === currentWorkspaceType ? selectedDetail : null;

  return (
    <div className="studio-shell">
      <TopBar
        activeTab={activeTab}
        onChangeTab={handleChangeTab}
        activeCount={activeCount}
        maxRecommended={maxRecommended}
        pptActiveCount={pptOrders.length}
        designActiveCount={designOrders.length}
        toolkitCount={toolkits.length}
        sseOnline={sseOnline}
        dockOpen={dockOpen}
        onToggleDock={toggleDock}
        onOpenNewProject={() =>
          openNewProjectCanvas(activeTab === 'design' ? 'design' : 'ppt', null, [])
        }
        onRefresh={handleRefreshAll}
      />

      <div className="studio-body">
        {activeTab === 'hub' ? (
          <DesignHubLanding
            orders={orders}
            archivedProjects={archivedProjects}
            onEnterWorkspace={handleEnterWorkspace}
            onSelectProject={(slug, type) => {
              setSelectedSlug(slug);
              setActiveTab(type);
            }}
          />
        ) : isWorkspaceTab ? (
          <>
            <ProjectSidebar
              workspaceType={currentWorkspaceType}
              orders={sidebarOrders}
              archivedProjects={sidebarArchives}
              selectedSlug={activeDetailInScope ? selectedSlug : null}
              onSelect={(slug) => setSelectedSlug(slug)}
              onStartNewProject={() => openNewProjectCanvas(currentWorkspaceType, null, [])}
            />
            {activeDetailInScope ? (
              <ProjectWorkspace
                order={activeDetailInScope}
                templates={templates}
                toolkits={toolkits}
                requestedTab={requestedTab}
                onOrderUpdated={(next) => {
                  setSelectedDetail(next);
                  loadOrderList(next.slug).catch(() => {});
                }}
                onRefresh={handleRefreshAll}
                onOpenLightbox={(items, startIndex) => setLightbox({ items, index: startIndex })}
                onJumpToTemplates={() => setActiveTab('templates')}
                onJumpToToolkits={() => setActiveTab('toolkits')}
                onJumpToAssets={() => setActiveTab('assets')}
                onCreateFromOrderStyle={handleCreateFromArchive}
                onNotifyToast={showToast}
              />
            ) : (
              <NewProjectModal
                key={`new_${currentWorkspaceType}`}
                projectType={currentWorkspaceType}
                mode="inline"
                templates={templates}
                toolkits={toolkits}
                initialTemplate={modalInitialTpl}
                initialToolkits={modalInitialToolkits}
                activeCount={activeCount}
                maxRecommended={maxRecommended}
                onOpenLightbox={(items, startIndex) => setLightbox({ items, index: startIndex })}
                onJumpToToolkits={() => setActiveTab('toolkits')}
                onCreated={async (slug, createdType) => {
                  setModalInitialTpl(null);
                  setModalInitialToolkits([]);
                  setActiveTab(createdType);
                  const chosen = await loadOrderList(slug);
                  await loadSelectedDetail(chosen);
                  showToast(
                    'success',
                    createdType === 'design'
                      ? `视觉设计项目 ${slug} 创建成功（已直入样稿阶段）`
                      : `PPT 项目 ${slug} 创建成功`,
                  );
                }}
              />
            )}
            {dockOpen ? (
              <OrcaSessionDock
                workspaceType={currentWorkspaceType}
                order={activeDetailInScope}
                jobLogs={jobLogs}
                onOrderUpdated={(next) => setSelectedDetail(next)}
                onRefresh={handleRefreshAll}
                onJumpStageTab={(tabIdx) =>
                  setRequestedTab((prev) => ({ tab: tabIdx, seq: (prev?.seq ?? 0) + 1 }))
                }
                onNotifyToast={showToast}
              />
            ) : null}
          </>
        ) : activeTab === 'toolkits' ? (
          <ToolkitLibraryView
            toolkits={toolkits}
            currentOrder={selectedDetail}
            onToggleToolkitForOrder={handleToggleToolkitForOrder}
            onCreateWithToolkit={handleCreateWithToolkit}
            onOpenLightbox={(items, startIndex) => setLightbox({ items, index: startIndex })}
            onNotifyToast={showToast}
          />
        ) : activeTab === 'templates' ? (
          <TemplateLibraryView
            templates={templates}
            currentOrder={selectedDetail}
            onBindTemplate={handleBindTemplate}
            onCreateWithTemplate={handleCreateWithTemplate}
            onOpenLightbox={(items, startIndex) => setLightbox({ items, index: startIndex })}
            onNotifyToast={showToast}
          />
        ) : (
          <AssetLibraryView
            stock={stockAssets}
            currentOrder={selectedDetail}
            onOrderUpdated={(next) => setSelectedDetail(next)}
            onOpenLightbox={(items, startIndex) => setLightbox({ items, index: startIndex })}
            onNotifyToast={showToast}
          />
        )}
      </div>

      {lightbox ? (
        <LightboxModal
          items={lightbox.items}
          index={lightbox.index}
          onChangeIndex={(next) => setLightbox((prev) => (prev ? { ...prev, index: next } : null))}
          onClose={() => setLightbox(null)}
          onNotify={(msg) => showToast('success', msg)}
        />
      ) : null}

      {toast ? (
        <div className={`toast-banner ${toast.type}`}>
          <span style={{ fontSize: 12.5 }}>{toast.msg}</span>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            style={{ height: 22, padding: '0 4px' }}
            onClick={() => setToast(null)}
          >
            <X size={13} />
          </button>
        </div>
      ) : null}
    </div>
  );
};
