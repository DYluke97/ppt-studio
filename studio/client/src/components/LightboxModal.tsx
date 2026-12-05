import React, { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Copy, Download, ExternalLink, X } from 'lucide-react';
import { mediaUrl, openLocalFileApi } from '../api';

export interface LightboxItem {
  title: string;
  imagePath: string;
  openPath?: string;
}

interface LightboxModalProps {
  items: LightboxItem[];
  index: number;
  onChangeIndex: (next: number) => void;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

export const LightboxModal: React.FC<LightboxModalProps> = ({
  items,
  index,
  onChangeIndex,
  onClose,
  onNotify,
}) => {
  const current = items[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && items.length > 1) {
        onChangeIndex((index - 1 + items.length) % items.length);
      }
      if (e.key === 'ArrowRight' && items.length > 1) {
        onChangeIndex((index + 1) % items.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, items.length, onChangeIndex, onClose]);

  if (!current) return null;

  const targetPath = current.openPath || current.imagePath;

  return (
    <div className="modal-backdrop modal-backdrop-lightbox" onClick={onClose}>
      <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 14px',
            borderBottom: '1px solid var(--border-hairline)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="badge badge-gold mono">
              {index + 1} / {items.length}
            </span>
            <strong style={{ fontSize: 13.5 }}>{current.title}</strong>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {targetPath.toLowerCase().endsWith('.pptx') ? (
              <button
                type="button"
                className="btn btn-sm btn-gold"
                onClick={async () => {
                  try {
                    await openLocalFileApi(targetPath, 'onlyoffice');
                    onNotify?.('已触发 ONLYOFFICE 打开演示文件');
                  } catch (e) {
                    onNotify?.(`打开失败：${(e as Error).message}`);
                  }
                }}
              >
                <ExternalLink size={12} />
                用 ONLYOFFICE 打开
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                await navigator.clipboard?.writeText(targetPath);
                onNotify?.('已复制文件完整路径');
              }}
            >
              <Copy size={12} />
              复制路径
            </button>
            <a className="btn btn-sm" href={mediaUrl(targetPath, true)} download>
              <Download size={12} />
              下载
            </a>
            <button type="button" className="btn btn-sm" onClick={onClose}>
              <X size={13} />
            </button>
          </div>
        </div>

        <div className="lightbox-stage">
          {items.length > 1 ? (
            <button
              type="button"
              className="btn"
              style={{ position: 'absolute', left: 14, zIndex: 2 }}
              onClick={() => onChangeIndex((index - 1 + items.length) % items.length)}
            >
              <ChevronLeft size={16} />
            </button>
          ) : null}

          <img src={mediaUrl(current.imagePath)} alt={current.title} />

          {items.length > 1 ? (
            <button
              type="button"
              className="btn"
              style={{ position: 'absolute', right: 14, zIndex: 2 }}
              onClick={() => onChangeIndex((index + 1) % items.length)}
            >
              <ChevronRight size={16} />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};
