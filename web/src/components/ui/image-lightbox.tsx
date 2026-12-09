import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Button } from './button';
import { Icon } from './icon';
import { LoadingImage } from './loading-image';

const MIN_SCALE = 0.25;
const MAX_SCALE = 5;

function clampScale(value: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value));
}

export interface ImageLightboxProps {
  src: string;
  alt?: string;
  onClose(): void;
}

/**
 * 大图放大预览浮层（编辑器、只读预览、公开分享与只读查看共用）。
 *
 * 支持滚轮缩放、按钮缩放、适应窗口 / 1:1 切换、拖动平移和 Esc 关闭。
 */
export function ImageLightbox({ src, alt = '', onClose }: ImageLightboxProps) {
  const { t } = useTranslation();
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; originX: number; originY: number } | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  const reset = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const stepZoom = useCallback((factor: number) => {
    setScale((current) => {
      const next = clampScale(current * factor);
      if (next <= 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  }, []);

  useEffect(() => {
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        stepZoom(1.25);
      } else if (event.key === '-') {
        event.preventDefault();
        stepZoom(1 / 1.25);
      } else if (event.key === '0') {
        event.preventDefault();
        reset();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      if (previousFocus.current?.isConnected) {
        previousFocus.current.focus({ preventScroll: true });
      }
    };
  }, [onClose, reset, stepZoom]);

  const content = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('editor.image.previewTitle')}
      data-image-lightbox=""
      className="fixed inset-0 z-50 flex flex-col bg-black/80 text-white backdrop-blur-sm select-none"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onWheel={(event) => {
        event.preventDefault();
        const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;
        stepZoom(factor);
      }}
    >
      <div className="flex items-center justify-between px-4 py-3">
        <span className="max-w-[70vw] truncate text-sm text-white/85">{alt}</span>
        <Button
          ref={closeRef}
          variant="ghost"
          size="icon"
          aria-label={t('common.close')}
          title={t('common.close')}
          onClick={onClose}
          className="size-9 rounded-full text-white hover:bg-white/15 hover:text-white"
        >
          <Icon name="x" className="size-5" />
        </Button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-6"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          if ((event.target as Element | null)?.closest('button')) return;
          dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originX: offset.x,
            originY: offset.y,
          };
          setDragging(true);
          (event.currentTarget as HTMLDivElement).setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== event.pointerId) return;
          setOffset({
            x: drag.originX + (event.clientX - drag.startX),
            y: drag.originY + (event.clientY - drag.startY),
          });
        }}
        onPointerUp={(event) => {
          if (dragRef.current?.pointerId === event.pointerId) {
            dragRef.current = null;
            setDragging(false);
          }
        }}
        onPointerCancel={() => {
          dragRef.current = null;
          setDragging(false);
        }}
      >
        <div
          className={dragging ? 'cursor-grabbing' : scale > 1 ? 'cursor-grab' : 'cursor-zoom-in'}
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            transition: dragging ? 'none' : 'transform 120ms ease-out',
          }}
          onDoubleClick={() => {
            if (Math.abs(scale - 1) < 0.05) setScale(2);
            else reset();
          }}
        >
          <LoadingImage
            src={src}
            alt={alt}
            draggable={false}
            containerClassName="min-h-24 min-w-24"
            className="max-h-[78svh] max-w-[88vw] rounded-lg object-contain shadow-2xl"
          />
        </div>
      </div>

      <div className="flex items-center justify-center pb-5">
        <div className="flex items-center gap-1 rounded-full border border-white/15 bg-black/60 px-2.5 py-1.5 backdrop-blur-md">
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('editor.zoomOut')}
            title={t('editor.zoomOut')}
            disabled={scale <= MIN_SCALE}
            onClick={() => stepZoom(1 / 1.25)}
            className="size-8 rounded-full text-white hover:bg-white/15 hover:text-white disabled:opacity-40"
          >
            <Icon name="zoom-out" className="size-4" />
          </Button>
          <span className="min-w-12 text-center text-xs tabular-nums text-white/90">
            {Math.round(scale * 100)}%
          </span>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('editor.zoomIn')}
            title={t('editor.zoomIn')}
            disabled={scale >= MAX_SCALE}
            onClick={() => stepZoom(1.25)}
            className="size-8 rounded-full text-white hover:bg-white/15 hover:text-white disabled:opacity-40"
          >
            <Icon name="zoom-in" className="size-4" />
          </Button>
          <span className="mx-1 h-4 w-px bg-white/20" aria-hidden="true" />
          <Button
            variant="ghost"
            size="sm"
            onClick={reset}
            className="h-8 rounded-full px-2.5 text-xs text-white hover:bg-white/15 hover:text-white"
          >
            {t('editor.image.resetZoom')}
          </Button>
        </div>
      </div>
    </div>
  );

  return typeof document === 'undefined' ? content : createPortal(content, document.body);
}
