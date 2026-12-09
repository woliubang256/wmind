import type { ComputedStyle } from '../model/types';
import type { ImageSize, MarkerLayout, NodeBox } from './types';
import type { TopicDetails } from './topic-details';
import { DETAIL_CONTROL_SIZE, DETAIL_CONTROL_SPACE } from './topic-details';
import { NODE_METRICS } from './constants';

/** 主行、图片、正文和外置标签共享几何；HTML 编辑框只覆盖标题区域。 */
export function topicContentGeometry(box: NodeBox, style: ComputedStyle, lines: readonly string[], image: ImageSize | null, markers?: MarkerLayout, details?: TopicDetails, baselineOffset = 0) {
  const lineHeight = Math.round(style.fontSize * NODE_METRICS.lineHeightRatio);
  const textHeight = lines.length * lineHeight;
  const prefix = markers?.inline ? markers.width + markers.gap : 0;
  const todoSpace = details?.todo !== undefined ? DETAIL_CONTROL_SPACE : 0;
  const entrySpace = details?.entry ? DETAIL_CONTROL_SPACE : 0;
  const showImage = image !== null && image.src !== '';
  const imagePosition = image?.position ?? 'bottom';
  const detailsHeight = details?.height ?? 0;

  // 纯图片节点（无文字行且无主行控件/标记）：图片在节点框内水平垂直居中。
  const imageOnly = showImage && lines.length === 0 && !markers && todoSpace === 0 && entrySpace === 0;
  if (imageOnly) {
    const contentHeight = image.height + detailsHeight;
    const top = box.y + (box.height - contentHeight) / 2;
    const imageX = box.x + (box.width - image.width) / 2;
    const imageY = top;
    const textWidth = Math.max(16, box.width - NODE_METRICS.paddingX * 2);
    const textRect = { x: box.x + NODE_METRICS.paddingX, y: top, width: textWidth, height: 0 };
    const textAnchor = style.textAlign === 'left' ? 'start' as const : style.textAlign === 'right' ? 'end' as const : 'middle' as const;
    const textX = textRect.x + (style.textAlign === 'left' ? 0 : style.textAlign === 'right' ? textRect.width : textRect.width / 2);
    return {
      detailsY: top + contentHeight - detailsHeight,
      textRect,
      textX,
      textAnchor,
      firstY: textRect.y + lineHeight / 2 + baselineOffset,
      todoRect: undefined,
      entryRect: undefined,
      imageX,
      imageY,
      markerRects: [],
    };
  }

  const textHeaderHeight = markers ? markers.inline ? Math.max(textHeight, markers.height) : markers.height + markers.gap + textHeight : textHeight;
  const headerHeight = Math.max(textHeaderHeight, todoSpace || entrySpace ? DETAIL_CONTROL_SIZE : 0);
  const sideBySide = showImage && (imagePosition === 'left' || imagePosition === 'right');

  const mainHeight = !showImage
    ? headerHeight
    : sideBySide
      ? Math.max(headerHeight, image.height)
      : headerHeight + NODE_METRICS.imageGap + image.height;
  const contentHeight = mainHeight + detailsHeight;
  const top = box.y + (box.height - contentHeight) / 2;

  const innerWidth = Math.max(16, box.width - NODE_METRICS.paddingX * 2);
  const alignX = (width: number) => style.textAlign === 'left' ? box.x + NODE_METRICS.paddingX
    : style.textAlign === 'right' ? box.x + box.width - NODE_METRICS.paddingX - width : box.x + (box.width - width) / 2;

  let rowWidth: number;
  let rowX: number;
  let headerTop: number;
  let imageX: number;
  let imageY: number;

  if (sideBySide) {
    const fallbackRowWidth = Math.max(16, innerWidth - image.width - NODE_METRICS.imageSideGap);
    rowWidth = details?.rowWidth || markers?.rowWidth || fallbackRowWidth;
    const combinedWidth = image.width + NODE_METRICS.imageSideGap + rowWidth;
    const blockX = box.x + (box.width - combinedWidth) / 2;
    headerTop = top + (mainHeight - headerHeight) / 2;
    imageY = top + (mainHeight - image.height) / 2;
    if (imagePosition === 'left') {
      imageX = blockX;
      rowX = blockX + image.width + NODE_METRICS.imageSideGap;
    } else {
      rowX = blockX;
      imageX = blockX + rowWidth + NODE_METRICS.imageSideGap;
    }
  } else {
    rowWidth = details?.rowWidth || markers?.rowWidth || innerWidth;
    rowX = alignX(rowWidth);
    imageX = box.x + (box.width - (image?.width ?? 0)) / 2;
    if (showImage && imagePosition === 'top') {
      imageY = top;
      headerTop = top + image.height + NODE_METRICS.imageGap;
    } else {
      headerTop = top;
      imageY = top + headerHeight + NODE_METRICS.imageGap;
    }
  }

  const textRect = {
    x: rowX + todoSpace + prefix,
    y: headerTop + (markers && !markers.inline ? markers.height + markers.gap : (headerHeight - textHeight) / 2),
    width: rowWidth - todoSpace - entrySpace - prefix,
    height: textHeight,
  };
  const textAnchor = style.textAlign === 'left' ? 'start' as const : style.textAlign === 'right' ? 'end' as const : 'middle' as const;
  const textX = textRect.x + (style.textAlign === 'left' ? 0 : style.textAlign === 'right' ? textRect.width : textRect.width / 2);
  const markerX = markers ? markers.inline ? rowX + todoSpace : rowX + todoSpace + (rowWidth - todoSpace - entrySpace - markers.width) / 2 : 0;
  const markerY = headerTop + (markers?.inline ? (headerHeight - markers.height) / 2 : 0);
  const controlY = textRect.y + (textHeight - DETAIL_CONTROL_SIZE) / 2;
  // firstY 是「字形基线」：行盒中心 + 基线偏移。不依赖 dominant-baseline，
  // 各引擎渲染一致（WebKit 对该属性支持不可靠）。
  return {
    detailsY: top + contentHeight - detailsHeight,
    textRect,
    textX,
    textAnchor,
    firstY: textRect.y + lineHeight / 2 + baselineOffset,
    todoRect: todoSpace ? { x: rowX, y: controlY, width: DETAIL_CONTROL_SIZE, height: DETAIL_CONTROL_SIZE } : undefined,
    entryRect: entrySpace ? { x: rowX + rowWidth - DETAIL_CONTROL_SIZE, y: controlY, width: DETAIL_CONTROL_SIZE, height: DETAIL_CONTROL_SIZE } : undefined,
    imageX,
    imageY,
    markerRects: markers?.items.map((marker, index) => ({
      marker,
      x: markerX + index % markers.columns * (markers.size + markers.gap),
      y: markerY + Math.floor(index / markers.columns) * (markers.size + markers.gap),
      size: markers.size,
    })) ?? [],
  };
}
