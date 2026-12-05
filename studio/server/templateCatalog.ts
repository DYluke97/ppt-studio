import fs from 'fs';
import path from 'path';
import type {
  TemplateCatalogItem,
  TemplateMatchItem,
  TemplateMatchResult,
  TemplateSelection,
} from '@shared/types';
import { REPO_ROOT, TEMPLATES_ROOT } from './config';

interface CuratedTemplateSpec {
  filePrefix: string;
  name: string;
  subtitle: string;
  summary: string;
  industries: string[];
  tones: string[];
  tags: string[];
  palette: string[];
  slideCount: number;
  morphCount?: number;
  animCount?: number;
  stylePresetId: string;
  fontRecipeId: string;
  aestheticPackId: string;
}

const CURATED_LUXURY_SPECS: CuratedTemplateSpec[] = [
  {
    filePrefix: '01_暗黑波纹_3D浮雕肌理极简黑白商业汇报',
    name: '高定暗黑波纹 · 3D 浮雕肌理商业汇报',
    subtitle: '3D 暗黑浮雕波纹 × 极简白几何叠压（26 页）',
    summary: '高反差暗黑立体波纹封面搭配极简几何留白内页，适合集团复盘、战略汇报与建筑地产提案。',
    industries: ['高管汇报', '企业年终', '战略复盘', '建筑地产'],
    tones: ['暗黑浮雕', '极简黑白', '质感纹理'],
    tags: ['暗黑', '波纹', '浮雕', '黑白', '质感', '极简', '高端', '商业汇报', '3D'],
    palette: ['17191F', 'F6F7F9', '3A404D', 'B8BCC8'],
    slideCount: 26,
    animCount: 1255,
    stylePresetId: 'obsidian_gold',
    fontRecipeId: 'gov_dignified',
    aestheticPackId: 'pack_swiss',
  },
  {
    filePrefix: '02_孔雀鎏金_流体大理石纹理高定艺术提案',
    name: '高定孔雀鎏金 · 流体大理石艺术提案',
    subtitle: '孔雀青流体金脉石纹 × 精细双金框 × 竖排雅集（26 页）',
    summary: '孔雀石青底纹与流金细线边框形成高定画册气质，适合奢品品牌、艺术展陈与文旅提案。',
    industries: ['奢品品牌', '高端文化', '艺术展陈', '文旅地产'],
    tones: ['孔雀青蓝', '流体鎏金', '典雅奢华'],
    tags: ['鎏金', '大理石', '孔雀蓝', '流体', '轻奢', '艺术', '高端', '提案', '竖排'],
    palette: ['1C4150', 'D9B166', '385D6E', 'F2E5C6'],
    slideCount: 26,
    animCount: 551,
    stylePresetId: 'obsidian_gold',
    fontRecipeId: 'oriental_editorial',
    aestheticPackId: 'pack_editorial',
  },
  {
    filePrefix: '03_暗夜黑金_六边形破框与中国地图商业计划书',
    name: '高定暗夜黑金 · 六边形破框与中国地图 BP',
    subtitle: '曜石黑金 × 六边形摄影破框 × 可编辑中国地图 + 4 原生图表（32 页）',
    summary: '专为融资路演 BP 与区域招商打造，内置可编辑中国地图及 4 组原生 Excel 图表。',
    industries: ['融资BP', '商业计划书', '招商合作', '区域市场', '金融投资'],
    tones: ['曜石黑金', '香槟金', '沉稳权威'],
    tags: ['黑金', '商业计划书', 'BP', '中国地图', '六边形', '破框', '招商', '原生图表'],
    palette: ['141724', 'D9AE6D', '23283B', 'F4E7CE'],
    slideCount: 32,
    animCount: 945,
    stylePresetId: 'obsidian_gold',
    fontRecipeId: 'trend_launch',
    aestheticPackId: 'pack_editorial',
  },
  {
    filePrefix: '07_全息六边_微软级暗黑蓝紫元宇宙深度报告',
    name: '高定全息六边 · 暗黑元宇宙行业研报',
    subtitle: '六边形精密网格 × 6 组原生图表 × 巨型线框数字幕（35 页）',
    summary: '35 页完整深度研报框架，内置 6 组原生可编辑数据图表，适合行业白皮书与科技峰会。',
    industries: ['行业白皮书', '科技峰会', '深度研报', 'AI产业分析'],
    tones: ['暗黑蓝紫', '六边形网格', '硬核研报'],
    tags: ['元宇宙', '白皮书', '深度报告', '全息', '六边形', '暗黑科技', '原生图表'],
    palette: ['0B0D1E', '7B3FE4', '2E8BFF', 'E2E8F0'],
    slideCount: 35,
    stylePresetId: 'consulting_mck',
    fontRecipeId: 'hardtech_industrial',
    aestheticPackId: 'pack_swiss',
  },
  {
    filePrefix: '08_3D立方体_红橙等轴测空间科技架构汇报',
    name: '高定 3D 立方体 · 等轴测空间科技架构',
    subtitle: '悬浮 3D 等轴测红橙立方体 × 精密空间矢量架构（31 页）',
    summary: '纯白画布配悬浮红橙等轴测几何空间，适合互联网产品架构、技术专项汇报与 SaaS 方案。',
    industries: ['互联网产品', '技术架构', 'SaaS平台', '工业科技'],
    tones: ['纯白空间', '红橙3D立方体', '等轴测透视'],
    tags: ['3D', '立方体', '等轴测', '空间感', '科技', '白底', '互联网', '产品汇报'],
    palette: ['FFFFFF', 'D94E28', 'F28A63', '26282E'],
    slideCount: 31,
    stylePresetId: 'consumer_warm',
    fontRecipeId: 'hardtech_industrial',
    aestheticPackId: 'pack_swiss',
  },
  {
    filePrefix: '09_粒子流体_白底仿生机械AI人工智能方案',
    name: '高定粒子流体 · 白底仿生 AI 人工智能',
    subtitle: '亮白科技底 × 仿生机械破框 × 6 组原生图表（26 页）',
    summary: '干净通透的亮白 AI 方案模板，兼顾仿生科技主视觉与 6 组原生可编辑图表页。',
    industries: ['人工智能', '智能制造', '机器人', '科技方案', '高校科普'],
    tones: ['纯白通透', '浅蓝科技', '仿生精密'],
    tags: ['AI', '人工智能', '机器人', '白底', '点线粒子', '原生图表', '科技方案'],
    palette: ['F7FAFC', '1E88E5', '38BDF8', '1E293B'],
    slideCount: 26,
    animCount: 1034,
    stylePresetId: 'medical_clean',
    fontRecipeId: 'hardtech_industrial',
    aestheticPackId: 'pack_swiss',
  },
  {
    filePrefix: '11_蓝黑斜切_欧美现代建筑杂志风商务汇报',
    name: '高定蓝黑斜切 · 欧美现代杂志商务汇报',
    subtitle: '钴蓝曜石黑斜切分割 × 全出血建筑摄影 × 5 原生图表（21 页）',
    summary: '鲜明斜切构图配合全出血城市建筑摄影与 5 组原生数据图表，适合跨国商务与咨询简报。',
    industries: ['跨国商务', '战略汇报', '城市规划', '咨询报告'],
    tones: ['曜石黑', '现代钴蓝', '杂志斜切'],
    tags: ['杂志风', '欧美', '斜切', '蓝黑', '城市建筑', '商务汇报', '原生图表'],
    palette: ['0F141A', '1677FF', 'F7F8FA', '3B4452'],
    slideCount: 21,
    animCount: 357,
    stylePresetId: 'consulting_mck',
    fontRecipeId: 'gov_dignified',
    aestheticPackId: 'pack_editorial',
  },
  {
    filePrefix: '13_国潮山海_2026青绿仙鹤金框美学画卷',
    name: '高定国潮山海 · 2026 青绿仙鹤金框画卷',
    subtitle: '千里江山青绿国潮 × 双金拱框 × 手绘青松仙鹤（25 页）',
    summary: '青绿山水色调融合双金拱窗构图，适合文旅宣传、国潮品牌与非遗文化汇报。',
    industries: ['文旅宣传', '国潮品牌', '非遗文化', '茶饮文创'],
    tones: ['千里江山青绿', '古铜金框', '工笔国潮'],
    tags: ['国潮', '中国风', '千里江山', '青绿', '仙鹤', '金框', '文旅', '美学'],
    palette: ['2D7A78', 'C89A4B', 'F4F0E4', '1D3A39'],
    slideCount: 25,
    animCount: 557,
    stylePresetId: 'editorial_xuan',
    fontRecipeId: 'oriental_editorial',
    aestheticPackId: 'pack_oriental',
  },
  {
    filePrefix: '15_墨染新中式_留白宣纸飞鸟金框雅集汇报',
    name: '高定墨染新中式 · 宣纸流金雅集汇报',
    subtitle: '流金水墨晕染 × 宣纸极简留白 × 竖排细线网格（21 页）',
    summary: '极高留白的新中式宣纸水墨美学，兼顾东方意境与现代商业信息层级。',
    industries: ['人文教育', '茶空间美学', '传统文化', '高端地产'],
    tones: ['宣纸暖白', '流金水墨', '禅意留白'],
    tags: ['新中式', '古风', '水墨', '宣纸', '流金', '留白', '国风', '雅集', '竖排'],
    palette: ['F8F5EE', 'B5945B', '3E3A35', '9E332B'],
    slideCount: 21,
    stylePresetId: 'editorial_xuan',
    fontRecipeId: 'oriental_editorial',
    aestheticPackId: 'pack_oriental',
  },
];

const CURATED_MOTION_SPECS: CuratedTemplateSpec[] = [
  {
    filePrefix: '03_Morph侧栏导航_五色动态标签切换提案',
    name: 'Morph 侧栏导航 · 五色动态标签切换',
    subtitle: '商业模式 / 多章节互动路演（10 处原生 Morph）',
    summary: '利用原生 PowerPoint 平滑切换实现侧边五色标签章节动态跳转，零宏安全兼容。',
    industries: ['商业路演', '互联网产品', '业务梳理', '部门汇报'],
    tones: ['清晰浅底', '五色导航标签', '章节联动'],
    tags: ['Morph', '侧栏导航', '标签切换', '多章节', '路演', '交互', '动效'],
    palette: ['F6F6F4', '12161E', '0038A8', 'CC4B19'],
    slideCount: 10,
    morphCount: 10,
    animCount: 0,
    stylePresetId: 'swiss_precision',
    fontRecipeId: 'gov_dignified',
    aestheticPackId: 'pack_swiss',
  },
  {
    filePrefix: '04_商务动效_大理石轻奢金极简汇报',
    name: '商务动效 · 大理石轻奢金极简汇报',
    subtitle: '高端商务 / 品牌汇报 / 386 项原生入场动效（26 页）',
    summary: '浅暖白大理石纹理配合克制轻奢金与 386 项流畅入场动画，适合品牌提案与高端商务汇报。',
    industries: ['高端商务', '地产文旅', '品牌提案', '奢品服务'],
    tones: ['浅暖白石纹', '轻奢金', '克制商务'],
    tags: ['轻奢金', '大理石', '商务汇报', '极简', '品牌提案', '动效'],
    palette: ['F6F3EC', '1B1814', '9E721D', 'E4BC6E'],
    slideCount: 26,
    morphCount: 0,
    animCount: 386,
    stylePresetId: 'obsidian_gold',
    fontRecipeId: 'oriental_editorial',
    aestheticPackId: 'pack_editorial',
  },
  {
    filePrefix: '06_商务动效_深炭灰活力橙融资商业计划书',
    name: '商务动效 · 深炭灰活力橙融资 BP',
    subtitle: '融资 BP / 商业计划 / 307 项原生动效（26 页）',
    summary: '深炭灰与活力橙撞色结构，自带 307 项原生入场节奏，适合创业融资路演与新消费发布。',
    industries: ['融资路演', '创业BP', '新消费', '高管汇报'],
    tones: ['深炭灰', '活力橙', '创业动感'],
    tags: ['融资', 'BP', '商业计划书', '创业', '活力橙', '路演', '动效'],
    palette: ['211814', 'FBF7F1', 'CC4B19', 'F59262'],
    slideCount: 26,
    morphCount: 0,
    animCount: 307,
    stylePresetId: 'consumer_warm',
    fontRecipeId: 'trend_launch',
    aestheticPackId: 'pack_editorial',
  },
  {
    filePrefix: '09_科技动效_2.5D等轴测微立体AI人工智能',
    name: '科技动效 · 2.5D 等轴测微立体 AI',
    subtitle: '互联网 SaaS / AI 解决方案 / 837 项高频动效（26 页）',
    summary: '明亮清爽的 2.5D 微立体等轴测科技插画体系，附 837 项精细拆解动画，适合 AI 产品讲演。',
    industries: ['人工智能', '互联网产品', 'SaaS平台', '技术架构'],
    tones: ['明亮清爽', '2.5D微立体', '等轴测插画'],
    tags: ['2.5D', '等轴测', 'AI', '人工智能', 'SaaS', '产品方案', '动效'],
    palette: ['F4F8F9', '0C2B33', '1450A3', '4FD1C5'],
    slideCount: 26,
    morphCount: 0,
    animCount: 837,
    stylePresetId: 'medical_clean',
    fontRecipeId: 'hardtech_industrial',
    aestheticPackId: 'pack_swiss',
  },
  {
    filePrefix: '11_国风动效_宣纸宋韵飞燕花枝诗意留白',
    name: '国风动效 · 宣纸宋韵诗意留白',
    subtitle: '传统文化 / 高校人文 / 256 项意境动效（20 页）',
    summary: '温润宣纸底搭配宋韵花枝与克制飞燕动效，适合文化宣讲、教育课件与文创汇报。',
    industries: ['传统文化', '人文教育', '美学宣讲', '茶饮文创'],
    tones: ['宣纸暖白', '宋韵墨绿', '诗意留白'],
    tags: ['国风', '宋韵', '宣纸', '诗意', '留白', '花枝', '人文', '动效'],
    palette: ['F5F1E8', '162620', 'A83B2B', '6D9C7E'],
    slideCount: 20,
    morphCount: 0,
    animCount: 256,
    stylePresetId: 'editorial_xuan',
    fontRecipeId: 'oriental_editorial',
    aestheticPackId: 'pack_oriental',
  },
  {
    filePrefix: '14_创意动效_立体剪纸夜海灯塔光束故事模板',
    name: '创意动效 · 立体剪纸夜海灯塔故事',
    subtitle: '品牌故事 / 公益宣讲 / 纸艺层次与光束讲述（26 页）',
    summary: '夜海深蓝纸艺剪纸景深搭配暖黄灯塔光束，适合品牌故事、公益项目与主题演讲。',
    industries: ['品牌故事', '公益教育', '社区传播', '演讲分享'],
    tones: ['夜海深蓝', '暖黄光束', '叙事温暖'],
    tags: ['灯塔', '夜海', '立体剪纸', '品牌故事', '公益', '教育', '动效'],
    palette: ['13243C', 'F8F7F4', 'E4BC6E', '1E4D8C'],
    slideCount: 26,
    morphCount: 0,
    animCount: 7,
    stylePresetId: 'academic_navy',
    fontRecipeId: 'oriental_editorial',
    aestheticPackId: 'pack_oriental',
  },
];

function loadCuratedPack(
  subdir: string,
  specs: CuratedTemplateSpec[],
  category: 'curated_luxury' | 'curated_motion',
  categoryLabel: string,
): TemplateCatalogItem[] {
  const dir = path.join(TEMPLATES_ROOT, subdir);
  if (!fs.existsSync(dir)) return [];
  const items: TemplateCatalogItem[] = [];

  for (const spec of specs) {
    const pptxPath = path.join(dir, `${spec.filePrefix}.pptx`);
    if (!fs.existsSync(pptxPath)) continue;
    const previewPath = path.join(dir, 'previews', `${spec.filePrefix}_预览.jpg`);
    const previewImages = fs.existsSync(previewPath) ? [previewPath] : [];
    const hasMotion = category === 'curated_motion' || Boolean((spec.morphCount || 0) > 0 || (spec.animCount || 0) > 0);

    items.push({
      id: `${category}:${spec.filePrefix}`,
      name: spec.name,
      category,
      categoryLabel,
      subtitle: spec.subtitle,
      summary: spec.summary,
      industries: spec.industries,
      tones: spec.tones,
      tags: spec.tags,
      palette: spec.palette,
      hasMotion,
      morphCount: spec.morphCount,
      animCount: spec.animCount,
      slideCount: spec.slideCount,
      sourcePath: dir,
      pptxPath,
      previewImages,
      recommendedStyleId: spec.stylePresetId,
      recommendedFontRecipeId: spec.fontRecipeId,
      recommendedAestheticPackId: spec.aestheticPackId,
    });
  }
  return items;
}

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
  const reservedDirs = new Set(['curated_luxury', 'curated_motion']);

  const walk = (dir: string, depth: number) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name.startsWith('~$')) continue;
      if (depth === 0 && entry.isDirectory() && reservedDirs.has(entry.name)) continue;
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
    recommendedFontRecipeId: 'gov_dignified',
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
    tags: ['咨询', '经营分析', '区域汇报', '蓝灰', '商业'],
    palette: ['#FFFFFF', '#111827', '#003A70', '#0072CE'],
    hasMotion: false,
    sourcePath: path.join(REPO_ROOT, 'engine', 'layout_blocks.py'),
    previewImages: [],
    recommendedStyleId: 'consulting_mck',
    recommendedFontRecipeId: 'gov_dignified',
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
    ...loadCuratedPack('curated_luxury', CURATED_LUXURY_SPECS, 'curated_luxury', '高定设计精选'),
    ...loadCuratedPack('curated_motion', CURATED_MOTION_SPECS, 'curated_motion', '动效精品精选'),
    ...scanUserDropInTemplates(),
    ...BUILTIN_STYLE_PRESETS,
    ...BUILTIN_COMPONENT_KITS,
    ...BUILTIN_FONT_RECIPES,
  ];
}

const SYNONYM_MAP: Record<string, string[]> = {
  ai: ['科技', '软件', '数据', '瑞士', '蓝白', '极简', '人工智能'],
  科技: ['ai', '软件', '数据', '蓝白', '精密', '瑞士', '3d', '全息'],
  国风: ['东方', '宣纸', '文化', '水墨', '新中式', '闲章', '宋韵', '国潮'],
  文化: ['国风', '东方', '文旅', '教育', '杂志'],
  政务: ['党建', '红金', '国企', '庄重', '汇报'],
  融资: ['bp', '路演', '黑金', '商业', '高端', '商业计划书'],
  商业: ['咨询', '汇报', '增长', '战略', 'b2b'],
  医疗: ['医药', '健康', '医院', '生物'],
  消费: ['零售', '品牌', '营销', '暖色', '年轻'],
  高校: ['学术', '科研', '答辩', '论文', '教育'],
  动效: ['morph', '平滑切换', '动画', '交互'],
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
        score = item.category === 'curated_luxury' ? 6 : item.category === 'curated_motion' ? 5 : 3;
      }
      const matchPercent = Math.min(99, Math.max(15, Math.round(score * 7)));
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
    matches.find(
      (m) =>
        m.item.category === 'curated_luxury' ||
        m.item.category === 'curated_motion' ||
        m.item.category === 'custom_template',
    )?.item || stylePreset;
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
    matches: matches.slice(0, 18),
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
