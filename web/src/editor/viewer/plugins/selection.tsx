/**
 * 选中插件（仅编辑器）。
 *
 * 用事件委托而不是给每个节点挂 handler：1000 个节点就是 1000 个监听器，
 * 而且每次布局变化都要重新绑定。委托到 `<svg>` 上只有一个监听器，
 * 靠 `data-topic-id` 反查目标——命中测试交给浏览器做，天然处理了
 * 形状、遮挡与缩放变换（docs/05 §4.6.1）。
 */

import { useEffect } from 'react';
import { useViewer } from '../viewer-context';
import { useLatest } from './use-latest';

export function SelectionPlugin() {
  const { svgRef } = useViewer();
  // 监听器只挂一次，值从 latest 读：否则本插件自己的 setSelection 会在
  // 事件分发途中触发重渲染，把后续插件的监听器拆掉（见 use-latest.ts）。
  const latest = useLatest(useViewer());

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return undefined;

    const onPointerDown = (event: PointerEvent) => {
      // 只处理主键。中键是平移，右键留给上下文菜单。
      if (event.button !== 0) return;
      const target = event.target as Element | null;
      if (!target) return;
      // 折叠按钮与图片缩放手柄自己处理交互，避免误清选区。
      if (target.closest('[data-collapse-toggle], [data-image-resize-handle]')) return;

      const boundary = target.closest('[data-boundary-id][role="button"]');
      if (boundary) {
        const id = boundary.getAttribute('data-boundary-id');
        latest.current.selectImage(null);
        if (id) latest.current.selectBoundary(id);
        return;
      }
      const { selection, setSelection, toggleSelection, selectImage } = latest.current;

      const imageHit = target.closest('[data-topic-image]');
      const imageTopicId = imageHit?.getAttribute('data-topic-image') ?? null;

      const node = target.closest('[data-topic-id], [data-summary-id]');
      if (node) {
        const id = node.getAttribute('data-topic-id') ?? node.getAttribute('data-summary-id');
        if (!id) return;
        if (event.shiftKey || event.metaKey || event.ctrlKey) {
          selectImage(null);
          toggleSelection(id);
        } else if (imageTopicId && imageTopicId === id) {
          // 点击图片：激活该节点并同时选中图片，弹出图片工具栏。
          if (selection.size !== 1 || !selection.has(id)) setSelection([id]);
          selectImage(id);
        } else {
          selectImage(null);
          // 点在**已选中**的节点上且没有修饰键时保持选区不动。
          // 多选之后要能把这一组一起拖走，而 pointerdown 就把选区收敛成一个
          // 的话，拖拽插件拿到的永远只有一个节点。收敛由拖拽插件在
          // 「没越过阈值 = 一次点击」时做。
          if (!selection.has(id) || node.hasAttribute('data-summary-id')) setSelection([id]);
        }
        return;
      }

      // 点空白清空选中。放在 pointerdown 而不是 click：
      // 框选也从这个事件开始，两者共用同一起点。
      selectImage(null);
      setSelection([]);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (!['Enter', ' '].includes(event.key) || event.isComposing) return;
      const node = (event.target as Element | null)?.closest('[data-boundary-id][role="button"]');
      const id = node?.getAttribute('data-boundary-id');
      if (!id) return;
      event.preventDefault(); event.stopPropagation(); latest.current.selectBoundary(id);
    };
    svg.addEventListener('keydown', onKeyDown);
    svg.addEventListener('pointerdown', onPointerDown);
    return () => { svg.removeEventListener('pointerdown', onPointerDown); svg.removeEventListener('keydown', onKeyDown); };
  }, [svgRef, latest]);

  return null;
}
