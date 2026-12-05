import fs from 'fs';
import path from 'path';
import type {
  TemplateCatalogItem,
  TemplateMatchItem,
  TemplateMatchResult,
  TemplateSelection,
} from '@shared/types';
import { REPO_ROOT, TEMPLATES_ROOT } from './config';

function collectPreviewImagesInDir(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const imgs: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isFile() && /\.(png|jpe?g|webp)$/i.test(entry.name)) {
      imgs.push(full);
    }
  }
  imgs.sort((a, b) => path.basename(a).localeCompare(path.basename(b), 'zh-CN', { numeric: true }));
  return imgs.slice(0, 12);
}

function scanUserDropInTemplates(): TemplateCatalogItem[] {
  if (!fs.existsSync(TEMPLATES_ROOT)) return [];
  const items: TemplateCatalogItem[] = [];

  const walk = (dir: string, depth: number) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name.startsWith('~$')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < 2) walk(full, depth + 1);
        continue;
      }
      if (!entry.isFile() || !/\.(pptx|potx)$/i.test(entry.name)) continue;

      const stem = path.basename(entry.name, path.extname(entry.name));
      const rel = path.relative(TEMPLATES_ROOT, full).replace(/\\/g, '/');
      const siblingPreviews = collectPreviewImagesInDir(path.dirname(full));
      const matchedPreviews = siblingPreviews.filter((p) =>
        path.basename(p).toLowerCase().includes(stem.toLowerCase()),
      );
      const previews = matchedPreviews.length > 0 ? matchedPreviews : siblingPreviews.slice(0, 4);

      items.push({
        id: `custom:${rel.replace(/[^a-zA-Z0-9\u4e00-\u9fff_-]+/g, '_')}`,
        name: stem,
        category: 'custom_template',
        categoryLabel: '自定义母版模板',
        subtitle: `本地模板目录 · ${rel}`,
        summary: `用户自行放入 templates/ 目录的原生可编辑母版文件（${entry.name}）。`,
        industries: ['通用商业', '自定义企业母版'],
        tones: ['自定义'],
        tags: ['自定义模板', '母版', 'pptx', stem],
        palette: ['#1E3A5F', '#F7F8FA', '#C8A24A'],
        hasMotion: false,
        sourcePath: path.dirname(full),
        pptxPath: full,
        previewImages: previews,
      });
    }
  };

  walk(TEMPLATES_ROOT, 0);
  return items;
}

const BUILTIN_STYLE_PRESETS: TemplateCatalogItem[] = [
  {
    id: 'style:editorial_xuan',
    name: '东方宣纸杂志风（Editorial Xuan）',
    category: 'style_preset',
    categoryLabel: '8 大原创高定皮肤',
    subtitle: '米白宣纸底 · 黛墨正文 · 朱砂点睛 · 0.5pt 发丝线',
    summary: '适合文化出版、文旅景区、非遗传承、教育教学、公益与人物故事。强调非对称留白与东方杂志呼吸感。',
    industries: ['文化', '文旅', '教育', '讲课', '艺术', '公益'],
    tones: ['雅致', '东方', '文艺', '温暖', '人文'],
    tags: ['国风', '新中式', '宣纸', '杂志', '衬线', '水墨', '朱砂'],
    palette: ['#F7F4EE', '#26231F', '#A93226', '#7A6A53'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'layout_blocks.py'),
    previewImages: [],
    recommendedStyleId: 'editorial_xuan',
    recommendedFontRecipeId: 'oriental_editorial',
    recommendedAestheticPackId: 'pack_oriental',
  },
  {
    id: 'style:swiss_precision',
    name: '瑞士国际主义精密网格（Swiss Precision）',
    category: 'style_preset',
    categoryLabel: '8 大原创高定皮肤',
    subtitle: '纯白画布 · 极细点阵 · 国际克莱因蓝 · 巨型数字排版',
    summary: '适合 AI 产品发布、技术架构、研发复盘、软件工程与数据洞察。极致克制，信息层级一眼可读。',
    industries: ['AI', '科技', '软件', 'SaaS', '研发', '数据'],
    tones: ['理性', '现代', '极简', '专业', '精密'],
    tags: ['瑞士风', '网格', '点阵', '蓝白', '科技', '技术分享', '白底'],
    palette: ['#FAFBFD', '#0F172A', '#1450A3', '#00A3C4'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'layout_blocks.py'),
    previewImages: [],
    recommendedStyleId: 'swiss_precision',
    recommendedFontRecipeId: 'hardtech_industrial',
    recommendedAestheticPackId: 'pack_swiss',
  },
  {
    id: 'style:obsidian_gold',
    name: '黑曜鎏金高端提案（Obsidian Gold）',
    category: 'style_preset',
    categoryLabel: '8 大原创高定皮肤',
    subtitle: '深曜石炭黑 · 哑光香槟金 · 强明暗聚光对比',
    summary: '适合商业合作提案、融资路演 BP、年度战略发布会、私董会与高端品牌联名方案。',
    industries: ['融资', 'BP', '商业合作', '品牌', '金融', '战略'],
    tones: ['高端', '沉稳', '大气', '暗黑', '奢华'],
    tags: ['黑金', '暗黑', '深色', '路演', '商业提案', '发布会'],
    palette: ['#0B0F19', '#F5F3EE', '#D4AF37', '#1E293B'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'layout_blocks.py'),
    previewImages: [],
    recommendedStyleId: 'obsidian_gold',
    recommendedFontRecipeId: 'trend_launch',
    recommendedAestheticPackId: 'pack_editorial',
  },
  {
    id: 'style:gov_red_gold',
    name: '政务庄重红金（Civic Red & Gold）',
    category: 'style_preset',
    categoryLabel: '8 大原创高定皮肤',
    subtitle: '暖白正纸 · 沉稳中国红 · 典雅暖金分割线',
    summary: '适合政务汇报、国企年度总结、党建活动、乡村振兴、城市规划与公益项目评审。',
    industries: ['政务', '党建', '国企', '公共管理', '乡村振兴'],
    tones: ['庄重', '权威', '正式', '大气'],
    tags: ['红金', '政务', '党建', '汇报', '总结', '政府'],
    palette: ['#FDFBF7', '#231F20', '#B71C1C', '#C59B42'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'layout_blocks.py'),
    previewImages: [],
    recommendedStyleId: 'gov_red_gold',
    recommendedFontRecipeId: 'gov_dignified',
    recommendedAestheticPackId: 'pack_gov',
  },
  {
    id: 'style:academic_navy',
    name: '高校学术深蓝（Academic Navy）',
    category: 'style_preset',
    categoryLabel: '8 大原创高定皮肤',
    subtitle: '象牙白底 · 学院藏青 · 严谨学术引用体系',
    summary: '适合高校答辩、科研开题、课题结题、公开课与学术峰会演讲。',
    industries: ['高校', '学术', '科研', '答辩', '论文', '教育'],
    tones: ['严谨', '学院', '清晰', '理性'],
    tags: ['高校', '学术', '论文', '答辩', '藏青', '科研'],
    palette: ['#F9FAFC', '#1B2A4A', '#1E40AF', '#64748B'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'layout_blocks.py'),
    previewImages: [],
    recommendedStyleId: 'academic_navy',
    recommendedFontRecipeId: 'academic_serif',
    recommendedAestheticPackId: 'pack_editorial',
  },
  {
    id: 'style:consumer_warm',
    name: '新消费暖杏生活（Consumer Warm）',
    category: 'style_preset',
    categoryLabel: '8 大原创高定皮肤',
    subtitle: '奶油暖杏 · 焦糖棕字 · 活力珊瑚橘强调色',
    summary: '适合零售快消、餐饮美食、生活方式品牌、电商运营复盘与营销活动策划。',
    industries: ['消费', '零售', '电商', '餐饮', '营销', '快消'],
    tones: ['温暖', '活泼', '亲和', '年轻'],
    tags: ['新消费', '暖色', '营销', '品牌策划', '电商'],
    palette: ['#FFF9F2', '#3B2820', '#E0643A', '#D9A773'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'layout_blocks.py'),
    previewImages: [],
    recommendedStyleId: 'consumer_warm',
    recommendedFontRecipeId: 'trend_launch',
    recommendedAestheticPackId: 'pack_editorial',
  },
  {
    id: 'style:medical_clean',
    name: '医疗生命清透绿蓝（Medical Clean）',
    category: 'style_preset',
    categoryLabel: '8 大原创高定皮肤',
    subtitle: '极净冰白 · 深海青灰 · 生命翡翠绿高亮',
    summary: '适合生物医药、医院管理、大健康产业、临床研究与医疗器械产品介绍。',
    industries: ['医疗', '医药', '大健康', '生物', '医院'],
    tones: ['洁净', '可信', '专业', '科技'],
    tags: ['医疗', '健康', '生物', '青绿', '临床'],
    palette: ['#F5FAFA', '#0F2E36', '#0D9488', '#0284C7'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'layout_blocks.py'),
    previewImages: [],
    recommendedStyleId: 'medical_clean',
    recommendedFontRecipeId: 'hardtech_industrial',
    recommendedAestheticPackId: 'pack_swiss',
  },
  {
    id: 'style:consulting_mck',
    name: '顶奢咨询战略蓝（Consulting Executive）',
    category: 'style_preset',
    categoryLabel: '8 大原创高定皮肤',
    subtitle: '纯白报告底 · 经典海军蓝 · 结论先行高密度图表页',
    summary: '适合管理咨询、区域增长计划、季度经营复盘、董事会汇报与企业转型路线图。',
    industries: ['管理咨询', '企业汇报', '经营复盘', '区域增长', '销售', 'B2B'],
    tones: ['干练', '结论先行', '商业', '权威'],
    tags: ['咨询', '麦肯锡', '经营分析', '区域汇报', '蓝灰', '商业'],
    palette: ['#FFFFFF', '#111827', '#003A70', '#0072CE'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'layout_blocks.py'),
    previewImages: [],
    recommendedStyleId: 'consulting_mck',
    recommendedFontRecipeId: 'consulting_clean',
    recommendedAestheticPackId: 'pack_swiss',
  },
];

const BUILTIN_COMPONENT_KITS: TemplateCatalogItem[] = [
  {
    id: 'kit:pack_oriental',
    name: '东方书画意境套件（朱白闲章 · 折角框 · 竖排金句）',
    category: 'component_kit',
    categoryLabel: '原创美学组件库',
    subtitle: '100% Python 原生绘制 · 零版权风险',
    summary: '内置朱文/白文闲章、新中式角线框、宣纸微噪肌理、水墨融边与海棠/拱窗破框蒙版。',
    industries: ['文化', '文旅', '教育', '国风'],
    tones: ['东方', '雅致'],
    tags: ['闲章', '印章', '拱窗', '宣纸', '竖排', '新中式'],
    palette: ['#F7F4EE', '#A93226', '#26231F'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'aesthetic_kit.py'),
    previewImages: [],
  },
  {
    id: 'kit:pack_swiss',
    name: '瑞士精密与工程蓝图套件（点阵 · 准星 · 参数铭牌）',
    category: 'component_kit',
    categoryLabel: '原创美学组件库',
    subtitle: '发丝线网格 · 坐标刻度 · 工业仪表铭牌',
    summary: '适合科技发布、数据指标页、系统架构图与硬件规格说明，自带精准标尺与低噪几何层次。',
    industries: ['科技', 'AI', '制造', '数据', '研发'],
    tones: ['精密', '现代', '极简'],
    tags: ['瑞士点阵', '蓝图', '准星', '铭牌', '细线网格'],
    palette: ['#FAFBFD', '#1450A3', '#0F172A'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'aesthetic_kit.py'),
    previewImages: [],
  },
  {
    id: 'kit:pack_editorial',
    name: '电子杂志与巨型引号套件（大字报 · 留白分割 · 异形蒙版）',
    category: 'component_kit',
    categoryLabel: '原创美学组件库',
    subtitle: '0.618 黄金分割构图 · 巨型编号 · 高对比聚光',
    summary: '专为高管演讲、品牌发布会与年度复盘打造的杂志式版面构件，彻底告别 AI 圆角卡片墙。',
    industries: ['品牌', '商业', '发布会', '咨询', '通用'],
    tones: ['杂志感', '大气', '高端'],
    tags: ['杂志', '引号', '黄金分割', '大字报', '去AI味'],
    palette: ['#0B0F19', '#D4AF37', '#F5F3EE'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'aesthetic_kit.py'),
    previewImages: [],
  },
];

const BUILTIN_FONT_RECIPES: TemplateCatalogItem[] = [
  {
    id: 'font:oriental_editorial',
    name: '东方书卷体配方（思源宋体 + 霞鹜文楷）',
    category: 'font_recipe',
    categoryLabel: 'SIL OFL 开源字体配方',
    subtitle: '免费可商用 · 文化/教育/文旅首选',
    summary: '标题用思源宋体定骨，正文用霞鹜文楷/思源黑体保障屏幕阅读清晰度，数字用等宽无衬线。',
    industries: ['文化', '文旅', '教育', '国风'],
    tones: ['书卷气', '东方', '优雅'],
    tags: ['思源宋体', '霞鹜文楷', '开源字体', '衬线'],
    palette: ['#26231F', '#A93226', '#F7F4EE'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'font_kit.py'),
    previewImages: [],
    fontDetails: {
      heading: 'Source Han Serif SC',
      subhead: 'LXGW WenKai',
      body: 'Source Han Sans SC',
      num: 'DIN Condensed / Bahnschrift',
      mono: 'JetBrains Mono',
    },
  },
  {
    id: 'font:hardtech_industrial',
    name: '硬核科技工程配方（霞鹜新晰黑 + JetBrains Mono）',
    category: 'font_recipe',
    categoryLabel: 'SIL OFL 开源字体配方',
    subtitle: '免费可商用 · AI/软件/工程/数据首选',
    summary: '干净利落的几何无衬线中文搭配等宽代码与数字字体，确保数据图表与参数表极高可读性。',
    industries: ['AI', '科技', '软件', '数据', '医疗'],
    tones: ['理性', '精密', '现代'],
    tags: ['霞鹜新晰黑', 'JetBrains Mono', '科技字体', '无衬线'],
    palette: ['#0F172A', '#1450A3', '#FAFBFD'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'font_kit.py'),
    previewImages: [],
    fontDetails: {
      heading: 'LXGW Neo XiHei',
      subhead: 'Source Han Sans SC',
      body: 'Source Han Sans SC',
      num: 'JetBrains Mono',
      mono: 'JetBrains Mono',
    },
  },
  {
    id: 'font:trend_launch',
    name: '发布会张力潮流配方（得意黑 + 思源黑体）',
    category: 'font_recipe',
    categoryLabel: 'SIL OFL 开源字体配方',
    subtitle: '免费可商用 · 发布会/新消费/融资路演首选',
    summary: '封面与章节大标题采用窄高微斜的得意黑制造视觉冲击，内页正文回归思源黑体稳重易读。',
    industries: ['发布会', '新消费', '品牌', 'BP', '路演'],
    tones: ['年轻', '张力', '潮流', '醒目'],
    tags: ['得意黑', 'Smiley Sans', '发布会', '标题字体'],
    palette: ['#0B0F19', '#D4AF37', '#F5F3EE'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'font_kit.py'),
    previewImages: [],
    fontDetails: {
      heading: 'Smiley Sans',
      subhead: 'Source Han Sans SC',
      body: 'Source Han Sans SC',
      num: 'Bebas Neue / Bahnschrift',
      mono: 'JetBrains Mono',
    },
  },
  {
    id: 'font:gov_dignified',
    name: '政务学术端庄配方（思源宋体 Bold + 思源黑体）',
    category: 'font_recipe',
    categoryLabel: 'SIL OFL 开源字体配方',
    subtitle: '免费可商用 · 政务/国企/咨询/答辩首选',
    summary: '稳重大气的宋体大标题配合清晰黑体正文，兼顾大屏远距识别与纸质打印阅读体验。',
    industries: ['政务', '党建', '国企', '咨询', '高校'],
    tones: ['端庄', '正式', '稳重'],
    tags: ['思源宋体', '思源黑体', '政务', '汇报'],
    palette: ['#231F20', '#B71C1C', '#FDFBF7'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'font_kit.py'),
    previewImages: [],
    fontDetails: {
      heading: 'Source Han Serif SC',
      subhead: 'Source Han Sans SC',
      body: 'Source Han Sans SC',
      num: 'Bahnschrift',
      mono: 'Consolas',
    },
  },
];

export function buildTemplateCatalog(): TemplateCatalogItem[] {
  return [
    ...scanUserDropInTemplates(),
    ...BUILTIN_STYLE_PRESETS,
    ...BUILTIN_COMPONENT_KITS,
    ...BUILTIN_FONT_RECIPES,
  ];
}

const SYNONYM_MAP: Record<string, string[]> = {
  ai: ['科技', '软件', '数据', '瑞士', '蓝白', '极简'],
  科技: ['ai', '软件', '数据', '蓝白', '精密', '瑞士'],
  国风: ['东方', '宣纸', '文化', '水墨', '新中式', '闲章'],
  文化: ['国风', '东方', '文旅', '教育', '杂志'],
  政务: ['党建', '红金', '国企', '庄重', '汇报'],
  融资: ['bp', '路演', '黑金', '商业', '高端'],
  商业: ['咨询', '汇报', '增长', '战略', 'b2b'],
  医疗: ['医药', '健康', '医院', '生物'],
  消费: ['零售', '品牌', '营销', '暖色', '年轻'],
  高校: ['学术', '科研', '答辩', '论文', '教育'],
};

export function matchTemplatesByNL(query: string): TemplateMatchResult {
  const catalog = buildTemplateCatalog();
  const cleanQuery = (query || '').trim();
  const rawTokens = cleanQuery
    .toLowerCase()
    .split(/[\s,，。、;；/|]+/)
    .filter((t) => t.length >= 1);

  const expanded = new Set<string>(rawTokens);
  for (const tok of rawTokens) {
    for (const [key, syns] of Object.entries(SYNONYM_MAP)) {
      if (tok.includes(key) || key.includes(tok)) {
        expanded.add(key);
        for (const s of syns) expanded.add(s);
      }
    }
  }
  const expandedKeywords = Array.from(expanded);

  const matches: TemplateMatchItem[] = catalog
    .map((item) => {
      const hay = [
        item.name,
        item.subtitle,
        item.summary,
        ...item.industries,
        ...item.tones,
        ...item.tags,
      ]
        .join(' ')
        .toLowerCase();

      let score = 0;
      const reasons: string[] = [];
      for (const kw of expandedKeywords) {
        if (!kw) continue;
        if (item.name.toLowerCase().includes(kw)) {
          score += 5;
          reasons.push(`名称命中「${kw}」`);
        } else if (item.industries.some((i) => i.toLowerCase().includes(kw))) {
          score += 4;
          reasons.push(`行业匹配「${kw}」`);
        } else if (item.tags.some((t) => t.toLowerCase().includes(kw))) {
          score += 3;
          reasons.push(`风格标签「${kw}」`);
        } else if (hay.includes(kw)) {
          score += 1.5;
        }
      }
      if (!cleanQuery) {
        score = item.category === 'style_preset' ? 5 : 2;
      }
      const matchPercent = Math.min(99, Math.max(15, Math.round(score * 8)));
      return {
        item,
        score,
        matchPercent,
        reasons: Array.from(new Set(reasons)).slice(0, 3),
      };
    })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score);

  const stylePreset =
    matches.find((m) => m.item.category === 'style_preset')?.item || BUILTIN_STYLE_PRESETS[0];
  const primaryTemplate =
    matches.find((m) => m.item.category === 'custom_template')?.item || stylePreset;
  const fontRecipe =
    matches.find((m) => m.item.category === 'font_recipe')?.item || BUILTIN_FONT_RECIPES[0];
  const aestheticPack =
    matches.find((m) => m.item.category === 'component_kit')?.item || BUILTIN_COMPONENT_KITS[0];

  const selection: TemplateSelection | null = primaryTemplate
    ? {
        id: primaryTemplate.id,
        name: primaryTemplate.name,
        category: primaryTemplate.category,
        sourcePath: primaryTemplate.sourcePath,
        pptxPath: primaryTemplate.pptxPath,
        previewPath: primaryTemplate.previewImages[0],
        stylePresetId: stylePreset?.recommendedStyleId || stylePreset?.id.replace(/^style:/, ''),
        fontRecipeId: fontRecipe?.id.replace(/^font:/, ''),
        aestheticPackId: aestheticPack?.id.replace(/^kit:/, ''),
        nlQuery: cleanQuery,
        summary: `${primaryTemplate.name} + ${fontRecipe.name} + ${aestheticPack.name}`,
        palette: primaryTemplate.palette,
      }
    : null;

  return {
    query: cleanQuery,
    expandedKeywords,
    matches: matches.slice(0, 12),
    recommendedCombo: {
      primaryTemplate,
      stylePreset,
      fontRecipe,
      aestheticPack,
      summaryText: selection?.summary || '默认瑞士网格商业规范',
      selection,
    },
  };
}
