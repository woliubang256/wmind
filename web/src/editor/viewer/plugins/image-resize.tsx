/**
 * 图片四角等比缩放插件（仅编辑器）。
 *
 * 命中图片选中框四角 `[data-image-resize-handle]` 时接管拖拽，预览阶段不写入
 * 文档历史，松手提交一次 `updateImage`，按 Esc 或手势取消时恢复原尺寸。
 */

import { useEffect } from 'react';
import { IMAGE_METRICS } from '../../layout/constants';
import { useViewer } from '../viewer-context';
import { useLatest } from './use-latest';
import { subscribeCanvasGestureCancel } from './canvas-gestures';

type Corner = 'nw' | 'ne' | 'sw' | 'se';

const MIN_RESIZE = 24;

export function computeResizedImageSize(
  originWidth: number,
  originHeight: number,
  dx: number,
  dy: number,
  corner: Corner,
): { width: number; height: number } {
  const safeW = Math.max(MIN_RESIZE, originWidth);
  const safeH = Math.max(MIN_RESIZE, originHeight);
  const ratio = safeW / safeH;
  const signX = corner === 'ne' || corner === 'se' ? 1 : -1;
  const signY = corner === 'sw' || corner === 'se' ? 1 : -1;
  const deltaX = dx * signX;
  const deltaY = dy * signY;

  const scaleByX = (safeW + deltaX) / safeW;
  const scaleByY = (safeH + deltaY) / safeH;
  const rawScale = Math.abs(deltaX / safeW) >= Math.abs(deltaY / safeH) ? scaleByX : scaleByY;

  const minScale = Math.max(MIN_RESIZE / safeW, MIN_RESIZE / safeH);
  const maxScale = Math.min(IMAGE_METRICS.maxWidth / safeW, IMAGE_METRICS.maxHeight / safeH);
  const clampedScale = Math.min(Math.max(rawScale, minScale), Math.max(minScale, maxScale));

  const width = Math.round(safeW * clampedScale * 2) / 2;
  const height = Math.round((width / ratio) * 2) / 2;
  return {
    width: Math.min(IMAGE_METRICS.maxWidth, Math.max(MIN_RESIZE, width)),
    height: Math.min(IMAGE_METRICS.maxHeight, Math.max(MIN_RESIZE, height)),
  };
}

export function ImageResizePlugin() {
  const { svgRef, readOnly } = useViewer();
  const latest = useLatest(useViewer());

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || readOnly) return undefined;

    let session: {
      pointerId: number;
      topicId: string;
      corner: Corner;
      startWorld: { x: number; y: number };
      originWidth: number;
      originHeight: number;
      next: { width: number; height: number } | null;
    } | null = null;

    const cancel = () => {
      if (!session) return;
      const old = session;
      session = null;
      latest.current.previewImageResize(null);
      if (svg.hasPointerCapture(old.pointerId)) svg.releasePointerCapture(old.pointerId);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || session) return;
      const target = (event.target as Element | null)?.closest('[data-image-resize-handle]');
      if (!target) return;
      const corner = target.getAttribute('data-image-resize-handle') as Corner | null;
      const topicId = target.getAttribute('data-image-resize-topic');
      if (!corner || !topicId) return;
      const size = latest.current.layout.sizes.get(topicId)?.image;
      if (!size) return;

      event.preventDefault();
      event.stopPropagation();
      session = {
        pointerId: event.pointerId,
        topicId,
        corner,
        startWorld: latest.current.toWorld(event.clientX, event.clientY),
        originWidth: size.width,
        originHeight: size.height,
        next: null,
      };
      try { svg.setPointerCapture(event.pointerId); } catch { /* 指针不可捕获时忽略 */ }
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!session || event.pointerId !== session.pointerId) return;
      event.preventDefault();
      event.stopPropagation();
      const world = latest.current.toWorld(event.clientX, event.clientY);
      const next = computeResizedImageSize(
        session.originWidth,
        session.originHeight,
        world.x - session.startWorld.x,
        world.y - session.startWorld.y,
        session.corner,
      );
      session.next = next;
      latest.current.previewImageResize({ id: session.topicId, ...next });
    };

    const onPointerUp = (event: PointerEvent) => {
      if (!session || event.pointerId !== session.pointerId) return;
      event.preventDefault();
      event.stopPropagation();
      const old = session;
      session = null;
      if (svg.hasPointerCapture(old.pointerId)) svg.releasePointerCapture(old.pointerId);
      latest.current.previewImageResize(null);
      if (old.next && (old.next.width !== old.originWidth || old.next.height !== old.originHeight)) {
        latest.current.updateImage(old.topicId, { width: Math.round(old.next.width), height: Math.round(old.next.height) });
      }
    };

    const onCancel = (event: PointerEvent) => {
      if (session?.pointerId === event.pointerId) cancel();
    };
    const onLostCapture = (event: PointerEvent) => {
      if (session?.pointerId === event.pointerId && !svg.hasPointerCapture(event.pointerId)) cancel();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (session && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        cancel();
      }
    };
    const unsubscribe = subscribeCanvasGestureCancel(svg, cancel);

    svg.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('pointercancel', onCancel, true);
    svg.addEventListener('lostpointercapture', onLostCapture);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      cancel();
      unsubscribe();
      svg.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
      svg.removeEventListener('lostpointercapture', onLostCapture);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [svgRef, readOnly, latest]);

  return null;
}
