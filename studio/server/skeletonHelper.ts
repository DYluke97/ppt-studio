import fs from 'fs';
import path from 'path';
import type { DeckSkeleton, SkeletonSlide } from '@shared/types';

function nowMinuteStr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function pickRecommendedSamplePages(slides: SkeletonSlide[], count = 3): number[] {
  if (!slides.length) return [];
  const total = slides.length;
  const want = Math.min(count, total);
  const picked: number[] = [];

  const firstPage = slides[0]?.page ?? 1;
  picked.push(firstPage);

  const nonCoverCandidates = slides.filter((s, idx) => {
    if (idx === 0) return false;
    const pt = (s.pageType || '').trim();
    if (idx === total - 1 && /封底|致谢/.test(pt)) return false;
    if (/目录/.test(pt) && total >= 5) return false;
    return true;
  });

  const pool =
    nonCoverCandidates.length >= want - 1
      ? nonCoverCandidates
      : slides.filter((_, idx) => idx > 0);

  if (pool.length > 0 && picked.length < want) {
    const need = want - picked.length;
    for (let i = 0; i < need; i += 1) {
      const pos =
        need === 1
          ? Math.floor(pool.length / 2)
          : Math.round((i * (pool.length - 1)) / Math.max(1, need - 1));
      const candidate = pool[Math.min(pool.length - 1, Math.max(0, pos))];
      if (candidate && !picked.includes(candidate.page)) {
        picked.push(candidate.page);
      }
    }
  }

  for (const s of slides) {
    if (picked.length >= want) break;
    if (!picked.includes(s.page)) picked.push(s.page);
  }

  return Array.from(new Set(picked)).sort((a, b) => a - b);
}

export function normalizeSkeleton(
  raw: Partial<DeckSkeleton> | null | undefined,
  fallbackTitle: string,
): DeckSkeleton {
  const rawSlides = Array.isArray(raw?.slides) ? raw!.slides : [];
  const slides: SkeletonSlide[] = rawSlides.map((s, idx) => {
    const points = Array.isArray(s?.points)
      ? s.points.map((x) => String(x ?? '').trim()).filter(Boolean)
      : typeof s?.points === 'string'
        ? String(s.points)
            .split(/\r?\n|；|;/)
            .map((x) => x.trim())
            .filter(Boolean)
        : [];
    const toneRaw = String(s?.tone ?? '').toLowerCase();
    const tone: 'dark' | 'light' =
      toneRaw === 'dark' || toneRaw === '深色'
        ? 'dark'
        : toneRaw === 'light' || toneRaw === '浅色'
          ? 'light'
          : idx === 0
            ? 'dark'
            : 'light';
    return {
      page: idx + 1,
      section: String(s?.section ?? (idx === 0 ? '封面' : '核心章节')).trim() || '核心章节',
      pageType:
        String(s?.pageType ?? (idx === 0 ? '封面页' : '核心观点页')).trim() || '核心观点页',
      title: String(s?.title ?? '').trim() || `第 ${idx + 1} 页标题`,
      summary: String(s?.summary ?? '').trim(),
      points,
      visualIdea: String(s?.visualIdea ?? '').trim(),
      tone,
      notes: s?.notes ? String(s.notes).trim() : '',
    };
  });

  const maxPage = slides.length;
  const rawPicked = Array.isArray(raw?.selectedSamplePages)
    ? raw!.selectedSamplePages
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= maxPage)
    : [];
  const uniquePicked = Array.from(new Set(rawPicked)).sort((a, b) => a - b);
  const selectedSamplePages =
    uniquePicked.length > 0 ? uniquePicked : pickRecommendedSamplePages(slides, 3);

  return {
    version: Number(raw?.version || 1),
    title: String(raw?.title ?? fallbackTitle).trim() || fallbackTitle,
    targetPageCount: slides.length,
    storyline: String(raw?.storyline ?? '').trim(),
    selectedSamplePages,
    updatedAt: String(raw?.updatedAt ?? nowMinuteStr()).trim() || nowMinuteStr(),
    slides,
  };
}

export function parseSkeletonFromOutlineMd(
  md: string,
  fallbackTitle: string,
): DeckSkeleton | null {
  if (!md || !md.trim()) return null;

  const lines = md.split(/\r?\n/);
  const storylineParts: string[] = [];
  let inStory = false;
  for (const line of lines) {
    if (/^##\s*1\./.test(line)) {
      inStory = true;
      continue;
    }
    if (/^##\s*2\./.test(line)) {
      inStory = false;
      break;
    }
    if (inStory && line.trim() && !line.trim().startsWith('>')) {
      storylineParts.push(line.replace(/^-+\s*/, '').trim());
    }
  }

  const parsedSlides: SkeletonSlide[] = [];
  const pickedPages: number[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
    if (cells.length < 5) continue;
    const pageToken = cells[0];
    if (/^(页码|:---)/i.test(pageToken)) continue;
    const mPage = /(\d+)/.exec(pageToken);
    if (!mPage) continue;

    const section = cells[1] || '核心章节';
    const title = (cells[2] || '').replace(/\*\*/g, '').trim();
    if (!title) continue;

    const pointsRaw = cells[3] || '';
    const points = pointsRaw
      .split(/<br\s*\/?>|；|;|\s+·\s+/i)
      .map((x) => x.trim())
      .filter(Boolean);
    const toneStr = cells[4] || '';
    const tone: 'dark' | 'light' = /深|dark/i.test(toneStr) ? 'dark' : 'light';
    const layoutProto = cells[5] || '';
    const visualCarrier = cells[6] || '';
    const remark = cells[7] || '';

    const pageType =
      parsedSlides.length === 0 && /封/.test(section)
        ? '封面页'
        : /目录/.test(section)
          ? '目录页'
          : /图表|Chart|数据/i.test(`${layoutProto} ${visualCarrier}`)
            ? '数据图表页'
            : /对比/.test(layoutProto)
              ? '对比分析页'
              : /流程|时间轴|路径/.test(layoutProto)
                ? '流程时间轴'
                : '核心观点页';

    const visualIdea = [layoutProto, visualCarrier].filter(Boolean).join(' · ');
    const pageNum = parsedSlides.length + 1;
    if (/选定样稿页|样稿页/.test(remark)) {
      pickedPages.push(pageNum);
    }

    parsedSlides.push({
      page: pageNum,
      section,
      pageType,
      title,
      summary: points[0] || '',
      points,
      visualIdea,
      tone,
      notes: remark.replace(/\*+/g, '').trim(),
    });
  }

  if (parsedSlides.length === 0) return null;

  return normalizeSkeleton(
    {
      version: 1,
      title: fallbackTitle,
      storyline: storylineParts.join(' / '),
      selectedSamplePages: pickedPages,
      slides: parsedSlides,
    },
    fallbackTitle,
  );
}

export function renderOutlineMdFromSkeleton(
  skeleton: DeckSkeleton,
  meta: { slug: string; client: string; topic: string },
): string {
  const esc = (v: string) => String(v ?? '').replace(/\|/g, '｜').replace(/\r?\n/g, ' ');
  const selectedSet = new Set(skeleton.selectedSamplePages || []);

  const rows = skeleton.slides.map((s) => {
    const pCode = `第 ${s.page} 页`;
    const toneLabel = s.tone === 'dark' ? '深色页面' : '浅色页面';
    const pointsText =
      s.points.length > 0 ? s.points.map(esc).join('；') : esc(s.summary || '');
    const sampleMark = selectedSet.has(s.page) ? '**【选定样稿页】**' : esc(s.notes || '');
    return `| ${pCode} | ${esc(s.section)} | ${esc(s.title)} | ${pointsText} | ${toneLabel} | ${esc(s.pageType)} | ${esc(s.visualIdea)} | ${sampleMark} |`;
  });

  const sampleList = skeleton.slides
    .filter((s) => selectedSet.has(s.page))
    .map(
      (s) =>
        `- **第 ${s.page} 页（${s.pageType}）**：${s.title}${s.visualIdea ? `（视觉：${s.visualIdea}）` : ''}`,
    );

  return `# 02 · PPT 结论式大纲、页面骨架与构图契约

> 项目编号：\`${meta.slug}\` | 客户/项目：\`${meta.client}\` | 主题：\`${meta.topic}\` | 总页数：**${skeleton.slides.length} 页** | 更新时间：${skeleton.updatedAt}

## 1. 整体叙事主线（Storyline）
- ${skeleton.storyline || '按已确认页面骨架逐页递进展开。'}

## 2. 逐页骨架与版式规划表（与 \`02_skeleton.json\` 双向同步）
> **硬规则**：
> 1. 每一页结论式标题必须清晰直白、大白话好懂；
> 2. 相邻两页避免同一种版式原型连续重复，数据对比优先采用原生 PPT 图表与表格；
> 3. 标记 **【选定样稿页】** 的页面为工作台勾选的样稿重点页。

| 页码 | 章节 | 结论式标题 | 页面核心要点 | 明暗节奏 | 页面类型 | 视觉与版式构想 | 样稿选中/备注 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${rows.join('\n')}

## 3. 本轮选定样稿页清单（共 ${selectedSet.size} 页）
${sampleList.length > 0 ? sampleList.join('\n') : '- 暂未指定（默认取前 3 页）'}
`;
}

export function readOrderSkeleton(orderDir: string, topic: string): DeckSkeleton | null {
  const jsonPath = path.join(orderDir, '02_skeleton.json');
  if (fs.existsSync(jsonPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as Partial<DeckSkeleton>;
      if (parsed && Array.isArray(parsed.slides) && parsed.slides.length > 0) {
        return normalizeSkeleton(parsed, topic);
      }
    } catch {
      // fall through to outline fallback
    }
  }
  const outlinePath = path.join(orderDir, '02_outline.md');
  if (fs.existsSync(outlinePath)) {
    try {
      const md = fs.readFileSync(outlinePath, 'utf-8');
      return parseSkeletonFromOutlineMd(md, topic);
    } catch {
      return null;
    }
  }
  return null;
}

export function writeOrderSkeleton(
  orderDir: string,
  skeletonInput: Partial<DeckSkeleton>,
  meta: { slug: string; client: string; topic: string },
): DeckSkeleton {
  const existing = readOrderSkeleton(orderDir, meta.topic);
  const normalized = normalizeSkeleton(
    {
      ...skeletonInput,
      version: Math.max(
        Number(skeletonInput.version || 0),
        existing?.version ? existing.version + 1 : 1,
      ),
      updatedAt: nowMinuteStr(),
    },
    meta.topic,
  );
  fs.writeFileSync(
    path.join(orderDir, '02_skeleton.json'),
    JSON.stringify(normalized, null, 2),
    'utf-8',
  );
  fs.writeFileSync(
    path.join(orderDir, '02_outline.md'),
    renderOutlineMdFromSkeleton(normalized, meta),
    'utf-8',
  );
  return normalized;
}
