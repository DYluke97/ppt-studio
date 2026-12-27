import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  Edit3,
  LayoutGrid,
  Maximize2,
  Plus,
  RefreshCw,
  Rows3,
  Save,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  SLIDE_PAGE_TYPES,
  isEffortAllowedForModel,
  resolveEffortOnModelChange,
  STUDIO_EFFORT_OPTIONS,
  STUDIO_MODEL_OPTIONS,
  type DeckSkeleton,
  type OrderDetail,
  type SkeletonSlide,
} from '@shared/types';
import { handoffOrderApi, saveOrderSkeletonApi } from '../api';

interface SkeletonTabViewProps {
  order: OrderDetail;
  isReadOnlyArchive: boolean;
  isWindowWorking: boolean;
  onOrderUpdated: (next: OrderDetail) => void;
  onNotifyToast: (type: 'success' | 'error', msg: string) => void;
  onSampleStarted: () => void;
}

function nowMinuteStr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function pickRecommended3(slides: SkeletonSlide[]): number[] {
  if (!slides.length) return [];
  const total = slides.length;
  const want = Math.min(3, total);
  const picked: number[] = [slides[0].page];
  const candidates = slides.filter((s, idx) => {
    if (idx === 0) return false;
    if (idx === total - 1 && /封底|致谢/.test(s.pageType)) return false;
    if (/目录/.test(s.pageType) && total >= 5) return false;
    return true;
  });
  const pool = candidates.length >= want - 1 ? candidates : slides.slice(1);
  if (pool.length > 0 && picked.length < want) {
    const need = want - picked.length;
    for (let i = 0; i < need; i += 1) {
      const pos = need === 1
        ? Math.floor(pool.length / 2)
        : Math.round((i * (pool.length - 1)) / Math.max(1, need - 1));
      const c = pool[Math.min(pool.length - 1, Math.max(0, pos))];
      if (c && !picked.includes(c.page)) picked.push(c.page);
    }
  }
  for (const s of slides) {
    if (picked.length >= want) break;
    if (!picked.includes(s.page)) picked.push(s.page);
  }
  return Array.from(new Set(picked)).sort((a, b) => a - b);
}

function makeBlankSkeletonDraft(topic: string): DeckSkeleton {
  const slides: SkeletonSlide[] = [
    {
      page: 1,
      section: '封面',
      pageType: '封面页',
      title: topic || '汇报演示主标题',
      summary: '确立全本视觉调性与主题背景',
      points: ['主标题与副标题信息精简醒目', '体现汇报单位与日期'],
      visualIdea: '全幅主视觉底图 + 大留白标题排版',
      tone: 'dark',
    },
    {
      page: 2,
      section: '目录',
      pageType: '目录页',
      title: '整体汇报结构一览',
      summary: '三至四个核心章节导航',
      points: ['01 背景与现状', '02 核心结论与数据', '03 落地推进计划'],
      visualIdea: '非对称大序号目录网格，不堆圆角盒子',
      tone: 'light',
    },
    {
      page: 3,
      section: '第一章 · 背景与现状',
      pageType: '核心观点页',
      title: '核心业务现状与关键挑战',
      summary: '用简洁结论交代当前所处阶段与主要痛点',
      points: ['核心指标当前表现', '关键问题一', '关键问题二'],
      visualIdea: '左文右关键数字对比排版',
      tone: 'light',
    },
    {
      page: 4,
      section: '第一章 · 背景与现状',
      pageType: '数据图表页',
      title: '核心指标阶段对比与趋势变化',
      summary: '通过原生图表直观呈现增速或结构分布',
      points: ['近阶段关键增长数据', '区域或业务板块拆分'],
      visualIdea: '原生 PPT 柱状图 / 折线图 + 右侧简短要点',
      tone: 'light',
    },
    {
      page: 5,
      section: '第二章 · 核心方案',
      pageType: '过渡页',
      title: '第二部分：核心思路与解决举措',
      summary: '承上启下的章节转场页',
      points: ['重点回答怎么解决前文痛点'],
      visualIdea: '深色全屏过渡页 + 巨型章节编号',
      tone: 'dark',
    },
    {
      page: 6,
      section: '第二章 · 核心方案',
      pageType: '对比分析页',
      title: '重点工作优化前后对比',
      summary: '清晰对比现有做法与改进举措的差异',
      points: ['痛点一对应具体动作', '痛点二对应具体动作', '预期量化提升'],
      visualIdea: '双栏原生细线对比表（不用圆角卡片墙）',
      tone: 'light',
    },
    {
      page: 7,
      section: '第二章 · 核心方案',
      pageType: '案例展示页',
      title: '标杆项目 / 实操案例成效复盘',
      summary: '用实际落地案例验证方案可行性',
      points: ['案例背景与动作', '可量化的阶段结果'],
      visualIdea: '真实场景图 / 截图展示 + 三组核心指标',
      tone: 'light',
    },
    {
      page: 8,
      section: '第三章 · 落地计划',
      pageType: '流程时间轴',
      title: '分阶段推进节奏与责任分工',
      summary: '明确各阶段时间节点与交付动作',
      points: ['第一阶段（近期启动）', '第二阶段（全面推广）', '第三阶段（验收复盘）'],
      visualIdea: '横向水平阶段时间轴 + 原生排期表格',
      tone: 'light',
    },
    {
      page: 9,
      section: '第三章 · 落地计划',
      pageType: '总结行动页',
      title: '下一步需要协同支持的关键事项',
      summary: '聚焦决策事项与资源确认清单',
      points: ['待确认事项一', '待确认事项二', '预期达成目标'],
      visualIdea: '清爽三行清单 + 底部核心结论条',
      tone: 'light',
    },
    {
      page: 10,
      section: '封底',
      pageType: '封底页',
      title: '感谢聆听 · 敬请指导',
      summary: '收尾页与联系信息',
      points: ['汇报部门 / 联系方式'],
      visualIdea: '与封面呼应的极简收尾版式',
      tone: 'dark',
    },
  ];
  return {
    version: 1,
    title: topic || '未命名演示文稿',
    targetPageCount: slides.length,
    storyline: '背景痛点梳理 -> 核心数据与方案对比 -> 落地排期与行动清单',
    selectedSamplePages: [1, 4, 6],
    updatedAt: nowMinuteStr(),
    slides,
  };
}

export const SkeletonTabView: React.FC<SkeletonTabViewProps> = ({
  order,
  isReadOnlyArchive,
  isWindowWorking,
  onOrderUpdated,
  onNotifyToast,
  onSampleStarted,
}) => {
  const lastSyncedRef = useRef<string>('');
  const [draft, setDraft] = useState<DeckSkeleton | null>(null);
  const [dirty, setDirty] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'wide'>('grid');
  const [aiPrompt, setAiPrompt] = useState('');
  const [runModel, setRunModel] = useState('');
  const [runEffort, setRunEffort] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);

  useEffect(() => {
    const incomingKey = `${order.slug}|${order.skeleton?.updatedAt || ''}|${order.skeleton?.slides.length || 0}`;
    const slugChanged = !lastSyncedRef.current.startsWith(`${order.slug}|`);
    if (slugChanged) {
      setDraft(order.skeleton ? structuredClone(order.skeleton) : null);
      setDirty(false);
      setEditingIndex(null);
      setPreviewIndex(null);
      setRunModel('');
      setRunEffort('');
      lastSyncedRef.current = incomingKey;
      return;
    }
    if (!dirty && editingIndex === null && lastSyncedRef.current !== incomingKey) {
      setDraft(order.skeleton ? structuredClone(order.skeleton) : null);
      lastSyncedRef.current = incomingKey;
    }
  }, [order.slug, order.skeleton, dirty, editingIndex]);

  useEffect(() => {
    if (previewIndex === null || !draft) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewIndex(null);
      if (e.key === 'ArrowLeft') {
        setPreviewIndex((prev) => (prev !== null && prev > 0 ? prev - 1 : prev));
      }
      if (e.key === 'ArrowRight') {
        setPreviewIndex((prev) =>
          prev !== null && prev < draft.slides.length - 1 ? prev + 1 : prev,
        );
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewIndex, draft]);

  const mutateDraft = (updater: (cur: DeckSkeleton) => DeckSkeleton) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const updated = updater(prev);
      const slides = updated.slides.map((s, i) => ({ ...s, page: i + 1 }));
      const maxP = slides.length;
      const selected = Array.from(
        new Set(
          (updated.selectedSamplePages || [])
            .map((p) => Number(p))
            .filter((p) => Number.isInteger(p) && p >= 1 && p <= maxP),
        ),
      ).sort((a, b) => a - b);
      return {
        ...updated,
        targetPageCount: slides.length,
        selectedSamplePages: selected,
        slides,
      };
    });
    setDirty(true);
  };

  const handleSave = async (override?: DeckSkeleton): Promise<OrderDetail | null> => {
    const target = override ?? draft;
    if (!target) return null;
    setBusy('save');
    try {
      const updated = await saveOrderSkeletonApi(order.slug, target);
      lastSyncedRef.current = `${updated.slug}|${updated.skeleton?.updatedAt || ''}|${updated.skeleton?.slides.length || 0}`;
      setDraft(updated.skeleton ? structuredClone(updated.skeleton) : target);
      onOrderUpdated(updated);
      setDirty(false);
      onNotifyToast('success', `已保存页面骨架（共 ${target.slides.length} 页）`);
      return updated;
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
      return null;
    } finally {
      setBusy(null);
    }
  };

  const handleAiGenerateSkeleton = async () => {
    if (isWindowWorking) return;
    setBusy('aiSkeleton');
    try {
      const defaultFeedback = draft
        ? '请结合现有骨架和最新需求优化各页框架内容与页数配置'
        : '请先仔细阅读全部原稿素材，梳理汇报主线并生成完整的逐页视觉骨架（明确总页数、每页标题要点、页面类型与推荐 3 页样稿）';
      const res = await handoffOrderApi(order.slug, {
        stage: 'skeleton',
        feedback: aiPrompt.trim() || defaultFeedback,
        model: runModel || undefined,
        effort: runModel ? runEffort || undefined : undefined,
        focusWindow: true,
      });
      onOrderUpdated(res.order);
      setAiPrompt('');
      onNotifyToast('success', '已向制作窗口下发「生成/调整页面骨架」指令');
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const handleInitManualSkeleton = async () => {
    const blank = makeBlankSkeletonDraft(order.topic);
    setDraft(blank);
    setDirty(true);
    await handleSave(blank);
  };

  const handleToggleSamplePage = (pageNum: number) => {
    if (isReadOnlyArchive || !draft) return;
    mutateDraft((cur) => {
      const exists = cur.selectedSamplePages.includes(pageNum);
      const next = exists
        ? cur.selectedSamplePages.filter((p) => p !== pageNum)
        : [...cur.selectedSamplePages, pageNum];
      return { ...cur, selectedSamplePages: next };
    });
  };

  const handleSwapSlide = (idx: number, dir: -1 | 1) => {
    if (!draft) return;
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= draft.slides.length) return;
    mutateDraft((cur) => {
      const nextSlides = [...cur.slides];
      const tmp = nextSlides[idx];
      nextSlides[idx] = nextSlides[targetIdx];
      nextSlides[targetIdx] = tmp;

      const pA = idx + 1;
      const pB = targetIdx + 1;
      const selSet = new Set(cur.selectedSamplePages);
      const hasA = selSet.has(pA);
      const hasB = selSet.has(pB);
      if (hasA !== hasB) {
        if (hasA) {
          selSet.delete(pA);
          selSet.add(pB);
        } else {
          selSet.delete(pB);
          selSet.add(pA);
        }
      }
      return {
        ...cur,
        slides: nextSlides,
        selectedSamplePages: Array.from(selSet),
      };
    });
  };

  const handleDuplicateSlide = (idx: number) => {
    if (!draft) return;
    mutateDraft((cur) => {
      const src = cur.slides[idx];
      const clone: SkeletonSlide = {
        ...src,
        title: `${src.title}（扩展页）`,
        points: [...src.points],
      };
      const nextSlides = [...cur.slides];
      nextSlides.splice(idx + 1, 0, clone);
      const insertedPage = idx + 2;
      const nextSel = cur.selectedSamplePages.map((p) => (p >= insertedPage ? p + 1 : p));
      return { ...cur, slides: nextSlides, selectedSamplePages: nextSel };
    });
  };

  const handleDeleteSlide = (idx: number) => {
    if (!draft) return;
    if (draft.slides.length <= 1) {
      onNotifyToast('error', '至少保留 1 页骨架');
      return;
    }
    const delPage = idx + 1;
    mutateDraft((cur) => {
      const nextSlides = cur.slides.filter((_, i) => i !== idx);
      const nextSel = cur.selectedSamplePages
        .filter((p) => p !== delPage)
        .map((p) => (p > delPage ? p - 1 : p));
      return { ...cur, slides: nextSlides, selectedSamplePages: nextSel };
    });
  };

  const handleAddSlide = () => {
    if (!draft) return;
    mutateDraft((cur) => {
      const newPageNum = cur.slides.length + 1;
      const nextSlide: SkeletonSlide = {
        page: newPageNum,
        section: '新增章节',
        pageType: '核心观点页',
        title: `第 ${newPageNum} 页核心内容`,
        summary: '',
        points: ['核心要点一', '核心要点二'],
        visualIdea: '图文结合 / 原生图表展示',
        tone: 'light',
      };
      return { ...cur, slides: [...cur.slides, nextSlide] };
    });
    setEditingIndex(draft.slides.length);
  };

  const handleStartSampleFromSkeleton = async () => {
    if (!draft || isWindowWorking) return;
    const picked = draft.selectedSamplePages.length > 0
      ? draft.selectedSamplePages
      : pickRecommended3(draft.slides);
    if (picked.length === 0) {
      onNotifyToast('error', '请至少选择 1 页用于制作样稿');
      return;
    }

    setBusy('startSample');
    try {
      if (dirty || !order.skeleton) {
        const saved = await saveOrderSkeletonApi(order.slug, {
          ...draft,
          selectedSamplePages: picked,
        });
        lastSyncedRef.current = `${saved.slug}|${saved.skeleton?.updatedAt || ''}|${saved.skeleton?.slides.length || 0}`;
        onOrderUpdated(saved);
        setDirty(false);
      }
      const labels = picked.map((p) => `第 ${p} 页`).join('、');
      const res = await handoffOrderApi(order.slug, {
        stage: 'sample',
        samplePages: picked,
        feedback: `页面骨架（共 ${draft.slides.length} 页）已确认，请按选定的 ${picked.length} 页（${labels}）制作样稿。`,
        model: runModel || undefined,
        effort: runModel ? runEffort || undefined : undefined,
        focusWindow: true,
      });
      onOrderUpdated(res.order);
      onNotifyToast('success', `已启动样稿制作（${labels}），后台完成后会自动更新预览`);
      onSampleStarted();
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  if (!draft) {
    return (
      <section className="studio-section">
        <div className="section-header">
          <div>
            <div className="section-title">
              <LayoutGrid size={15} style={{ color: 'var(--accent-gold)' }} />
              可视化页面骨架（先定页数与每页框架，再选 3 页做样稿）
            </div>
            <div className="section-sub">
              在制作 PPT 样稿前，先规划整套 PPT 的页数、每页标题要点和版式思路；确认并微调骨架后，挑选 3 页生成视觉样稿
            </div>
          </div>
        </div>

        {isWindowWorking ? (
          <div className="wip-stage-box">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="pulse-dot" />
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--ink-warn)' }}>
                  独立窗口正在梳理需求并生成可视化页面骨架...
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  生成并过审后，页面骨架卡片将每 5 秒自动同步显示在这里，无需手动刷新。
                </div>
              </div>
            </div>
          </div>
        ) : null}

        <div className="sub-card" style={{ padding: 18 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 8, color: 'var(--accent-gold)' }}>
            当前尚未生成可视化页面骨架（02_skeleton.json）
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.7, marginBottom: 12 }}>
            你可以点击下方让制作窗口 AI 根据原稿自动生成逐页骨架卡片，也可以先建一套 10 页标准框架手动增删修改。
          </div>

          {!isReadOnlyArchive ? (
            <>
              <textarea
                className="field-textarea"
                style={{ minHeight: 76, marginBottom: 10 }}
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="可选补充对页面骨架的要求，例如：控制在 12 页左右，第 4 页放区域销售对比柱状图，最后加 1 页实施时间轴..."
              />

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--text-secondary)' }}>
                  <Cpu size={12} />
                  执行模型：
                </span>
                <select
                  className="field-select"
                  style={{ width: 210, height: 28, fontSize: 11.5 }}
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

                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy !== null || isWindowWorking}
                  onClick={handleAiGenerateSkeleton}
                >
                  <RefreshCw size={13} />
                  {isWindowWorking
                    ? '窗口正在生成骨架...'
                    : busy === 'aiSkeleton'
                      ? '正在启动生成...'
                      : '生成页面骨架'}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy !== null}
                  onClick={handleInitManualSkeleton}
                >
                  <Plus size={13} />
                  手工起稿（10 页基础骨架）
                </button>
              </div>
            </>
          ) : (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              此历史项目归档时尚未记录结构化页面骨架 JSON，可在「项目素材 / 最终成稿」中查看文件。
            </div>
          )}
        </div>
      </section>
    );
  }

  const editingSlide =
    editingIndex !== null && draft.slides[editingIndex]
      ? draft.slides[editingIndex]
      : null;

  const previewSlide =
    previewIndex !== null && draft.slides[previewIndex]
      ? draft.slides[previewIndex]
      : null;

  return (
    <>
      <section className="studio-section">
        <div className="section-header" style={{ marginBottom: 10 }}>
          <div>
            <div className="section-title">
              <LayoutGrid size={15} style={{ color: 'var(--accent-gold)' }} />
              页面骨架与选页打样（共 {draft.slides.length} 页）
              <span className="badge badge-gold">
                已选 {draft.selectedSamplePages.length} 页作样稿
              </span>
              {dirty ? <span className="badge badge-review">有未保存修改</span> : null}
            </div>
            <div className="section-sub">
              点击任意卡片可放大阅读完整要点；点「编辑」调整内容、上下排序或增删页数；勾选 3 页后点底部「按所选页数开始制作样稿」
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setViewMode((v) => (v === 'grid' ? 'wide' : 'grid'))}
              title={viewMode === 'grid' ? '切换为大卡宽幅阅读' : '切换为紧凑网格'}
            >
              <Rows3 size={12} />
              {viewMode === 'grid' ? '宽幅阅读' : '紧凑网格'}
            </button>
            {!isReadOnlyArchive ? (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    mutateDraft((cur) => ({
                      ...cur,
                      selectedSamplePages: pickRecommended3(cur.slides),
                    }))
                  }
                >
                  <SlidersHorizontal size={12} />
                  推荐勾选 3 页
                </button>
                <button type="button" className="btn btn-sm" onClick={handleAddSlide}>
                  <Plus size={12} />
                  新增一页
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-gold"
                  disabled={busy === 'save'}
                  onClick={() => handleSave()}
                >
                  <Save size={12} />
                  {busy === 'save' ? '保存中...' : '保存骨架'}
                </button>
              </>
            ) : null}
          </div>
        </div>

        {isWindowWorking ? (
          <div className="wip-stage-box">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="pulse-dot" />
              <div>
                <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--ink-warn)' }}>
                  独立窗口正在执行「{order.stageLabel}」，暂勿重复提交 AI 指令
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  当前可放心放大浏览骨架卡片；待后台本轮任务完成后，启动按钮会自动解锁。
                </div>
              </div>
            </div>
          </div>
        ) : null}

        {/* Storyline + AI Re-plan Strip */}
        <div className="sub-card" style={{ marginBottom: 12, padding: '10px 12px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: isReadOnlyArchive ? '1fr' : '1.3fr 1fr', gap: 10 }}>
            <div>
              <label className="field-label" style={{ marginBottom: 4 }}>整体叙事主线</label>
              <input
                className="field-input"
                style={{ height: 30, fontSize: 12 }}
                disabled={isReadOnlyArchive}
                value={draft.storyline}
                onChange={(e) =>
                  mutateDraft((cur) => ({ ...cur, storyline: e.target.value }))
                }
                placeholder="例如：背景痛点梳理 -> 核心数据对比 -> 实施规划"
              />
            </div>

            {!isReadOnlyArchive ? (
              <div>
                <label className="field-label" style={{ marginBottom: 4 }}>让 AI 整体增删或重排骨架</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input
                    className="field-input"
                    style={{ height: 30, fontSize: 12 }}
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder="例如：拆出 1 页区域地图对比，精简到 12 页..."
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ flexShrink: 0, height: 30 }}
                    disabled={busy === 'aiSkeleton' || isWindowWorking}
                    onClick={handleAiGenerateSkeleton}
                  >
                    <RefreshCw size={12} />
                    {isWindowWorking
                      ? '运行中...'
                      : busy === 'aiSkeleton'
                        ? '执行中...'
                        : '按意见重排骨架'}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Storyboard Grid */}
        <div className={`skeleton-grid ${viewMode === 'wide' ? 'wide' : ''}`}>
          {draft.slides.map((slide, idx) => {
            const isPicked = draft.selectedSamplePages.includes(slide.page);
            return (
              <div
                key={`slide-${slide.page}`}
                className={`skeleton-card skeleton-card-clickable ${isPicked ? 'picked' : ''}`}
                onClick={() => setPreviewIndex(idx)}
                title="点击放大查看该页完整骨架内容"
              >
                <div className={`skeleton-tone-bar ${slide.tone === 'dark' ? 'dark' : 'light'}`} />

                <div className="skeleton-card-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <span className="badge badge-stage mono">第 {slide.page} 页</span>
                    <span className="badge">{slide.pageType}</span>
                  </div>

                  {!isReadOnlyArchive ? (
                    <button
                      type="button"
                      className={`btn btn-sm ${isPicked ? 'btn-gold' : ''}`}
                      style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSamplePage(slide.page);
                      }}
                    >
                      {isPicked ? (
                        <>
                          <Check size={11} />
                          已选样稿
                        </>
                      ) : (
                        '选作样稿'
                      )}
                    </button>
                  ) : isPicked ? (
                    <span className="badge badge-gold">样稿页</span>
                  ) : null}
                </div>

                <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>
                  {slide.section} · {slide.tone === 'dark' ? '深色底' : '浅色底'}
                </div>

                <div
                  style={{
                    fontWeight: 600,
                    fontSize: viewMode === 'wide' ? 14.5 : 13,
                    lineHeight: 1.4,
                    marginTop: 4,
                    color: 'var(--text-primary)',
                  }}
                >
                  {slide.title}
                </div>

                {slide.summary ? (
                  <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                    {slide.summary}
                  </div>
                ) : null}

                {slide.points.length > 0 ? (
                  <ul className="skeleton-points">
                    {(viewMode === 'wide' ? slide.points : slide.points.slice(0, 4)).map((pt, pIdx) => (
                      <li key={pIdx}>{pt}</li>
                    ))}
                    {viewMode === 'grid' && slide.points.length > 4 ? (
                      <li style={{ color: 'var(--text-muted)' }}>
                        +{slide.points.length - 4} 条（点击放大查看全部）...
                      </li>
                    ) : null}
                  </ul>
                ) : null}

                {slide.visualIdea ? (
                  <div
                    style={{
                      marginTop: 'auto',
                      paddingTop: 6,
                      fontSize: 11,
                      color: 'var(--ink-accent)',
                      borderTop: '1px dashed var(--border-hairline)',
                    }}
                  >
                    视觉/版式：{slide.visualIdea}
                  </div>
                ) : null}

                <div
                  className="skeleton-card-actions"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                    onClick={() => setPreviewIndex(idx)}
                  >
                    <Maximize2 size={11} />
                    放大
                  </button>
                  {!isReadOnlyArchive ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ flex: 1, height: 24, fontSize: 11 }}
                        onClick={() => setEditingIndex(idx)}
                      >
                        <Edit3 size={11} />
                        编辑
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 24, padding: '0 6px' }}
                        title="前移一页"
                        disabled={idx === 0}
                        onClick={() => handleSwapSlide(idx, -1)}
                      >
                        <ArrowUp size={11} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 24, padding: '0 6px' }}
                        title="后移一页"
                        disabled={idx === draft.slides.length - 1}
                        onClick={() => handleSwapSlide(idx, 1)}
                      >
                        <ArrowDown size={11} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 24, padding: '0 6px' }}
                        title="复制此页到下方"
                        onClick={() => handleDuplicateSlide(idx)}
                      >
                        <Copy size={11} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 24, padding: '0 6px', color: 'var(--ink-danger)' }}
                        title="删除此页"
                        onClick={() => handleDeleteSlide(idx)}
                      >
                        <Trash2 size={11} />
                      </button>
                    </>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Sample Launch Bar */}
        {!isReadOnlyArchive ? (
          <div className="skeleton-launch-bar">
            <div style={{ flex: 1, minWidth: 260 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-gold)', marginBottom: 6 }}>
                已选定制作样稿的具体页面（建议选 3 页，当前已选 {draft.selectedSamplePages.length} 页）
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {draft.selectedSamplePages.length > 0 ? (
                  draft.selectedSamplePages.map((p) => {
                    const s = draft.slides[p - 1];
                    return (
                      <span key={p} className="skeleton-chip">
                        第 {p} 页 · {s?.pageType || '页面'}
                        <button
                          type="button"
                          onClick={() => handleToggleSamplePage(p)}
                          title="取消选中"
                        >
                          ×
                        </button>
                      </span>
                    );
                  })
                ) : (
                  <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    尚未勾选具体页面（点击卡片右上角「选作样稿」，或点右上方「推荐勾选 3 页」）
                  </span>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <select
                className="field-select"
                style={{ width: 195, height: 30, fontSize: 11.5 }}
                value={runModel}
                onChange={(e) => {
                  const next = e.target.value;
                  setRunModel(next);
                  setRunEffort((prev) => resolveEffortOnModelChange(next, prev));
                }}
                title="制作样稿所用模型"
              >
                {STUDIO_MODEL_OPTIONS.map((opt) => (
                  <option key={opt.value || 'auto'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <select
                className="field-select"
                style={{ width: 110, height: 30, fontSize: 11.5 }}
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

              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={
                  busy === 'startSample' ||
                  isWindowWorking ||
                  draft.selectedSamplePages.length === 0
                }
                onClick={handleStartSampleFromSkeleton}
              >
                <ArrowRight size={15} />
                {isWindowWorking
                  ? '窗口制作中（请稍候）'
                  : busy === 'startSample'
                    ? '正在启动样稿制作...'
                    : `按所选 ${draft.selectedSamplePages.length} 页开始制作样稿`}
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* Single-Page Zoom Preview Modal */}
      {previewSlide && previewIndex !== null ? (
        <div className="modal-backdrop modal-backdrop-top" onClick={() => setPreviewIndex(null)}>
          <div
            className="modal-card"
            style={{ width: 'min(820px, 94vw)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="badge badge-stage mono">
                  第 {previewSlide.page} / {draft.slides.length} 页
                </span>
                <span className="badge badge-gold">{previewSlide.pageType}</span>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  {previewSlide.section} · {previewSlide.tone === 'dark' ? '深色页面' : '浅色页面'}
                </span>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setPreviewIndex(null)}>
                <X size={14} />
              </button>
            </div>

            <div className={`skeleton-tone-bar ${previewSlide.tone === 'dark' ? 'dark' : 'light'}`} style={{ marginBottom: 14 }} />

            <h2 style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.4, margin: '0 0 8px' }}>
              {previewSlide.title}
            </h2>

            {previewSlide.summary ? (
              <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: 12 }}>
                {previewSlide.summary}
              </div>
            ) : null}

            <div className="sub-card" style={{ marginBottom: 12, padding: '12px 14px' }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-gold)', marginBottom: 6 }}>
                本页核心内容要点（完整展示）
              </div>
              {previewSlide.points.length > 0 ? (
                <ul className="skeleton-preview-points">
                  {previewSlide.points.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              ) : (
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>暂无分条要点</div>
              )}
            </div>

            {previewSlide.visualIdea ? (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 5,
                  border: '1px solid var(--border-accent)',
                  background: 'var(--bg-accent)',
                  marginBottom: 12,
                }}
              >
                <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ink-accent)', marginBottom: 4 }}>
                  视觉与版式构想
                </div>
                <div style={{ fontSize: 13, lineHeight: 1.65, color: 'var(--text-primary)' }}>
                  {previewSlide.visualIdea}
                </div>
              </div>
            ) : null}

            {previewSlide.notes ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 12 }}>
                备注：{previewSlide.notes}
              </div>
            ) : null}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingTop: 10, borderTop: '1px solid var(--border-hairline)' }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={previewIndex <= 0}
                  onClick={() => setPreviewIndex(previewIndex - 1)}
                >
                  <ChevronLeft size={13} />
                  上一页
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={previewIndex >= draft.slides.length - 1}
                  onClick={() => setPreviewIndex(previewIndex + 1)}
                >
                  下一页
                  <ChevronRight size={13} />
                </button>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {!isReadOnlyArchive ? (
                  <>
                    <button
                      type="button"
                      className={`btn ${draft.selectedSamplePages.includes(previewSlide.page) ? 'btn-gold' : ''}`}
                      onClick={() => handleToggleSamplePage(previewSlide.page)}
                    >
                      <Check size={13} />
                      {draft.selectedSamplePages.includes(previewSlide.page)
                        ? '已选作样稿（点此取消）'
                        : '选作样稿页'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        const target = previewIndex;
                        setPreviewIndex(null);
                        setEditingIndex(target);
                      }}
                    >
                      <Edit3 size={13} />
                      切换到编辑模式
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Single-Page Edit Modal */}
      {editingSlide && editingIndex !== null ? (
        <div className="modal-backdrop modal-backdrop-top" onClick={() => setEditingIndex(null)}>
          <div
            className="modal-card"
            style={{ width: 'min(680px, 94vw)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div>
                <span className="modal-title">编辑第 {editingSlide.page} 页骨架</span>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 2 }}>
                  修改标题、核心要点与视觉构想后点「完成并保存」即可同步写入骨架文件
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setEditingIndex(null)}>
                <X size={14} />
              </button>
            </div>

            <div className="equal-grid">
              <div className="field-group">
                <label className="field-label">页面类型</label>
                <select
                  className="field-select"
                  value={editingSlide.pageType}
                  onChange={(e) => {
                    const val = e.target.value;
                    mutateDraft((cur) => ({
                      ...cur,
                      slides: cur.slides.map((s, i) =>
                        i === editingIndex ? { ...s, pageType: val } : s,
                      ),
                    }));
                  }}
                >
                  {SLIDE_PAGE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                  {!SLIDE_PAGE_TYPES.includes(editingSlide.pageType as (typeof SLIDE_PAGE_TYPES)[number]) ? (
                    <option value={editingSlide.pageType}>{editingSlide.pageType}</option>
                  ) : null}
                </select>
              </div>

              <div className="field-group">
                <label className="field-label">明暗基调</label>
                <select
                  className="field-select"
                  value={editingSlide.tone === 'dark' ? 'dark' : 'light'}
                  onChange={(e) => {
                    const tone = e.target.value === 'dark' ? 'dark' : 'light';
                    mutateDraft((cur) => ({
                      ...cur,
                      slides: cur.slides.map((s, i) =>
                        i === editingIndex ? { ...s, tone } : s,
                      ),
                    }));
                  }}
                >
                  <option value="light">浅色页面（常规内容页）</option>
                  <option value="dark">深色页面（封面 / 过渡 / 收尾）</option>
                </select>
              </div>
            </div>

            <div className="equal-grid">
              <div className="field-group">
                <label className="field-label">所属章节</label>
                <input
                  className="field-input"
                  value={editingSlide.section}
                  onChange={(e) => {
                    const val = e.target.value;
                    mutateDraft((cur) => ({
                      ...cur,
                      slides: cur.slides.map((s, i) =>
                        i === editingIndex ? { ...s, section: val } : s,
                      ),
                    }));
                  }}
                />
              </div>

              <div className="field-group">
                <label className="field-label">视觉 / 版式构想</label>
                <input
                  className="field-input"
                  value={editingSlide.visualIdea}
                  onChange={(e) => {
                    const val = e.target.value;
                    mutateDraft((cur) => ({
                      ...cur,
                      slides: cur.slides.map((s, i) =>
                        i === editingIndex ? { ...s, visualIdea: val } : s,
                      ),
                    }));
                  }}
                  placeholder="如：左图右文 / 原生柱状图对比 / 细线时间轴"
                />
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">结论式大标题</label>
              <input
                className="field-input"
                value={editingSlide.title}
                onChange={(e) => {
                  const val = e.target.value;
                  mutateDraft((cur) => ({
                    ...cur,
                    slides: cur.slides.map((s, i) =>
                      i === editingIndex ? { ...s, title: val } : s,
                    ),
                  }));
                }}
              />
            </div>

            <div className="field-group">
              <label className="field-label">本页核心要点（每行一条）</label>
              <textarea
                className="field-textarea"
                style={{ minHeight: 110 }}
                value={editingSlide.points.join('\n')}
                onChange={(e) => {
                  const pts = e.target.value.split(/\r?\n/);
                  mutateDraft((cur) => ({
                    ...cur,
                    slides: cur.slides.map((s, i) =>
                      i === editingIndex ? { ...s, points: pts } : s,
                    ),
                  }));
                }}
              />
            </div>

            <div className="field-group">
              <label className="field-label">一句简述 / 补充说明（可选）</label>
              <input
                className="field-input"
                value={editingSlide.summary}
                onChange={(e) => {
                  const val = e.target.value;
                  mutateDraft((cur) => ({
                    ...cur,
                    slides: cur.slides.map((s, i) =>
                      i === editingIndex ? { ...s, summary: val } : s,
                    ),
                  }));
                }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer', fontSize: 12.5, color: 'var(--accent-gold)' }}>
                <input
                  type="checkbox"
                  checked={draft.selectedSamplePages.includes(editingSlide.page)}
                  onChange={() => handleToggleSamplePage(editingSlide.page)}
                />
                加入样稿制作列表
              </label>

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={editingIndex <= 0}
                  onClick={() => setEditingIndex(editingIndex - 1)}
                >
                  上一页
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={editingIndex >= draft.slides.length - 1}
                  onClick={() => setEditingIndex(editingIndex + 1)}
                >
                  下一页
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy === 'save'}
                  onClick={async () => {
                    const normalizedSlides = draft.slides.map((s, idx) =>
                      idx === editingIndex
                        ? { ...s, points: s.points.map((x) => x.trim()).filter(Boolean) }
                        : s,
                    );
                    const nextDraft = { ...draft, slides: normalizedSlides };
                    setDraft(nextDraft);
                    const ok = await handleSave(nextDraft);
                    if (ok) setEditingIndex(null);
                  }}
                >
                  <Save size={13} />
                  {busy === 'save' ? '保存中...' : '完成并保存'}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};
