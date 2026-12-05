import fs from 'fs';
import path from 'path';
import type { FontEntry, IconEntry, StockAssetItem, StockCatalogResponse } from '@shared/types';
import { STOCK_ASSETS_ROOT } from './config';

function scanAssetSubdir(dir: string, category: string, maxItems = 120): StockAssetItem[] {
  if (!dir || !fs.existsSync(dir)) return [];
  const items: StockAssetItem[] = [];
  const walk = (cur: string, depth: number) => {
    if (items.length >= maxItems) return;
    for (const entry of fs.readdirSync(cur, { withFileTypes: true })) {
      if (items.length >= maxItems) break;
      if (entry.name.startsWith('.') || entry.name.startsWith('~$')) continue;
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        if (depth < 2) walk(full, depth + 1);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!['.png', '.jpg', '.jpeg', '.webp', '.svg', '.pptx', '.potx', '.pdf'].includes(ext)) {
          continue;
        }
        const st = fs.statSync(full);
        items.push({
          id: `${category}:${full}`,
          name: entry.name,
          category,
          absPath: full,
          ext,
          size: st.size,
          isImage: ['.png', '.jpg', '.jpeg', '.webp', '.svg'].includes(ext),
          isPptx: ext === '.pptx' || ext === '.potx',
          isPdf: ext === '.pdf',
        });
      }
    }
  };
  walk(dir, 0);
  return items;
}

const BUILTIN_OPEN_FONTS: FontEntry[] = [
  {
    id: 'smiley_sans',
    displayCn: '得意黑',
    family: 'Smiley Sans',
    category: '潮流标题无衬线',
    lang: 'cjk',
    license: 'SIL OFL 1.1',
    styleTags: ['发布会', '潮流斜体', '年轻科技'],
    aliases: ['得意黑', 'Smiley Sans'],
    installed: false,
  },
  {
    id: 'lxgw_neo_xihei',
    displayCn: '霞鹜新晰黑',
    family: 'LXGW Neo XiHei',
    category: '现代正文无衬线',
    lang: 'cjk',
    license: 'SIL OFL 1.1',
    styleTags: ['屏幕清晰', '科技', '咨询报告'],
    aliases: ['霞鹜新晰黑', 'LXGW Neo XiHei'],
    installed: false,
  },
  {
    id: 'lxgw_wenkai',
    displayCn: '霞鹜文楷',
    family: 'LXGW WenKai',
    category: '东方人文楷体',
    lang: 'cjk',
    license: 'SIL OFL 1.1',
    styleTags: ['国风', '文化', '教育', '讲课'],
    aliases: ['霞鹜文楷', 'LXGW WenKai'],
    installed: false,
  },
  {
    id: 'source_han_serif',
    displayCn: '思源宋体',
    family: 'Source Han Serif SC',
    category: '经典端庄衬线',
    lang: 'cjk',
    license: 'SIL OFL 1.1',
    styleTags: ['政务', '杂志', '学术', '高端'],
    aliases: ['思源宋体', 'Noto Serif SC'],
    installed: false,
  },
  {
    id: 'source_han_sans',
    displayCn: '思源黑体',
    family: 'Source Han Sans SC',
    category: '通用商业无衬线',
    lang: 'cjk',
    license: 'SIL OFL 1.1',
    styleTags: ['商务', '咨询', '极简'],
    aliases: ['思源黑体', 'Noto Sans SC'],
    installed: false,
  },
  {
    id: 'jetbrains_mono',
    displayCn: 'JetBrains Mono',
    family: 'JetBrains Mono',
    category: '等宽数据/代码字体',
    lang: 'latin',
    license: 'SIL OFL 1.1',
    styleTags: ['代码', '数据', '蓝图', '科技'],
    aliases: ['JetBrains Mono'],
    installed: false,
  },
];

let cachedIcons: IconEntry[] | null = null;

function getIconsRoot(): string {
  if (!STOCK_ASSETS_ROOT) return '';
  const candidates = [
    path.join(STOCK_ASSETS_ROOT, '05_svg_icons'),
    path.join(STOCK_ASSETS_ROOT, 'icons'),
  ];
  return candidates.find((d) => fs.existsSync(d)) || '';
}

function loadIconIndex(): IconEntry[] {
  if (cachedIcons) return cachedIcons;
  const root = getIconsRoot();
  if (!root) {
    cachedIcons = [];
    return cachedIcons;
  }
  const out: IconEntry[] = [];
  const walk = (dir: string, pack: string, depth: number) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory() && depth < 3) {
        walk(full, depth === 0 ? entry.name : pack, depth + 1);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.svg')) {
        const rel = path.relative(root, full).replace(/\\/g, '/');
        out.push({
          id: rel,
          stem: path.basename(entry.name, '.svg'),
          pack: pack || 'custom',
          relPath: rel,
          absPath: full,
        });
      }
    }
  };
  walk(root, 'custom', 0);
  cachedIcons = out;
  return cachedIcons;
}

export function getStockCatalog(): StockCatalogResponse {
  const mounted = Boolean(STOCK_ASSETS_ROOT && fs.existsSync(STOCK_ASSETS_ROOT));
  if (!mounted) {
    return {
      cloudMounted: false,
      cloudRoot: STOCK_ASSETS_ROOT || '',
      catalogImages: [],
      industryBackgrounds: [],
      ossTemplates: [],
      fonts: BUILTIN_OPEN_FONTS,
      preinstalledFonts: BUILTIN_OPEN_FONTS.map((f) => ({
        id: f.id,
        display_cn: f.displayCn,
        family: f.family,
        aliases: f.aliases,
      })),
      totalIconCount: 0,
    };
  }

  const catalogImages = scanAssetSubdir(path.join(STOCK_ASSETS_ROOT, 'catalogs'), 'catalogs');
  const industryBackgrounds = scanAssetSubdir(
    path.join(STOCK_ASSETS_ROOT, 'backgrounds'),
    'backgrounds',
  );
  const ossTemplates = scanAssetSubdir(path.join(STOCK_ASSETS_ROOT, 'templates'), 'templates');
  const icons = loadIconIndex();

  return {
    cloudMounted: true,
    cloudRoot: STOCK_ASSETS_ROOT,
    catalogImages,
    industryBackgrounds,
    ossTemplates,
    fonts: BUILTIN_OPEN_FONTS,
    preinstalledFonts: BUILTIN_OPEN_FONTS.map((f) => ({
      id: f.id,
      display_cn: f.displayCn,
      family: f.family,
      aliases: f.aliases,
    })),
    totalIconCount: icons.length,
  };
}

export function searchIcons(
  query: string,
  pack = 'all',
  limit = 60,
): { total: number; packs: string[]; icons: IconEntry[] } {
  const all = loadIconIndex();
  const packs = Array.from(new Set(all.map((i) => i.pack))).sort();
  const q = (query || '').trim().toLowerCase();
  const filtered = all.filter((item) => {
    if (pack && pack !== 'all' && item.pack !== pack) return false;
    if (!q) return true;
    return item.stem.toLowerCase().includes(q) || item.relPath.toLowerCase().includes(q);
  });
  return {
    total: filtered.length,
    packs,
    icons: filtered.slice(0, limit),
  };
}

export function renderRecoloredSvg(relPath: string, colorHex: string): { svg: string; absPath: string } {
  const root = getIconsRoot();
  if (!root) {
    throw new Error('SVG icon library not configured (set stockAssetsDir in ppt-studio.config.json)');
  }
  const absPath = path.resolve(root, relPath);
  const normRoot = path.resolve(root);
  if (!absPath.startsWith(`${normRoot}${path.sep}`)) {
    throw new Error('Invalid icon path');
  }
  if (!fs.existsSync(absPath)) {
    throw new Error(`Icon not found: ${relPath}`);
  }
  const cleanHex = `#${(colorHex || '1450A3').replace(/[^a-fA-F0-9]/g, '').slice(0, 6) || '1450A3'}`;
  let svg = fs.readFileSync(absPath, 'utf-8');
  svg = svg
    .replace(/currentColor/g, cleanHex)
    .replace(/stroke="(?!none)[^"]*"/g, `stroke="${cleanHex}"`)
    .replace(/fill="(?!none)[^"]*"/g, `fill="${cleanHex}"`);
  return { svg, absPath };
}
