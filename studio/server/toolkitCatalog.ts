import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type {
  ToolkitItem,
  ToolkitRouteHit,
  ToolkitRouteResponse,
} from '@shared/types';
import {
  buildChildEnv,
  ENGINE_ROOT,
  REPO_ROOT,
  resolvePython,
  STOCK_ASSETS_ROOT,
  TOOLKITS_ASSETS_ROOT,
} from './config';

const execFileAsync = promisify(execFile);

function existingFiles(candidates: string[]): string[] {
  return candidates.filter((p) => p && fs.existsSync(p));
}

interface CatalogRawRow {
  namespace?: string;
  site?: string;
  name?: string;
  title?: string;
  description?: string;
}

function readUiCatalogStats(): Record<string, { count: number; samples: string[] }> {
  const p = path.join(TOOLKITS_ASSETS_ROOT, 'catalog.json');
  const out: Record<string, { count: number; samples: string[] }> = {};
  if (!fs.existsSync(p)) return out;
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf-8')) as unknown;
    const rows: CatalogRawRow[] = Array.isArray(raw)
      ? raw
      : raw && typeof raw === 'object' && Array.isArray((raw as { items?: CatalogRawRow[] }).items)
        ? (raw as { items: CatalogRawRow[] }).items
        : [];
    for (const r of rows) {
      const ns = String(r.namespace || r.site || '').trim();
      if (!ns) continue;
      if (!out[ns]) out[ns] = { count: 0, samples: [] };
      out[ns].count += 1;
      const label = String(r.title || r.name || '').trim();
      if (label && out[ns].samples.length < 6 && !out[ns].samples.includes(label)) {
        out[ns].samples.push(label);
      }
    }
  } catch {
    // ignore malformed catalog cache
  }
  return out;
}

export function buildToolkitCatalog(): ToolkitItem[] {
  const stats = readUiCatalogStats();
  const catalogReady = fs.existsSync(path.join(TOOLKITS_ASSETS_ROOT, 'catalog.json'));
  const sitePreviewDir = path.join(TOOLKITS_ASSETS_ROOT, 'site_previews');
  const demoMetalImg = path.join(TOOLKITS_ASSETS_ROOT, 'demo_metal_stage_2x.png');
  const stockMounted = Boolean(STOCK_ASSETS_ROOT && fs.existsSync(STOCK_ASSETS_ROOT));
  const captureReady = fs.existsSync(path.join(ENGINE_ROOT, 'capture_web_style.mjs'));
  const fontKitReady = fs.existsSync(path.join(ENGINE_ROOT, 'font_kit.py'));

  const countOf = (ns: string, fallback: number) => stats[ns]?.count || fallback;
  const samplesOf = (ns: string, fallback: string[]) =>
    stats[ns]?.samples?.length ? stats[ns].samples : fallback;

  return [
    // =========================================================================
    // Six Separate High-Craft UI & Motion Design Sites (Individually Selectable)
    // =========================================================================
    {
      id: 'ui-react-bits',
      name: 'React Bits',
      badge: 'Shader / 创意文字',
      category: 'ui_site',
      categoryLabel: '6 大 UI 设计站',
      tagline: 'WebGL Shader 背景 · 液态金属字 · 聚光卡片 · 创意文字动效',
      description:
        '视觉张力极强的 Shader 动态背景（Grainient 流光、Waves 地形波纹、Silk 光绸、Aurora 极光）、液态金属文字材质（MetallicPaint）与聚光交互卡片，适合作为封面/海报/主视觉高定视觉层。',
      supports: ['ppt', 'design'],
      capabilities: [
        '液态金属文字与徽标（MetallicPaint）、创意逐字拆解与波浪排版动效',
        'Grainient / Waves / Silk / Aurora 等 WebGL2 背景，支持网页直出或 2× 静态封面层',
        'SpotlightCard / TiltedCard / GlassSurface 等高质感视觉容器',
      ],
      howItWorks:
        '通过 `python bin/ppt-studio.py toolkits --site @react-bits` 或 shadcn registry 拉取组件源码。',
      promptDirective:
        '【已挂载 UI 站点：React Bits (`@react-bits`)】优先从 `@react-bits`（MetallicPaint / Grainient / Silk / SpotlightCard）选用高视觉张力背景或焦点标题；PPT/海报交付导出 2× 静图铺底并叠加原生文字。',
      cliCommand: 'python bin/ppt-studio.py toolkits --query "液态金属 极光 聚光卡片" --site @react-bits',
      previewImages: existingFiles([
        path.join(sitePreviewDir, 'react_bits_hero.jpg'),
        demoMetalImg,
      ]),
      status: catalogReady ? 'ready' : 'degraded',
      statusLabel: catalogReady ? '@react-bits 索引就绪' : '待同步索引',
      statsLabel: `${countOf('@react-bits', 643)} 项组件`,
      interactiveType: 'ui_router',
      siteNamespace: '@react-bits',
      siteUrl: 'https://reactbits.dev/',
      sampleComponents: ['MetallicPaint', 'Grainient', 'Waves', 'Silk', 'SpotlightCard', 'SplitText'],
      tags: ['React Bits', 'Shader', '液态金属', '文字动效', '极光', '聚光'],
    },
    {
      id: 'ui-cult-ui',
      name: 'Cult UI',
      badge: '质感卡片 / 纸纹肌理',
      category: 'ui_site',
      categoryLabel: '6 大 UI 设计站',
      tagline: '物理肌理卡片 · 极简画册容器 · 细腻双层边框与产品展示卡',
      description:
        '主打“摸得着的物理材质感”与克制静奢气质（TextureCard、MinimalCard、CutoutCard、ShiftCard）。零廉价霓虹炫光，非常适合品牌画册、高端消费品、产品功能切片与去 AI 味界面展示。',
      supports: ['ppt', 'design'],
      capabilities: [
        'TextureCard / MinimalCard / CutoutCard：自带纸纹/磨砂/微切口边框的极简质感卡片',
        'ShiftCard / ExpandableCard：干净优雅的产品特性展开与对比容器',
        'TextureButton / TextAnimate：克制的高定按钮与精致文字显影',
      ],
      howItWorks:
        '通过 `npx shadcn@latest add @cult-ui/<name>` 拉取对应质感容器，替换产品图与品牌色后用于网页或 2× 静态切片。',
      promptDirective:
        '【已挂载 UI 站点：Cult UI (`@cult-ui`)】优先从 `@cult-ui`（texture-card / minimal-card / cutout-card / shift-card）调用高物理肌理与极简质感容器，杜绝廉价毛玻璃与重阴影。',
      cliCommand: 'python bin/ppt-studio.py toolkits --query "纹理卡片 极简画册" --site @cult-ui',
      previewImages: existingFiles([
        path.join(sitePreviewDir, 'cult_ui_hero.jpg'),
        demoMetalImg,
      ]),
      status: catalogReady ? 'ready' : 'degraded',
      statusLabel: catalogReady ? '@cult-ui 索引就绪' : '待同步索引',
      statsLabel: `${countOf('@cult-ui', 138)} 项组件`,
      interactiveType: 'ui_router',
      siteNamespace: '@cult-ui',
      siteUrl: 'https://www.cult-ui.com/',
      sampleComponents: samplesOf('@cult-ui', ['texture-card', 'minimal-card', 'cutout-card', 'shift-card', 'text-animate']),
      tags: ['Cult UI', '纹理卡片', '极简', '产品展示', '质感', '静奢'],
    },
    {
      id: 'ui-animate-ui',
      name: 'Animate UI',
      badge: '交互控件 / 动态底纹',
      category: 'ui_site',
      categoryLabel: '6 大 UI 设计站',
      tagline: '丝滑微交互组件 · 气泡/六边形/字符星云底纹 · 完整 App 控件库',
      description:
        '专注现代界面微交互与轻量背景纹理（Bubble / Hexagon / Glyph / Gravity Stars 背景，以及高保真 Tabs、开关、弹窗与菜单动画），适合 SaaS 产品原型、H5 交互页与软件功能演示图。',
      supports: ['design', 'ppt'],
      capabilities: [
        'Bubble / Hexagon / Glyph / Gravity Stars 等克制可调色的动态几何背景底板',
        '高保真现代软件交互控件（Tabs / Dialog / Switch / Accordion），快速还原产品界面',
        '基于 Radix + Motion 标准结构，网页/H5 交付零兼容坑点',
      ],
      howItWorks:
        '通过 `npx shadcn@latest add @animate-ui/<name>` 检索并安装交互控件或几何底板。',
      promptDirective:
        '【已挂载 UI 站点：Animate UI (`@animate-ui`)】需要现代软件微交互组件或几何微光背景（backgrounds-hexagon / backgrounds-glyph / backgrounds-gradient 等）时，优先从 `@animate-ui` 选用并统一项目色板。',
      cliCommand: 'python bin/ppt-studio.py toolkits --query "六边形背景 交互控件" --site @animate-ui --target web',
      previewImages: existingFiles([path.join(sitePreviewDir, 'animate_ui_hero.jpg')]),
      status: catalogReady ? 'ready' : 'degraded',
      statusLabel: catalogReady ? '@animate-ui 索引就绪' : '待同步索引',
      statsLabel: `${countOf('@animate-ui', 16)} 组核心套件`,
      interactiveType: 'ui_router',
      siteNamespace: '@animate-ui',
      siteUrl: 'https://animate-ui.com/',
      sampleComponents: samplesOf('@animate-ui', ['backgrounds-hexagon', 'backgrounds-glyph', 'backgrounds-bubble', 'backgrounds-gradient']),
      tags: ['Animate UI', '微交互', 'SaaS', '几何背景', '控件', 'H5'],
    },
    {
      id: 'ui-aceternity-ui',
      name: 'Aceternity UI',
      badge: '发布会大屏 / 3D 卡片',
      category: 'ui_site',
      categoryLabel: '6 大 UI 设计站',
      tagline: '3D 悬浮卡片 · 光束路径 · 聚光灯 Hero · 科技 Bento 网格',
      description:
        '擅长科技发布会与强层次 Hero 视觉区块（Spotlight 聚光灯、BackgroundBeams 光束、3D Card、Timeline 时间轴与 Bento Grid），适合产品发布封面、重点能力总览与视觉海报。',
      supports: ['ppt', 'design'],
      capabilities: [
        'Spotlight / BackgroundBeams / MovingLine：精准光影聚焦与线性轨迹层次',
        '3D 悬浮产品卡、Bento 网格与大屏时间轴，适合科技产品亮点拆解',
        '320+ 丰富成品视觉模块，支持收敛配色去霓虹后使用',
      ],
      howItWorks:
        '通过 `npx shadcn@latest add @aceternity/<name>` 拉取克制线性/光束类模块，统一单主色后使用。',
      promptDirective:
        '【已挂载 UI 站点：Aceternity UI (`@aceternity`)】适合发布会主视觉、聚光光束（spotlight / moving-line / 3d-card / bento-grid）等强层次区块；务必将配色收敛为当前项目单主强调色，禁止紫青霓虹堆砌。',
      cliCommand: 'python bin/ppt-studio.py toolkits --query "聚光灯 光束 3D卡片 Bento" --site @aceternity',
      previewImages: existingFiles([path.join(sitePreviewDir, 'aceternity_ui_hero.jpg')]),
      status: catalogReady ? 'ready' : 'degraded',
      statusLabel: catalogReady ? '@aceternity 索引就绪' : '待同步索引',
      statsLabel: `${countOf('@aceternity', 323)} 项组件`,
      interactiveType: 'ui_router',
      siteNamespace: '@aceternity',
      siteUrl: 'https://ui.aceternity.com/',
      sampleComponents: ['spotlight', 'moving-line', 'sparkles', '3d-card', 'bento-grid', 'timeline'],
      tags: ['Aceternity', '3D卡片', '光束', '聚光灯', 'Bento', '发布会'],
    },
    {
      id: 'ui-motion-primitives',
      name: 'Motion Primitives',
      badge: '极简克制 / 排版原语',
      category: 'ui_site',
      categoryLabel: '6 大 UI 设计站',
      tagline: '极细光边 BorderTrail · 数字滚翻 · Apple/Linear 级克制动效原语',
      description:
        '6 个站点中审美最克制、最接近 Apple / Linear 气质的纯排版与交互原语库（BorderTrail、AnimatedNumber、TextEffect、AnimatedGroup、MorphingDialog）。零多余特效，极易做出高级设计感。',
      supports: ['design', 'ppt'],
      capabilities: [
        'BorderTrail 极细游走描边与 Spotlight，精致勾勒核心卡片或指标卡而不抢戏',
        'AnimatedNumber / TextEffect：精准干脆的 KPI 大数字滚动与标题层级显影',
        'AnimatedGroup / AnimatedBackground：协调克制的成组节奏与滑轨微交互',
      ],
      howItWorks:
        '通过 `npx shadcn@latest add @motion-primitives/<name>` 安装所需原语，用于高端官网/H5/网页演示。',
      promptDirective:
        '【已挂载 UI 站点：Motion Primitives (`@motion-primitives`)】优先使用 `@motion-primitives`（border-trail / animated-number / text-effect / animated-group）打造 Linear/Apple 级克制高级感，零多余浮夸动画。',
      cliCommand: 'python bin/ppt-studio.py toolkits --query "流光边框 数字滚动" --site @motion-primitives --target web',
      previewImages: existingFiles([path.join(sitePreviewDir, 'motion_primitives_hero.jpg')]),
      status: catalogReady ? 'ready' : 'degraded',
      statusLabel: catalogReady ? '@motion-primitives 索引就绪' : '待同步索引',
      statsLabel: `${countOf('@motion-primitives', 33)} 项原语`,
      interactiveType: 'ui_router',
      siteNamespace: '@motion-primitives',
      siteUrl: 'https://motion-primitives.com/',
      sampleComponents: samplesOf('@motion-primitives', ['border-trail', 'animated-number', 'animated-group', 'accordion', 'carousel']),
      tags: ['Motion Primitives', '极简', '流光边框', '数字滚动', 'Linear风', '排版'],
    },
    {
      id: 'ui-libraries-dev',
      name: 'Libraries.dev',
      badge: 'MIT WebGL2 材质库',
      category: 'ui_site',
      categoryLabel: '6 大 UI 设计站',
      tagline: 'metal-fx 液态金属 · img-fx 光学显影 · distortion-waves · border-beam',
      description:
        '独立 MIT 开源商用免版权 WebGL2 / AI 视觉特效包集合（直接 npm 安装使用），支持渲染 2× 超清液态金属大字、光学显影与微光边框，适合顶级海报主标题、徽章与前卫品牌视觉。',
      supports: ['ppt', 'design'],
      capabilities: [
        'metal-fx：实时 WebGL2 液态金属/液态钛银材质，支持自定义任意中文大标题与品牌徽标',
        'img-fx / distortion-waves / liquid-gooey：电影级图片光学显影、水波转场与有机融滴特效',
        'border-beam / thinking-orbs：轻量边框光束与 AI 状态微光球，纯 MIT 零商用风险',
      ],
      howItWorks:
        '执行 `npm install metal-fx border-beam` 直接接入网页项目，或渲染 2× 超清 PNG 视觉层嵌入 PPT/海报。',
      promptDirective:
        '【已挂载 UI 站点：Libraries.dev (`npm:metal-fx` / `border-beam` / `img-fx` 等 MIT 包)】需要液态金属大字、WebGL 光学显影或边框光束时，选用对应 MIT 包并输出 2× 超清视觉层。',
      cliCommand: 'python bin/ppt-studio.py toolkits --site libraries.dev',
      previewImages: existingFiles([
        demoMetalImg,
        path.join(sitePreviewDir, 'libraries_dev_hero.jpg'),
      ]),
      status: catalogReady ? 'ready' : 'degraded',
      statusLabel: catalogReady ? 'MIT WebGL2 索引就绪' : '待同步索引',
      statsLabel: `${countOf('libraries.dev', 9)} 套 MIT 开源包`,
      interactiveType: 'ui_router',
      siteNamespace: 'libraries.dev',
      siteUrl: 'https://libraries.dev/',
      sampleComponents: samplesOf('libraries.dev', ['metal-fx', 'img-fx', 'distortion-waves', 'border-beam', 'liquid-gooey', 'thinking-orbs']),
      tags: ['Libraries.dev', 'WebGL2', 'metal-fx', '液态金属', 'MIT', 'Shader'],
    },

    // =========================================================================
    // Cross-Platform Functional Production Tools
    // =========================================================================
    {
      id: 'web-style-scout',
      name: '官网实拍与基因提取器',
      badge: 'Chrome CDP 侦察',
      category: 'web_study',
      categoryLabel: '官网实拍侦察',
      tagline: '输入任意品牌网址 · 1440×900 多屏实拍 · 自动抽色板与字号比',
      description:
        '零依赖本地 Chrome/Edge CDP 视觉侦察脚本。客户给出对标品牌官网或参考站点时，一键截取首屏/中段/底段实拍图，自动提取背景色、强调色、主副标题字号比与圆角比例。',
      supports: ['ppt', 'design'],
      capabilities: [
        '对标任意顶级官网或竞品网站一键多屏实拍，用真实截图校准视觉方向',
        '定量输出 HEX 色板、字号尺度比与直角/圆角比例 JSON，拒绝凭空猜风格',
        '只读非侵入采集，自动跳过反爬拦截页并保留可复核设计参数',
      ],
      howItWorks:
        '执行 `node engine/capture_web_style.mjs --url <网址> --out <目录>` 抓取实拍与参数报告。',
      promptDirective:
        '【已挂载工具包：官网实拍与基因提取器】若需求提及对标品牌或参考网站，先运行 `node engine/capture_web_style.mjs` 实拍目标站点并提取色板与字号比，再基于实拍截图构建视觉方案。',
      cliCommand: 'node engine/capture_web_style.mjs --url https://linear.app --out out/ref_study',
      previewImages: existingFiles([path.join(sitePreviewDir, 'motion_primitives_hero.jpg')]),
      status: captureReady ? 'ready' : 'degraded',
      statusLabel: captureReady ? 'Chrome CDP 就绪' : '脚本未找到',
      statsLabel: '零依赖多屏实拍',
      tags: ['官网实拍', '对标分析', '色板提取', 'Chrome CDP'],
    },
    {
      id: 'blender-sculta-3d',
      name: '3D 建模与光追影棚（Blender + Sculta MCP）',
      badge: '物理光追 3D',
      category: 'render_3d',
      categoryLabel: '3D 建模渲染',
      tagline: '包装瓶身 / 工业硬件 / 展陈空间 · 真实 UV 贴图与光追渲染',
      description:
        '可按需挂载 Blender MCP（Cycles 物理光追）与 Sculta MCP（参数化 CAD 建模），为包装瓶标、礼盒、硬件产品与舞台展陈产出真实材质光影图，保证 Logo 与小字 100% 锐利零畸变。',
      supports: ['design', 'ppt'],
      capabilities: [
        '将 2D 平面瓶标/盒贴精准贴合至 3D 模型 UV，输出真实玻璃/金属/哑光纸质棚拍图',
        '参数化生成精密结构件并导出 `.glb` / `.step` / `.svg` 工程蓝图',
        '三点柔光无影棚与四视角镜头，彻底避免纯 AI 生图把包装文字画糊',
      ],
      howItWorks:
        '按需在客户端接入 `blender` / `sculta` MCP，结构建模走 Sculta，材质贴图与光追渲染走 Blender。',
      promptDirective:
        '【已挂载工具包：3D 建模与光追影棚 (Blender + Sculta MCP)】需要包装瓶身、产品样机、展陈透视或工业件高精度渲染时，优先使用 3D 参数化建模 + UV 贴图光追渲染。',
      previewImages: existingFiles([demoMetalImg]),
      status: 'ready',
      statusLabel: '支持按需挂载 MCP',
      statsLabel: '物理光追 + 参数化 CAD',
      tags: ['3D渲染', 'Blender', 'Sculta', '包装样机', '瓶身设计'],
    },
    {
      id: 'font-aesthetic-kit',
      name: 'SIL OFL 开源商用字体与三端排版绑定',
      badge: '三端零回退',
      category: 'typography',
      categoryLabel: '字体与图标',
      tagline: '得意黑 / 霞鹜文楷 / 思源宋体 / 马善政书法 · 零拼写红线',
      description:
        '内置 SIL OFL 商用免版权中英文字体配方库，支持三端字族同步绑定（a:latin / a:ea / a:cs）与拼写红线自动清除，跨 WPS / PowerPoint / macOS 打开零变形、零版权风险。',
      supports: ['ppt', 'design'],
      capabilities: [
        '按题材一键锁定 ≤2 种精品免费商用中文字体，彻底告别千篇一律微软雅黑',
        '三端字族同步写入 + 自动清除 ONLYOFFICE / Office 红色波浪拼写下划线',
        '内置 10 套场景化字体配对与大屏投影字号规范',
      ],
      howItWorks:
        '通过 `engine/font_kit.py` 锁定字体配方，`engine/craft_kit.py` 执行三端绑定与零红线清理。',
      promptDirective:
        '【已挂载工具包：SIL OFL 开源字体与排版绑定】请从 `engine/font_kit.py` 选定 ≤2 种免费商用中文字体，并调用 `engine/craft_kit.py` 完成三端绑定与零红线清理。',
      cliCommand: 'python engine/font_kit.py --list',
      previewImages: [],
      status: fontKitReady ? 'ready' : 'degraded',
      statusLabel: fontKitReady ? '10 套黄金字体配方就绪' : '待初始化',
      statsLabel: 'SIL OFL · 10 配方',
      tags: ['字体', '得意黑', '霞鹜文楷', '思源宋体', '免版权'],
    },
    {
      id: 'vector-icon-kit',
      name: '可扩展 MIT 矢量图标实时换色引擎',
      badge: '矢量 SVG',
      category: 'typography',
      categoryLabel: '字体与图标',
      tagline: '中英文检索 · 任意品牌 HEX 实时换色 · 告别模糊位图图标',
      description:
        '在 `ppt-studio.config.json` 配置 `stockAssetsDir` 后即可接入本地开源 MIT / CC0 矢量图标包（如 Lucide / Tabler / Remix Icon），支持实时重染为客户品牌主色 HEX 并一键导入项目目录。',
      supports: ['ppt', 'design'],
      capabilities: [
        '支持挂载自定义本地 SVG 矢量图标目录（Lucide / Tabler / 品牌专属图标库）',
        '输入品牌 HEX 色值即时重染 SVG，线条粗细完全统一',
        '支持在素材库实时预览并一键导入当前项目的 `01_图片素材/`',
      ],
      howItWorks:
        '在 `ppt-studio.config.json` 中设置 `stockAssetsDir`，即可在素材库与 `/api/assets/icons` 中检索并换色。',
      promptDirective:
        '【已挂载工具包：MIT 矢量图标换色引擎】需要图标元素时，优先使用统一线宽的 MIT 矢量 SVG 并按当前项目主强调色 HEX 统一重染嵌入。',
      previewImages: [],
      status: stockMounted ? 'ready' : 'degraded',
      statusLabel: stockMounted ? '自定义素材目录已挂载' : '可选：在配置中挂载 stockAssetsDir',
      statsLabel: '实时 HEX 重染 SVG',
      tags: ['图标', 'SVG', '矢量', '换色'],
    },
    {
      id: 'image-gpu-studio',
      name: 'AI 棚拍生图与高质影像处理工作流',
      badge: '生图 / 超分 / 抠图',
      category: 'image_gpu',
      categoryLabel: '生图与影像处理',
      tagline: '同棚布光定制主视觉 · 去水印护头裁切 · 高清配图安全区规范',
      description:
        '配合任意生图模型（Imagen / Nano Banana / Flux / 即梦）与 `engine/craft_kit.py` 无畸变智能裁切，批量产出同色温、同影调的系列主视觉，彻底杜绝边角 AI 水印与人物削头。',
      supports: ['design', 'ppt'],
      capabilities: [
        '按同一布光/镜头参数定制套系化主视觉与配图，画面高级无塑料 CG 感',
        '自动人像护头焦点裁切、文字榜单无裁切适应与异形蒙版合成',
        '严格剥离边角 AI 生成水印，确保商业交付干净可印刷',
      ],
      howItWorks:
        '生成的 16:9 / 3:4 高清无字底图统一存入项目 `01_图片素材/`，再由排版引擎无畸变嵌图。',
      promptDirective:
        '【已挂载工具包：AI 棚拍生图与影像处理】优先采用统一布光的高质实拍或定制无字主视觉存入 `01_图片素材/`，使用护头裁切并清除所有边角 AI 水印。',
      previewImages: existingFiles([path.join(sitePreviewDir, 'react_bits_hero.jpg')]),
      status: 'ready',
      statusLabel: '标准影像流水线就绪',
      statsLabel: '无字主视觉 · 护头裁切',
      tags: ['生图', '棚拍', '超分', '抠图', '无水印'],
    },
  ];
}

export function formatToolkitsForPrompt(selectedIds: string[] | undefined): string {
  if (!selectedIds || selectedIds.length === 0) return '';
  const catalog = buildToolkitCatalog();
  const byId = new Map(catalog.map((t) => [t.id, t]));
  const lines: string[] = [];
  for (const id of selectedIds) {
    const item = byId.get(id);
    if (!item) continue;
    lines.push(`- **${item.name}**（\`${item.id}\`）：${item.promptDirective}`);
  }
  return lines.length > 0 ? lines.join('\n') : '';
}

export async function routeUiDesignComponents(
  query: string,
  target: 'ppt' | 'web' | 'design' = 'ppt',
  namespace = '',
): Promise<ToolkitRouteResponse> {
  const cleanQuery = query.trim();
  const routerTarget = target === 'web' ? 'web' : 'ppt';
  const cleanNs = namespace.trim();

  if (!cleanQuery && cleanNs) {
    const catalogPath = path.join(TOOLKITS_ASSETS_ROOT, 'catalog.json');
    if (fs.existsSync(catalogPath)) {
      const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf-8')) as unknown;
      const rows: Record<string, unknown>[] = Array.isArray(raw)
        ? (raw as Record<string, unknown>[])
        : raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown[] }).items)
          ? ((raw as { items: Record<string, unknown>[] }).items)
          : [];
      const hits: ToolkitRouteHit[] = rows
        .filter((r) => String(r.namespace || '') === cleanNs)
        .slice(0, 12)
        .map((r) => ({
          namespace: String(r.namespace ?? ''),
          site: String(r.site ?? r.namespace ?? ''),
          name: String(r.name ?? ''),
          ref: String(r.ref ?? `${cleanNs}/${String(r.name ?? '')}`),
          title: typeof r.title === 'string' ? r.title : undefined,
          description: String(r.description ?? ''),
          install: String(
            r.install ??
              (cleanNs === 'libraries.dev'
                ? `npm install ${String(r.name ?? '')}`
                : `npx shadcn@latest add ${cleanNs}/${String(r.name ?? '')}`),
          ),
          score: Number(r.base_bonus ?? 80),
          usage:
            routerTarget === 'ppt'
              ? '静态交付：按项目品牌色渲染为 2× PNG 铺底层，上方叠加原生可编辑文字'
              : '网页/H5：直接安装组件源码并统一品牌 CSS 主题变量',
        }));
      return { query: cleanNs, target: routerTarget, hits };
    }
  }

  const effectiveQuery = cleanQuery || '液态金属 纹理卡片';
  const scriptPath = path.join(ENGINE_ROOT, 'ui_design_router.py');
  const cliArgs = [scriptPath, '--query', effectiveQuery, '--target', routerTarget, '--top', cleanNs ? '12' : '8', '--json'];
  if (cleanNs) {
    cliArgs.push('--site', cleanNs);
  }
  const { stdout } = await execFileAsync(resolvePython(), cliArgs, {
    cwd: REPO_ROOT,
    env: buildChildEnv(),
    windowsHide: true,
    timeout: 15000,
  });
  let hits: ToolkitRouteHit[] = [];
  try {
    const parsed = JSON.parse(String(stdout || '[]').trim() || '[]') as unknown;
    if (Array.isArray(parsed)) {
      hits = parsed
        .map((row) => {
          const r = row as Record<string, unknown>;
          return {
            namespace: String(r.namespace ?? ''),
            site: String(r.site ?? r.namespace ?? ''),
            name: String(r.name ?? ''),
            ref: String(r.ref ?? ''),
            title: typeof r.title === 'string' ? r.title : undefined,
            description: String(r.description ?? ''),
            install: String(r.install ?? ''),
            score: Number(r.score ?? 0),
            usage: typeof r.usage === 'string' ? r.usage : undefined,
            matched: Array.isArray(r.matched) ? r.matched.map(String) : undefined,
            source_kind: typeof r.source_kind === 'string' ? r.source_kind : undefined,
          };
        })
        .filter((h) => !cleanNs || h.namespace === cleanNs)
        .slice(0, 8);
    }
  } catch {
    hits = [];
  }
  return {
    query: effectiveQuery,
    target: routerTarget,
    hits,
  };
}
