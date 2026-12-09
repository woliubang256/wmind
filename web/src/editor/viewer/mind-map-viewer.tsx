/**
 * `MindMapViewer`：几何 + 样式 → SVG。
 *
 * 这个组件**不含任何交互逻辑**。平移缩放、选中、编辑、拖拽全部是插件
 * （见 viewer-types.ts）。只读分享页只要不传那些插件，页面上就不存在
 * 编辑能力——不是藏起来，是根本没有。
 *
 * 分层顺序（从下到上）：
 *
 *   边界 → 父子连线 → 关系线 → 概要 → 主题 → 插件 overlay
 *
 * 边界在最下是因为它是一块底色；关系线在父子连线之上是因为它通常是
 * 跨分支的细线，被密集的分支线盖住就看不见了。概要在主题之前、关系线之后：
 * 概要节点在范围外侧避让主题，但它的括号横臂会伸进
 * 兄弟节点之间的空隙，画在主题之前才不会被节点挡住起点。
 */

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon, type IconName } from '@/components/ui/icon';
import { cn } from '@/lib/utils';
import { alignLayoutToAnchor, layoutMindmap, type ImageResizeDraft } from '../layout/mindmap';
import { NODE_METRICS } from '../layout/constants';
import { layoutAnnotations, type AnnotationLayout } from '../layout/annotations';
import type { LayoutResult, NodeBox, Rect } from '../layout/types';
import type { ComputedStyle, Sheet, Theme, RelationshipRouting, TopicImagePosition, TopicPosition } from '../model/types';
import { walkSheet } from '../model/traverse';
import { fontStack } from '../theme/fonts';
import { ViewerContext } from './viewer-context';
import type { CommitTitleOptions, ViewerContextValue, ViewerPlugin, Viewport } from './viewer-types';
import { EdgesLayer, TopicsLayer } from './layers';
import { BoundariesLayer, RelationshipsLayer, SummariesLayer } from './decorations';
import { CULL_THRESHOLD } from './cull';
import { RelationshipEditor } from './relationship-editor';
import { topicContentGeometry } from '../layout/topic-content';
import { shouldSuppressCanvasClick } from './plugins/canvas-gestures';

const EMPTY_SELECTION: ReadonlySet<string> = new Set();

export interface MindMapViewerProps {
  sheet: Sheet;
  theme: Theme;
  /** 已经算好的布局；不传则内部按 `mindmap` 结构计算。 */
  layout?: LayoutResult;
  plugins?: ViewerPlugin[];
  readOnly?: boolean;
  /** 宿主接管内容点击时才提供键盘入口，导出/独立查看器不生成无效按钮。 */
  contentInteractive?: boolean;
  selection?: ReadonlySet<string>;
  editingId?: string | null;
  /**
   * 当前选中的附属结构 id（概要 / 边界 / 关系线）。
   *
   * 表达结构面板中活动的条目；概要也可独立进入 selection 并参与连线。
   * 树操作仍然只接受真实 Topic id。
   */
  selectedAnnotationId?: string | null;
  onSelectionChange?(ids: string[]): void;
  onToggleCollapse?(id: string): void;
  onBeginEdit?(id: string): void;
  onCommitTitle?(id: string, title: string, options?: CommitTitleOptions): void;
  onSelectRelationship?(id: string): void;
  onSelectBoundary?(id: string): void;
  onCommitRelationshipRouting?(id: string, routing: RelationshipRouting, curve: boolean): void;
  onCommitRelationshipTitle?(id: string, title: string | null, restoreFocus: boolean): void;
  onCancelEdit?(): void;
  onMoveTopics?(ids: string[], parentId: string, index?: number): void;
  onDetachTopics?(ids: string[], position?: TopicPosition): void;
  onAddFloatingTopic?(position: TopicPosition): void;
  onMoveFloatingTopics?(updates: { id: string; position: TopicPosition }[]): void;
  /** 当前被选中的图片所属主题 id（仅编辑态）。 */
  selectedImageId?: string | null;
  onSelectImage?(id: string | null): void;
  onPreviewImage?(image: { topicId: string; src: string; title: string }): void;
  onUpdateImage?(id: string, patch: { position?: TopicImagePosition; width?: number; height?: number }): void;
  onReplaceImage?(id: string): void;
  onRemoveImage?(id: string): void;
  /** 画布搜索命中 id 集合与当前聚焦 id（纯临时高亮层，不进文档与导出）。 */
  searchMatchIds?: ReadonlySet<string>;
  activeSearchMatchId?: string | null;
  /** 受控视口。传了它就由外部持有，内部不再维护状态。 */
  viewport?: Viewport;
  initialViewport?: Viewport;
  onViewportChange?(viewport: Viewport): void;
  className?: string;
  ariaLabel?: string;
}

export function MindMapViewer({
  sheet,
  theme,
  layout: providedLayout,
  plugins,
  readOnly = false,
  contentInteractive = false,
  selection = EMPTY_SELECTION,
  editingId = null,
  selectedAnnotationId = null,
  onSelectionChange,
  onToggleCollapse,
  onBeginEdit,
  onCommitTitle,
  onSelectRelationship,
  onSelectBoundary,
  onCommitRelationshipTitle,
  onCommitRelationshipRouting,
  onCancelEdit,
  onMoveTopics,
  onDetachTopics,
  onAddFloatingTopic,
  onMoveFloatingTopics,
  selectedImageId = null,
  onSelectImage,
  onPreviewImage,
  onUpdateImage,
  onReplaceImage,
  onRemoveImage,
  searchMatchIds,
  activeSearchMatchId = null,
  viewport: controlledViewport,
  initialViewport,
  onViewportChange,
  className,
  ariaLabel,
}: MindMapViewerProps) {
  const { t } = useTranslation();
  const [routingDraft, setRoutingDraft] = useState<{ id: string; routing: RelationshipRouting; curve: boolean } | null>(null);
  useEffect(() => setRoutingDraft(null), [sheet, readOnly]);
  const [editingRelationshipId, setEditingRelationshipId] = useState<string | null>(null);
  useEffect(() => setEditingRelationshipId(null), [sheet.id, readOnly]);
  const [editingDraft, setEditingDraft] = useState<{ id: string; title: string } | null>(null);
  useEffect(() => {
    setEditingDraft((current) => (editingId && current?.id === editingId ? current : null));
  }, [editingId, sheet.id, readOnly]);
  const [resizingImage, setResizingImage] = useState<ImageResizeDraft | null>(null);
  useEffect(() => {
    setResizingImage(null);
  }, [sheet.id, readOnly, selectedImageId]);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [innerViewport, setInnerViewport] = useState<Viewport>(
    initialViewport ?? { x: 0, y: 0, zoom: 1 },
  );

  // 受控 / 非受控两用：工具栏要「缩放到适应」就必须能读能写视口，
  // 所以页面可以接管；分享页不需要工具栏，就不传，内部自己管。
  const viewport = controlledViewport ?? innerViewport;
  // Consecutive pointer events can arrive before React renders their parent update.
  // Accumulate against the last applied viewport, while accepting explicit host changes.
  const viewportState = useRef({ rendered: viewport, current: viewport, sheetId: sheet.id });
  if (viewportState.current.rendered !== viewport || viewportState.current.sheetId !== sheet.id) {
    viewportState.current = { rendered: viewport, current: viewport, sheetId: sheet.id };
  }

  const setViewport = useCallback<ViewerContextValue['setViewport']>(
    (next) => {
      const value = typeof next === 'function' ? next(viewportState.current.current) : next;
      viewportState.current.current = value;
      if (!controlledViewport) setInnerViewport(value);
      onViewportChange?.(value);
    },
    [controlledViewport, onViewportChange],
  );

  const baseLayout = useMemo(
    () => providedLayout ?? layoutMindmap({ sheet, theme }),
    [providedLayout, sheet, theme],
  );

  const editingOriginalTitle = useMemo(
    () => (editingId ? findTitle(sheet, editingId) : ''),
    [sheet, editingId],
  );

  const activeDraftTitle = editingId && editingDraft?.id === editingId ? editingDraft.title : editingOriginalTitle;
  const isEditingTopic = !readOnly && editingId !== null && baseLayout.boxes.has(editingId);
  const baseEditingSize = isEditingTopic && editingId ? baseLayout.sizes.get(editingId) : undefined;
  const needsDraftLayout = isEditingTopic && (
    activeDraftTitle !== editingOriginalTitle
    || (baseEditingSize !== undefined && baseEditingSize.lines.length === 0)
  );

  const activeResizingImage = !readOnly && resizingImage && baseLayout.boxes.has(resizingImage.id) ? resizingImage : undefined;

  const layout = useMemo(() => {
    if (!needsDraftLayout && !activeResizingImage) return baseLayout;
    const draftLayout = layoutMindmap({
      sheet,
      theme,
      ...(needsDraftLayout && editingId ? { editingTopic: { id: editingId, title: activeDraftTitle } } : {}),
      ...(activeResizingImage ? { imageOverride: activeResizingImage } : {}),
    });
    return alignLayoutToAnchor(draftLayout, baseLayout, sheet.rootTopic.id);
  }, [needsDraftLayout, activeResizingImage, editingId, sheet, theme, activeDraftTitle, baseLayout]);

  const effectiveTheme = sheet.themeOverride ?? theme;

  /*
    附属结构（概要 / 边界 / 关系线）的几何。

    依赖 layout 与 effectiveTheme：主题换了配色，边界与概要的颜色跟着变，
    但位置不变——重算一次是 O(附属结构数量)，与节点数无关。
  */
  const annotations = useMemo(
    () => layoutAnnotations(routingDraft ? { ...sheet, relationships: sheet.relationships.map((item) => item.id === routingDraft.id
      ? { ...item, routing: routingDraft.routing, style: routingDraft.curve ? { ...item.style, lineStyle: 'curve' } : item.style } : item) } : sheet, layout, effectiveTheme),
    [sheet, layout, effectiveTheme, routingDraft],
  );

  /*
    读屏标签用的 `id → 原始标题` 表。

    必须用原始标题而不是 `layout.sizes` 里的 `lines`：后者是按盒子宽度折过行
    的，拿它当 `aria-label` 会读出「分支\nA」——读屏把换行当停顿，名字听起来
    像两截。这张表只在 `sheet` 变化时重建，一次 O(n) 遍历。
  */
  const titles = useMemo(() => {
    const map = new Map<string, string>();
    walkSheet(sheet, (topic) => {
      map.set(topic.id, topic.title);
    });
    return map;
  }, [sheet]);

  /*
    视口裁剪用的容器尺寸。

    必须用 ResizeObserver 量一次存进 state，而不是渲染时读
    `getBoundingClientRect()`：后者在渲染期读布局会让 React 报「render 期间读
    布局属性」的告警，而且量到的还是上一帧的尺寸。只在尺寸变化时更新，
    平移缩放不会触发这里。
  */
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = svgRef.current;
    if (!element) return undefined;
    const apply = (width: number, height: number) => {
      setCanvasSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }));
    };
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) apply(rect.width, rect.height);
    });
    observer.observe(element);
    const rect = element.getBoundingClientRect();
    apply(rect.width, rect.height);
    return () => observer.disconnect();
  }, []);

  const toWorld = useCallback<ViewerContextValue['toWorld']>(
    (clientX, clientY) => {
      const rect = svgRef.current?.getBoundingClientRect();
      const left = rect?.left ?? 0;
      const top = rect?.top ?? 0;
      return {
        x: (clientX - left - viewport.x) / viewport.zoom,
        y: (clientY - top - viewport.y) / viewport.zoom,
      };
    },
    [viewport],
  );

  const visibleBounds = useCallback(() => {
    const rect = svgRef.current?.getBoundingClientRect();
    const width = rect?.width ?? 0;
    const height = rect?.height ?? 0;
    return {
      x: -viewport.x / viewport.zoom,
      y: -viewport.y / viewport.zoom,
      width: width / viewport.zoom,
      height: height / viewport.zoom,
    };
  }, [viewport]);

  const setSelection = useCallback(
    (ids: string[]) => onSelectionChange?.(ids),
    [onSelectionChange],
  );

  const toggleSelection = useCallback(
    (id: string) => {
      const next = new Set(selection);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      onSelectionChange?.([...next]);
    },
    [selection, onSelectionChange],
  );

  const toggleCollapse = useCallback(
    (id: string) => onToggleCollapse?.(id),
    [onToggleCollapse],
  );

  const beginEdit = useCallback(
    (id: string) => { setEditingRelationshipId(null); onBeginEdit?.(id); },
    [onBeginEdit],
  );

  const cancelEdit = useCallback(() => onCancelEdit?.(), [onCancelEdit]);
  const commitTitle = useCallback(
    (id: string, title: string, options?: CommitTitleOptions) =>
      onCommitTitle?.(id, title, options),
    [onCommitTitle],
  );

  const selectBoundary = useCallback((id: string) => {
    if (!readOnly) onSelectBoundary?.(id);
  }, [readOnly, onSelectBoundary]);
  const selectRelationship = useCallback((id: string) => {
    if (!readOnly) onSelectRelationship?.(id);
  }, [readOnly, onSelectRelationship]);
  const beginRelationshipEdit = useCallback((id: string) => {
    if (readOnly) return;
    onSelectRelationship?.(id);
    setEditingRelationshipId(id);
  }, [readOnly, onSelectRelationship]);

  const previewRelationshipRouting = useCallback((id: string, routing: RelationshipRouting | null, curve = false) => {
    setRoutingDraft(routing ? { id, routing, curve } : null);
  }, []);
  const commitRelationshipRouting = useCallback((id: string, routing: RelationshipRouting, curve = false) => {
    setRoutingDraft(null);
    if (!readOnly) onCommitRelationshipRouting?.(id, routing, curve);
  }, [readOnly, onCommitRelationshipRouting]);

  const moveTopics = useCallback(
    (ids: string[], parentId: string, index?: number) => onMoveTopics?.(ids, parentId, index),
    [onMoveTopics],
  );

  const detachTopics = useCallback(
    (ids: string[], position?: TopicPosition) => onDetachTopics?.(ids, position),
    [onDetachTopics],
  );

  const addFloatingTopic = useCallback(
    (position: TopicPosition) => { if (!readOnly) onAddFloatingTopic?.(position); },
    [readOnly, onAddFloatingTopic],
  );

  const moveFloatingTopics = useCallback(
    (updates: { id: string; position: TopicPosition }[]) => { if (!readOnly) onMoveFloatingTopics?.(updates); },
    [readOnly, onMoveFloatingTopics],
  );

  const selectImage = useCallback(
    (id: string | null) => { if (!readOnly) onSelectImage?.(id); },
    [readOnly, onSelectImage],
  );

  const previewImage = useCallback(
    (id: string) => {
      if (!onPreviewImage) return;
      const image = layout.sizes.get(id)?.image;
      if (!image?.src) return;
      onPreviewImage({ topicId: id, src: image.src, title: titles.get(id) ?? '' });
    },
    [onPreviewImage, layout, titles],
  );

  const previewImageResize = useCallback(
    (draft: ImageResizeDraft | null) => { if (!readOnly) setResizingImage(draft); },
    [readOnly],
  );

  const updateImage = useCallback(
    (id: string, patch: { position?: TopicImagePosition; width?: number; height?: number }) => {
      if (!readOnly) onUpdateImage?.(id, patch);
    },
    [readOnly, onUpdateImage],
  );

  // 只读查看器不挂编辑插件；若宿主提供图片预览，仅支持点击图片放大查看。
  const previewImageRef = useRef(previewImage);
  previewImageRef.current = previewImage;
  useEffect(() => {
    if (!readOnly || !onPreviewImage) return undefined;
    const svg = svgRef.current;
    if (!svg) return undefined;
    const onClick = (event: MouseEvent) => {
      if (shouldSuppressCanvasClick(event)) return;
      const hit = (event.target as Element | null)?.closest('[data-topic-image]');
      const id = hit?.getAttribute('data-topic-image');
      if (!id) return;
      event.preventDefault();
      event.stopPropagation();
      previewImageRef.current(id);
    };
    svg.addEventListener('click', onClick);
    return () => svg.removeEventListener('click', onClick);
  }, [readOnly, onPreviewImage]);

  const context = useMemo<ViewerContextValue>(
    () => ({
      layout,
      sheet,
      theme: effectiveTheme,
      svgRef,
      viewport,
      setViewport,
      toWorld,
      visibleBounds,
      readOnly,
      selection,
      setSelection,
      toggleSelection,
      toggleCollapse,
      editingId,
      beginEdit,
      cancelEdit,
      commitTitle,
      annotations,
      selectedAnnotationId,
      previewRelationshipRouting,
      commitRelationshipRouting,
      selectRelationship,
      selectBoundary,
      beginRelationshipEdit,
      moveTopics,
      detachTopics,
      addFloatingTopic,
      moveFloatingTopics,
      selectedImageId: readOnly ? null : selectedImageId,
      selectImage,
      previewImage,
      previewImageResize,
      updateImage,
    }),
    [
      layout,
      sheet,
      effectiveTheme,
      viewport,
      setViewport,
      toWorld,
      visibleBounds,
      readOnly,
      selection,
      setSelection,
      toggleSelection,
      toggleCollapse,
      editingId,
      beginEdit,
      cancelEdit,
      commitTitle,
      annotations,
      selectedAnnotationId,
      previewRelationshipRouting,
      commitRelationshipRouting,
      selectRelationship,
      selectBoundary,
      beginRelationshipEdit,
      moveTopics,
      detachTopics,
      addFloatingTopic,
      moveFloatingTopics,
      selectedImageId,
      selectImage,
      previewImage,
      previewImageResize,
      updateImage,
    ],
  );

  const editingBox = editingId ? layout.boxes.get(editingId) : undefined;
  const editingStyle = editingId ? layout.styles.get(editingId) : undefined;
  const editingSize = editingId ? layout.sizes.get(editingId) : undefined;
  const editingSummary = annotations.summaries.find((item) => item.id === editingId);
  const editingRelationship = annotations.relationships.find((item) => item.id === editingRelationshipId);
  const activeImageId = !readOnly && !editingId && !resizingImage ? selectedImageId : null;
  const activeImageBox = activeImageId ? layout.boxes.get(activeImageId) : undefined;
  const activeImageStyle = activeImageId ? layout.styles.get(activeImageId) : undefined;
  const activeImageSize = activeImageId ? layout.sizes.get(activeImageId) : undefined;
  const activeImage = activeImageBox && activeImageStyle && activeImageSize?.image
    ? (() => {
        const geometry = topicContentGeometry(
          activeImageBox,
          activeImageStyle,
          activeImageSize.lines,
          activeImageSize.image,
          activeImageSize.markers,
          activeImageSize.details,
          activeImageSize.baselineOffset,
        );
        return {
          topicId: activeImageBox.id,
          image: activeImageSize.image,
          rect: { x: geometry.imageX, y: geometry.imageY, width: activeImageSize.image.width, height: activeImageSize.image.height },
        };
      })()
    : null;

  /*
    裁剪矩形（世界坐标）。`null` 表示不裁剪：小图不裁剪更快（多一次全量遍历
    反而亏），导出也不该裁剪。
  */
  const cullRect = useMemo<Rect | null>(() => {
    if (layout.boxes.size <= CULL_THRESHOLD) return null;
    if (canvasSize.width <= 0 || canvasSize.height <= 0) return null;
    return {
      x: -viewport.x / viewport.zoom,
      y: -viewport.y / viewport.zoom,
      width: canvasSize.width / viewport.zoom,
      height: canvasSize.height / viewport.zoom,
    };
  }, [layout.boxes.size, canvasSize, viewport]);

  /*
    选中的与被编辑的节点永远渲染，哪怕在视口外：`aria-activedescendant` 指向
    一个不存在的 id 时读屏会静默失声，而且键盘把选区移出视口之后，元素一旦被
    裁掉就再没有任何痕迹。
  */
  const keep = useMemo<ReadonlySet<string>>(() => {
    if (selection.size === 0 && editingId === null && (!searchMatchIds || searchMatchIds.size === 0)) {
      return EMPTY_SELECTION;
    }
    const set = new Set(selection);
    if (editingId !== null) set.add(editingId);
    if (searchMatchIds) {
      for (const id of searchMatchIds) set.add(id);
    }
    return set;
  }, [selection, editingId, searchMatchIds]);

  const contentLabels = useMemo(() => ({ todo: t('editor.content.todo'), note: t('editor.content.note'), link: t('editor.content.link'), more: t('editor.content.more') }), [t]);
  // 编辑树已有独立键盘导航；只读宿主必须真正接上插件与回调才生成可聚焦按钮。
  const collapseInteractive = readOnly && Boolean(onToggleCollapse && plugins?.some((plugin) => plugin.key === 'collapse' && plugin.Overlay));
  const imageInteractive = !readOnly ? Boolean(onSelectImage || onPreviewImage) : Boolean(onPreviewImage);
  const readOnlyInteractive = collapseInteractive || contentInteractive;
  return (
    <ViewerContext.Provider value={context}>
      <div
        className={cn('relative h-full w-full overflow-hidden', className)}
        style={{ backgroundColor: effectiveTheme.palette.backgroundColor }}
      >
        <svg
          ref={svgRef}
          className="block h-full w-full touch-none select-none"
          /*
            静态只读态是 img；含交互按钮时用 group，避免 img 吞掉子控件。
            编辑态：`role="none"`——树的角色由外层那个可聚焦容器声明（见
            editor-page），这里让出角色，避免 SVG 默认的 `graphics-document`
            在树与 treeitem 之间插进一个没有意义的中间节点。子元素的
            `treeitem` 不受影响：`role="none"` 只移除元素自身。
          */
          role={readOnly ? readOnlyInteractive ? 'group' : 'img' : 'none'}
          aria-label={readOnly ? (ariaLabel ?? sheet.title) : undefined}
          data-read-only={readOnly ? 'true' : 'false'}
        >
          <g
            className="viewport"
            transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`}
          >
            <BoundariesLayer annotations={annotations} selectedId={selectedAnnotationId} interactive={!readOnly && Boolean(onSelectBoundary)} interactiveLabel={t('editor.annotation.boundary')} />

            <EdgesLayer edges={layout.edges} cullRect={cullRect} />

            <RelationshipsLayer annotations={annotations} selectedId={selectedAnnotationId} interactive={!readOnly && Boolean(onSelectRelationship)} interactiveLabel={t('editor.annotation.relationship')} />

            <SummariesLayer annotations={annotations} selectedId={selectedAnnotationId} selection={selection} interactive={!readOnly} interactiveLabel={t('editor.annotation.summary')} />

            <TopicsLayer
              layout={layout}
              loadingImages
              selection={selection}
              editingId={editingId}
              titles={titles}
              treeItems={!readOnly}
              contentReadOnly={readOnly}
              contentInteractive={contentInteractive}
              contentLabels={contentLabels}
              imageInteractive={imageInteractive}
              selectedImageId={readOnly ? null : selectedImageId}
              collapseInteractive={collapseInteractive}
              collapseLabel={t('editor.collapse')}
              cullRect={cullRect}
              keep={keep}
            />

            {searchMatchIds && searchMatchIds.size > 0 ? (
              <SearchHighlightsLayer
                layout={layout}
                annotations={annotations}
                matchIds={searchMatchIds}
                activeId={activeSearchMatchId}
              />
            ) : null}

            <g className="layer-overlay">
              {(plugins ?? []).map((plugin) =>
                plugin.Overlay ? <plugin.Overlay key={plugin.key} /> : null,
              )}
            </g>
          </g>
        </svg>

        {!readOnly && editingRelationship && onCommitRelationshipTitle ? (
          <RelationshipEditor key={editingRelationship.id} title={editingRelationship.title} label={editingRelationship.label} viewport={viewport}
            onFinish={(value, restoreFocus) => {
              onCommitRelationshipTitle(editingRelationship.id, value, restoreFocus);
              setEditingRelationshipId(null);
            }} />
        ) : null}

        {!readOnly && editingSummary && onCommitTitle ? <RelationshipEditor key={editingSummary.id} title={editingSummary.title} accessibleLabel={t('editor.annotation.summaryTitle')}
          label={{ x: editingSummary.rect.x + editingSummary.rect.width / 2, y: editingSummary.rect.y + editingSummary.rect.height / 2 }} viewport={viewport}
          onFinish={(value, restoreFocus) => { if (value !== null) onCommitTitle(editingSummary.id, value, { restoreFocus }); else cancelEdit(); }} /> : null}

        {!readOnly && activeImage ? (
          <ImageToolbar
            topicId={activeImage.topicId}
            position={activeImage.image.position ?? 'bottom'}
            imageRect={activeImage.rect}
            viewport={viewport}
            canvasSize={canvasSize}
            onPosition={(pos) => onUpdateImage?.(activeImage.topicId, { position: pos })}
            onPreview={() => previewImage(activeImage.topicId)}
            onReplace={onReplaceImage ? () => onReplaceImage(activeImage.topicId) : undefined}
            onRemove={onRemoveImage ? () => onRemoveImage(activeImage.topicId) : undefined}
          />
        ) : null}

        {!readOnly && editingBox && editingStyle && onCommitTitle ? (
          <EditingOverlay
            key={editingBox.id}
            box={editingBox}
            style={editingStyle}
            contentRect={editingSize ? topicContentGeometry(editingBox, editingStyle, editingSize.lines, editingSize.image, editingSize.markers, editingSize.details).textRect : undefined}
            viewport={viewport}
            initialValue={editingOriginalTitle}
            accessibleLabel={t('editor.editTopicTitle')}
            onDraftChange={(next) => setEditingDraft(next === null ? null : { id: editingBox.id, title: next })}
            onCommit={(value, options) => {
              setEditingDraft(null);
              commitTitle(editingBox.id, value, options);
            }}
            onCancel={() => {
              setEditingDraft(null);
              cancelEdit();
            }}
          />
        ) : null}
      </div>
    </ViewerContext.Provider>
  );
}

function SearchHighlightsLayer({
  layout,
  annotations,
  matchIds,
  activeId,
}: {
  layout: LayoutResult;
  annotations: AnnotationLayout;
  matchIds: ReadonlySet<string>;
  activeId: string | null;
}) {
  const rects: { id: string; rect: Rect; active: boolean }[] = [];
  for (const id of matchIds) {
    const box = layout.boxes.get(id);
    if (box) {
      rects.push({
        id,
        rect: { x: box.x, y: box.y, width: box.width, height: box.outerHeight ?? box.height },
        active: id === activeId,
      });
      continue;
    }
    const summary = annotations.summaries.find((item) => item.id === id);
    if (summary) {
      rects.push({ id, rect: summary.rect, active: id === activeId });
      continue;
    }
    const boundary = annotations.boundaries.find((item) => item.id === id);
    if (boundary) {
      rects.push({ id, rect: boundary.rect, active: id === activeId });
      continue;
    }
    const rel = annotations.relationships.find((item) => item.id === id);
    if (rel) {
      rects.push({
        id,
        rect: { x: rel.label.x - 60, y: rel.label.y - 14, width: 120, height: 28 },
        active: id === activeId,
      });
    }
  }
  if (rects.length === 0) return null;
  return (
    <g className="layer-search-highlights" pointerEvents="none">
      {rects.map(({ id, rect, active }) => (
        <rect
          key={id}
          data-search-highlight={id}
          data-search-active={active ? 'true' : undefined}
          x={rect.x - 4}
          y={rect.y - 4}
          width={rect.width + 8}
          height={rect.height + 8}
          rx={Math.min(12, rect.height / 2) + 4}
          fill={active ? '#F97316' : '#F59E0B'}
          fillOpacity={active ? 0.22 : 0.14}
          stroke={active ? '#EA580C' : '#F59E0B'}
          strokeWidth={active ? 2.5 : 1.5}
        />
      ))}
    </g>
  );
}

function findTitle(sheet: Sheet, id: string): string {
  const stack = [sheet.rootTopic, ...sheet.floatingTopics];
  while (stack.length > 0) {
    const topic = stack.pop();
    if (!topic) continue;
    if (topic.id === id) return topic.title;
    stack.push(...topic.children.attached, ...topic.children.detached);
  }
  return '';
}

interface EditingOverlayProps {
  box: NodeBox;
  style: ComputedStyle;
  contentRect?: Rect;
  viewport: Viewport;
  initialValue: string;
  accessibleLabel: string;
  onDraftChange(value: string | null): void;
  onCommit(value: string, options?: CommitTitleOptions): void;
  onCancel(): void;
}

/**
 * 编辑态原地透明输入框。
 *
 * 仍用绝对定位的 `<textarea>` 叠在 SVG 上，而不是 `<foreignObject>`：
 * Safari 对 `foreignObject` 里的表单控件有已知的焦点与输入法问题。
 *
 * 与早先白底蓝框不同：编辑态隐藏节点底层 SVG `<text>` 并沿节点轮廓画高亮框，
 * 输入框完全透明且随实时草稿布局对齐到 `textRect`，让文字直接落在原主题框内。
 */
function EditingOverlay({
  box,
  style,
  contentRect,
  viewport,
  initialValue,
  accessibleLabel,
  onDraftChange,
  onCommit,
  onCancel,
}: EditingOverlayProps) {
  const [value, setValue] = useState(initialValue);
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const settled = useRef(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.select();
  }, []);

  const settle = (commit: boolean, options?: CommitTitleOptions) => {
    if (settled.current) return;
    settled.current = true;
    onDraftChange(null);
    if (commit) onCommit(value, options);
    else onCancel();
  };

  const zoom = viewport.zoom;
  const lineHeight = Math.round(style.fontSize * NODE_METRICS.lineHeightRatio);
  const rect: Rect = contentRect ?? {
    x: box.x + NODE_METRICS.paddingX,
    y: box.y + Math.max(0, (box.height - lineHeight) / 2),
    width: Math.max(16, box.width - NODE_METRICS.paddingX * 2),
    height: lineHeight,
  };
  // 给 2~4px 水平容错（严格限制在节点左右内边距内），避免 Canvas 测量与 DOM 排版
  // 之间的亚像素误差让 textarea 提前一拍折行。
  const horizontalSlack = Math.min(4, NODE_METRICS.paddingX * zoom);
  const leftOffset = style.textAlign === 'center' ? horizontalSlack / 2 : style.textAlign === 'right' ? horizontalSlack : 0;
  const boxWidth = Math.max(16 * zoom, rect.width * zoom + horizontalSlack);
  const boxHeight = Math.max(lineHeight * zoom, rect.height * zoom);

  // 绝不将 width 设为 'auto'：textarea 默认 cols=20/rows=2 会把空标题撑成大框。
  // 宽度完全跟随实时布局，高度只在字体微差造成额外一行时向上兼容，避免末尾被裁。
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = `${boxHeight}px`;
    if (el.scrollHeight > boxHeight + 1) {
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [value, boxHeight, boxWidth, zoom]);

  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={accessibleLabel}
      data-topic-inline-editor=""
      value={value}
      onChange={(event) => {
        const next = event.target.value;
        setValue(next);
        onDraftChange(next);
      }}
      onBlur={() => settle(true)}
      onKeyDown={(event) => {
        // 候选确认/取消属于输入法，不能提前提交、创建子主题或退出编辑。
        if (event.nativeEvent.isComposing || event.keyCode === 229) {
          event.stopPropagation();
          return;
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          settle(false);
          return;
        }
        // Enter 提交、Shift+Enter 换行：与 XMind 一致，也与「主题内换行」的
        // 直觉一致——用户想换行时会按住 Shift。
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          event.stopPropagation();
          settle(true, { restoreFocus: true });
          return;
        }
        // Tab 在编辑态 = 「落字并在当前节点下新建子主题」。不吞掉的话
        // 浏览器会把焦点移走，输入框失焦又触发一次提交，等于白按。
        if (event.key === 'Tab') {
          event.preventDefault();
          event.stopPropagation();
          settle(true, { addChild: !event.shiftKey, restoreFocus: true });
        }
      }}
      spellCheck={false}
      className="absolute m-0 box-border resize-none overflow-hidden border-0 bg-transparent p-0 shadow-none outline-none"
      style={{
        left: viewport.x + rect.x * zoom - leftOffset,
        top: viewport.y + rect.y * zoom,
        width: boxWidth,
        height: boxHeight,
        fontFamily: fontStack(style.fontFamily),
        fontSize: style.fontSize * zoom,
        fontWeight: style.fontWeight,
        fontStyle: style.fontStyle,
        textDecoration: style.textDecoration,
        lineHeight: `${lineHeight * zoom}px`,
        textAlign: style.textAlign,
        color: style.textColor,
        caretColor: style.textColor,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        overflowWrap: 'anywhere',
      }}
    />
  );
}

interface ImageToolbarProps {
  topicId: string;
  position: TopicImagePosition;
  imageRect: Rect;
  viewport: Viewport;
  canvasSize: { width: number; height: number };
  onPosition(position: TopicImagePosition): void;
  onPreview(): void;
  onReplace?(): void;
  onRemove?(): void;
}

const IMAGE_POSITIONS: { value: TopicImagePosition; icon: IconName; labelKey: string }[] = [
  { value: 'top', icon: 'image-top', labelKey: 'editor.image.positionTop' },
  { value: 'bottom', icon: 'image-bottom', labelKey: 'editor.image.positionBottom' },
  { value: 'left', icon: 'image-left', labelKey: 'editor.image.positionLeft' },
  { value: 'right', icon: 'image-right', labelKey: 'editor.image.positionRight' },
];

/** 图片选中后的悬浮工具栏（参考知犀交互：四方向定位 + 预览 + 替换 + 删除）。 */
function ImageToolbar({
  topicId,
  position,
  imageRect,
  viewport,
  canvasSize,
  onPosition,
  onPreview,
  onReplace,
  onRemove,
}: ImageToolbarProps) {
  const { t } = useTranslation();
  const screenLeft = viewport.x + imageRect.x * viewport.zoom;
  const screenTop = viewport.y + imageRect.y * viewport.zoom;
  const screenWidth = imageRect.width * viewport.zoom;
  const screenHeight = imageRect.height * viewport.zoom;

  const toolbarHeight = 38;
  const gap = 10;
  const placeBelow = screenTop - toolbarHeight - gap < 8;
  const top = placeBelow ? screenTop + screenHeight + gap : screenTop - toolbarHeight - gap;
  const rawCenterX = screenLeft + screenWidth / 2;
  const halfWidth = 148;
  const centerX = canvasSize.width > halfWidth * 2 + 16
    ? Math.min(canvasSize.width - halfWidth - 8, Math.max(halfWidth + 8, rawCenterX))
    : rawCenterX;

  return (
    <div
      role="toolbar"
      aria-label={t('editor.image.toolbar')}
      data-topic-image-toolbar={topicId}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      className="absolute z-20 flex items-center gap-0.5 rounded-full border border-border/80 bg-popover px-1.5 py-1 text-popover-foreground shadow-lg"
      style={{
        left: centerX,
        top,
        transform: 'translateX(-50%)',
      }}
    >
      {IMAGE_POSITIONS.map((item) => {
        const active = position === item.value;
        const label = t(item.labelKey);
        return (
          <button
            key={item.value}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active}
            data-image-position={item.value}
            onClick={() => onPosition(item.value)}
            className={cn(
              'inline-flex size-7 items-center justify-center rounded-full transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring',
              active
                ? 'bg-primary/12 text-primary ring-1 ring-primary/50'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <Icon name={item.icon} className="size-4" />
          </button>
        );
      })}
      <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
      <button
        type="button"
        title={t('editor.image.preview')}
        aria-label={t('editor.image.preview')}
        data-image-action="preview"
        onClick={onPreview}
        className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon name="zoom-in" className="size-4" />
      </button>
      {onReplace ? (
        <button
          type="button"
          title={t('editor.image.replace')}
          aria-label={t('editor.image.replace')}
          data-image-action="replace"
          onClick={onReplace}
          className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon name="image" className="size-4" />
        </button>
      ) : null}
      {onRemove ? (
        <button
          type="button"
          title={t('editor.image.remove')}
          aria-label={t('editor.image.remove')}
          data-image-action="remove"
          onClick={onRemove}
          className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-destructive/10 hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon name="trash" className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
