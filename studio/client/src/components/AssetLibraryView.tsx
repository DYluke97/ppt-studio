import React, { useEffect, useState } from 'react';
import { CloudOff, ExternalLink, FolderPlus, Search } from 'lucide-react';
import type {
  IconEntry,
  OrderDetail,
  StockAssetItem,
  StockCatalogResponse,
} from '@shared/types';
import {
  iconSvgUrl,
  importAssetToOrderApi,
  mediaUrl,
  openLocalFileApi,
  searchIconsApi,
} from '../api';
import type { LightboxItem } from './LightboxModal';

interface AssetLibraryViewProps {
  stock: StockCatalogResponse | null;
  currentOrder: OrderDetail | null;
  onOrderUpdated: (next: OrderDetail) => void;
  onOpenLightbox: (items: LightboxItem[], startIndex: number) => void;
  onNotifyToast: (type: 'success' | 'error', msg: string) => void;
}

type AssetSubTab = 'backgrounds' | 'catalogs' | 'icons' | 'fonts';

const ICON_KEYWORDS = ['医疗', '增长', 'AI', '芯片', '团队', '安全', '战略', '数据', '科研', '教育', '党建', '茶', '环保'];
const BRAND_COLORS = [
  { label: '咨询深蓝', hex: '1450A3' },
  { label: '医疗青绿', hex: '0B7A75' },
  { label: '朱砂印红', hex: 'A83B2B' },
  { label: '曜石流金', hex: '9E721D' },
  { label: '象牙浅白', hex: 'EFECE4' },
];

export const AssetLibraryView: React.FC<AssetLibraryViewProps> = ({
  stock,
  currentOrder,
  onOrderUpdated,
  onOpenLightbox,
  onNotifyToast,
}) => {
  const [subTab, setSubTab] = useState<AssetSubTab>('backgrounds');
  const [indFilter, setIndFilter] = useState('all');
  const [iconQuery, setIconQuery] = useState('医疗');
  const [iconPack, setIconPack] = useState('all');
  const [iconColor, setIconColor] = useState('1450A3');
  const [icons, setIcons] = useState<IconEntry[]>([]);
  const [iconTotal, setIconTotal] = useState(0);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const canImport = Boolean(currentOrder && currentOrder.source === 'order');

  useEffect(() => {
    if (!stock?.cloudMounted) return;
    searchIconsApi(iconQuery, iconPack, 60)
      .then((res) => {
        setIcons(res.items);
        setIconTotal(res.total);
      })
      .catch(() => {});
  }, [stock?.cloudMounted, iconQuery, iconPack]);

  const handleImportStock = async (asset: StockAssetItem, subdir: 'raw' | 'assets' = 'assets') => {
    if (!currentOrder || !canImport) {
      onNotifyToast('error', '请先在工作台选中一个进行中的项目（历史归档只读）');
      return;
    }
    setBusyKey(asset.id);
    try {
      const res = await importAssetToOrderApi(currentOrder.slug, {
        sourcePath: asset.absPath,
        targetSubdir: subdir,
      });
      onOrderUpdated(res.order);
      onNotifyToast('success', `已将「${asset.name}」导入当前项目「${subdir === 'raw' ? '00_客户原稿' : '01_图片素材'}」`);
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusyKey(null);
    }
  };

  const handleImportIcon = async (icon: IconEntry) => {
    if (!currentOrder || !canImport) {
      onNotifyToast('error', '请先选中一个进行中的项目，再导入矢量图标');
      return;
    }
    setBusyKey(icon.id);
    try {
      const res = await importAssetToOrderApi(currentOrder.slug, {
        iconRelPath: icon.relPath,
        iconColor,
        targetSubdir: 'assets',
      });
      onOrderUpdated(res.order);
      onNotifyToast('success', `已将变色矢量图标「${icon.stem}.svg」存入当前项目「01_图片素材」`);
    } catch (e) {
      onNotifyToast('error', (e as Error).message);
    } finally {
      setBusyKey(null);
    }
  };

  if (!stock || !stock.cloudMounted) {
    return (
      <div className="library-shell" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="sub-card" style={{ maxWidth: 460, textAlign: 'center', padding: 24 }}>
          <CloudOff size={28} style={{ color: 'var(--accent-amber)', marginBottom: 8 }} />
          <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 6 }}>
            尚未挂载扩展素材目录（可选）
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.6 }}>
            如需在工作台内浏览本地/挂载盘背景图与 SVG 图标库，请在{' '}
            <span className="mono">ppt-studio.config.json</span> 中配置{' '}
            <span className="mono">stockAssetsDir</span>（或设置环境变量{' '}
            <span className="mono">PPT_STUDIO_STOCK_DIR</span>）。
            <br />
            当前内置 8 大高定皮肤、美学组件与 SIL OFL 开源字体配方已在「模板与风格库」中直接可用。
          </div>
        </div>
      </div>
    );
  }

  const industries = Array.from(new Set(stock.industryBackgrounds.map((i) => i.category)));
  const shownBackgrounds = stock.industryBackgrounds.filter(
    (b) => indFilter === 'all' || b.category === indFilter,
  );

  return (
    <div className="library-shell">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 10 }}>
        <div className="nav-tabs">
          <button
            type="button"
            className={`nav-tab ${subTab === 'backgrounds' ? 'active' : ''}`}
            onClick={() => setSubTab('backgrounds')}
          >
            6 大行业底图与实拍 ({stock.industryBackgrounds.length})
          </button>
          <button
            type="button"
            className={`nav-tab ${subTab === 'catalogs' ? 'active' : ''}`}
            onClick={() => setSubTab('catalogs')}
          >
            选型总览图鉴与开源母版 ({stock.catalogImages.length + stock.ossTemplates.length})
          </button>
          <button
            type="button"
            className={`nav-tab ${subTab === 'icons' ? 'active' : ''}`}
            onClick={() => setSubTab('icons')}
          >
            矢量图标检索 ({stock.totalIconCount.toLocaleString()} 枚)
          </button>
          <button
            type="button"
            className={`nav-tab ${subTab === 'fonts' ? 'active' : ''}`}
            onClick={() => setSubTab('fonts')}
          >
            开源商用字体 ({stock.fonts.length} 套)
          </button>
        </div>

        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
          {currentOrder ? (
            <>
              目标项目：<strong style={{ color: 'var(--accent-gold)' }}>{currentOrder.topic}</strong>
              {!canImport ? '（历史只读，新建项目后可一键导入）' : '（可直接一键导入素材区）'}
            </>
          ) : (
            '提示：先选中或新建项目，即可一键将底图与图标导入该项目'
          )}
        </div>
      </div>

      {/* Sub-tab 1: Backgrounds */}
      {subTab === 'backgrounds' ? (
        <div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
            <button
              type="button"
              className={`pill-btn ${indFilter === 'all' ? 'active' : ''}`}
              style={indFilter === 'all' ? { borderColor: 'var(--accent-gold)', color: 'var(--accent-gold)' } : undefined}
              onClick={() => setIndFilter('all')}
            >
              全部行业
            </button>
            {industries.map((ind) => (
              <button
                key={ind}
                type="button"
                className="pill-btn"
                style={indFilter === ind ? { borderColor: 'var(--accent-gold)', color: 'var(--accent-gold)' } : undefined}
                onClick={() => setIndFilter(ind)}
              >
                {ind}
              </button>
            ))}
          </div>

          <div className="template-grid">
            {shownBackgrounds.map((asset) => (
              <div key={asset.id} className="template-card">
                <div
                  className="template-cover"
                  onClick={() =>
                    onOpenLightbox([{ title: asset.name, imagePath: asset.absPath }], 0)
                  }
                >
                  <img src={mediaUrl(asset.absPath)} alt={asset.name} loading="lazy" />
                </div>
                <div className="template-body">
                  <span className="badge badge-gold" style={{ alignSelf: 'flex-start' }}>
                    {asset.category}
                  </span>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{asset.name}</div>
                  <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        onOpenLightbox([{ title: asset.name, imagePath: asset.absPath }], 0)
                      }
                    >
                      看大图
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={!canImport || busyKey === asset.id}
                      onClick={() => handleImportStock(asset, 'assets')}
                    >
                      <FolderPlus size={11} />
                      导入当前项目
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Sub-tab 2: Style Catalogs & OSS Templates */}
      {subTab === 'catalogs' ? (
        <div className="template-grid">
          {[...stock.catalogImages, ...stock.ossTemplates].map((asset) => (
            <div key={asset.id} className="template-card">
              {asset.isImage ? (
                <div
                  className="template-cover"
                  onClick={() => onOpenLightbox([{ title: asset.name, imagePath: asset.absPath }], 0)}
                >
                  <img src={mediaUrl(asset.absPath)} alt={asset.name} loading="lazy" />
                </div>
              ) : null}
              <div className="template-body">
                <span className="badge badge-stage" style={{ alignSelf: 'flex-start' }}>
                  {asset.category} · {asset.ext.toUpperCase()}
                </span>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{asset.name}</div>
                <div style={{ display: 'flex', gap: 6, marginTop: 'auto', paddingTop: 6, flexWrap: 'wrap' }}>
                  {asset.isImage ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        onOpenLightbox([{ title: asset.name, imagePath: asset.absPath }], 0)
                      }
                    >
                      预览大图
                    </button>
                  ) : null}
                  {asset.isPptx ? (
                    <button
                      type="button"
                      className="btn btn-sm btn-gold"
                      onClick={async () => {
                        try {
                          await openLocalFileApi(asset.absPath, 'onlyoffice');
                          onNotifyToast('success', '已调用 ONLYOFFICE 打开模板');
                        } catch (e) {
                          onNotifyToast('error', (e as Error).message);
                        }
                      }}
                    >
                      <ExternalLink size={11} />
                      ONLYOFFICE 打开
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={async () => {
                      try {
                        await openLocalFileApi(asset.absPath, 'explorer');
                        onNotifyToast('success', '已打开所在文件夹并选中文件');
                      } catch (e) {
                        onNotifyToast('error', (e as Error).message);
                      }
                    }}
                  >
                    所在文件夹
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Sub-tab 3: 12,027 Vector SVG Icons */}
      {subTab === 'icons' ? (
        <div>
          <div className="nl-matcher-box" style={{ padding: '12px 16px' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  className="field-input"
                  style={{ paddingLeft: 32 }}
                  value={iconQuery}
                  onChange={(e) => setIconQuery(e.target.value)}
                  placeholder="输入中文场景词或英文名，如：医疗、增长、芯片、团队、党建..."
                />
              </div>

              <select
                className="field-select"
                style={{ width: 170 }}
                value={iconPack}
                onChange={(e) => setIconPack(e.target.value)}
              >
                <option value="all">全部 5 套图标库</option>
                <option value="tabler-outline">Tabler 细线图标</option>
                <option value="tabler-filled">Tabler 实心图标</option>
                <option value="phosphor-duotone">Phosphor 双色</option>
                <option value="chunk-filled">Chunk 块面</option>
                <option value="simple-icons">品牌徽标</option>
              </select>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>实时着色：</span>
                {BRAND_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={c.label}
                    onClick={() => setIconColor(c.hex)}
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 3,
                      border:
                        iconColor === c.hex
                          ? '2px solid var(--accent-gold)'
                          : '1px solid var(--border-strong)',
                      background: `#${c.hex}`,
                      cursor: 'pointer',
                    }}
                  />
                ))}
                <input
                  className="field-input mono"
                  style={{ width: 82, height: 28, padding: '0 6px', fontSize: 11.5 }}
                  value={iconColor}
                  onChange={(e) => setIconColor(e.target.value.replace(/^#/, ''))}
                />
              </div>
            </div>

            <div className="nl-pills">
              {ICON_KEYWORDS.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  className="pill-btn"
                  style={iconQuery === kw ? { borderColor: 'var(--accent-gold)', color: 'var(--accent-gold)' } : undefined}
                  onClick={() => setIconQuery(kw)}
                >
                  {kw}
                </button>
              ))}
              <span style={{ fontSize: 11, color: 'var(--text-muted)', marginLeft: 'auto', alignSelf: 'center' }}>
                匹配 {iconTotal} 枚（展示前 {icons.length} 枚）
              </span>
            </div>
          </div>

          <div className="icon-grid">
            {icons.map((icon) => (
              <div key={icon.id} className="icon-card">
                <div
                  style={{
                    width: 44,
                    height: 44,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: iconColor.toUpperCase() === 'EFECE4' ? '#262522' : 'var(--bg-elevated)',
                    borderRadius: 4,
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <img
                    src={iconSvgUrl(icon.relPath, iconColor)}
                    alt={icon.stem}
                    style={{ width: 26, height: 26 }}
                    loading="lazy"
                  />
                </div>
                <div className="mono" style={{ fontSize: 10.5, color: 'var(--text-primary)', textAlign: 'center', wordBreak: 'break-all' }}>
                  {icon.stem}
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>{icon.pack}</div>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ width: '100%', height: 23, fontSize: 11 }}
                  disabled={!canImport || busyKey === icon.id}
                  onClick={() => handleImportIcon(icon)}
                >
                  导入项目
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Sub-tab 4: Open Fonts */}
      {subTab === 'fonts' ? (
        <div className="template-grid">
          {stock.fonts.map((font) => (
            <div key={font.id} className="sub-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 }}>
                <strong style={{ fontSize: 14 }}>{font.displayCn}</strong>
                <span className="badge badge-done">{font.license}</span>
              </div>
              <div className="mono" style={{ fontSize: 11.5, color: 'var(--accent-gold)', marginBottom: 6 }}>
                Family: {font.family}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 6 }}>
                分类：{font.category}
              </div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {font.styleTags.map((t) => (
                  <span key={t} className="badge">
                    {t}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
};
