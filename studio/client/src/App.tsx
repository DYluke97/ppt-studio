import React, { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type {
  OrderDetail,
  OrderSummary,
  StockCatalogResponse,
  TemplateCatalogItem,
  TemplateSelection,
} from '@shared/types';
import {
  fetchOrderDetail,
  fetchOrders,
  fetchStockAssets,
  fetchTemplates,
  subscribeStudioEvents,
  updateOrderApi,
} from './api';
import { AssetLibraryView } from './components/AssetLibraryView';
import { LightboxModal, type LightboxItem } from './components/LightboxModal';
import { NewProjectModal } from './components/NewProjectModal';
import { OrcaSessionDock } from './components/OrcaSessionDock';
import { ProjectSidebar } from './components/ProjectSidebar';
import { ProjectWorkspace } from './components/ProjectWorkspace';
import { TemplateLibraryView } from './components/TemplateLibraryView';
import { TopBar, type StudioTab } from './components/TopBar';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<StudioTab>('workspace');
  const [activeCount, setActiveCount] = useState(0);
  const [maxRecommended, setMaxRecommended] = useState(3);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [archivedProjects, setArchivedProjects] = useState<OrderSummary[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<OrderDetail | null>(null);
  const [templates, setTemplates] = useState<TemplateCatalogItem[]>([]);
  const [stockAssets, setStockAssets] = useState<StockCatalogResponse | null>(null);
  const [sseOnline, setSseOnline] = useState(false);
  const [jobLogs, setJobLogs] = useState<string[]>([]);

  const [modalInitialTpl, setModalInitialTpl] = useState<TemplateSelection | null>(null);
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

  const loadOrderList = useCallback(async (preferSlug?: string | null) => {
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
          : res.orders[0]?.slug ?? null;
    setSelectedSlug(nextSlug);
    return nextSlug;
  }, [selectedSlug]);

  const loadSelectedDetail = useCallback(async (slug: string | null) => {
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
  }, [showToast]);

  useEffect(() => {
    (async () => {
      try {
        const [slug, tplList, stock] = await Promise.all([
          loadOrderList(null),
          fetchTemplates(),
          fetchStockAssets().catch(() => null),
        ]);
        setTemplates(tplList);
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
          loadOrderList(ev.job.slug).then((s) => loadSelectedDetail(s)).catch(() => {});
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
    if (activeTab !== 'workspace' || orders.length === 0) return;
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

  const handleBindTemplate = async (sel: TemplateSelection) => {
    if (!selectedDetail || selectedDetail.source === 'archive') {
      showToast('error', '请先在左侧选择或新建一个进行中项目');
      return;
    }
    try {
      const updated = await updateOrderApi(selectedDetail.slug, {
        templateSelection: sel,
        styleLock: sel.name,
      });
      setSelectedDetail(updated);
      setActiveTab('workspace');
      showToast('success', `已将模板「${sel.name}」应用到当前项目`);
    } catch (e) {
      showToast('error', (e as Error).message);
    }
  };

  const openNewProjectCanvas = (tpl: TemplateSelection | null = null) => {
    setModalInitialTpl(tpl);
    setSelectedSlug(null);
    setSelectedDetail(null);
    setActiveTab('workspace');
  };

  const handleCreateWithTemplate = (sel: TemplateSelection) => {
    openNewProjectCanvas(sel);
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
    handleCreateWithTemplate(sel);
  };

  return (
    <div className="studio-shell">
      <TopBar
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        activeCount={activeCount}
        maxRecommended={maxRecommended}
        sseOnline={sseOnline}
        dockOpen={dockOpen}
        onToggleDock={toggleDock}
        onOpenNewProject={() => openNewProjectCanvas(null)}
        onRefresh={handleRefreshAll}
      />

      <div className="studio-body">
        {activeTab === 'workspace' ? (
          <>
            <ProjectSidebar
              orders={orders}
              archivedProjects={archivedProjects}
              selectedSlug={selectedSlug}
              onSelect={(slug) => setSelectedSlug(slug)}
              onStartNewProject={() => openNewProjectCanvas(null)}
            />
            {selectedDetail ? (
              <ProjectWorkspace
                order={selectedDetail}
                templates={templates}
                requestedTab={requestedTab}
                onOrderUpdated={(next) => {
                  setSelectedDetail(next);
                  loadOrderList(next.slug).catch(() => {});
                }}
                onRefresh={handleRefreshAll}
                onOpenLightbox={(items, startIndex) => setLightbox({ items, index: startIndex })}
                onJumpToTemplates={() => setActiveTab('templates')}
                onJumpToAssets={() => setActiveTab('assets')}
                onCreateFromOrderStyle={handleCreateFromArchive}
                onNotifyToast={showToast}
              />
            ) : (
              <NewProjectModal
                mode="inline"
                templates={templates}
                initialTemplate={modalInitialTpl}
                activeCount={activeCount}
                maxRecommended={maxRecommended}
                onOpenLightbox={(items, startIndex) => setLightbox({ items, index: startIndex })}
                onCreated={async (slug) => {
                  setModalInitialTpl(null);
                  setActiveTab('workspace');
                  const chosen = await loadOrderList(slug);
                  await loadSelectedDetail(chosen);
                  showToast('success', `项目 ${slug} 创建成功`);
                }}
              />
            )}
            {dockOpen ? (
              <OrcaSessionDock
                order={selectedDetail}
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
