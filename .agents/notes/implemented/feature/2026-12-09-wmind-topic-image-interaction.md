# Agent Note: 纯图片节点居中、图片选中工具栏与放大预览

Status: implemented

## Problem

原有主题图片存在三处体验缺口：

1. 节点仅有图片而无标题文字时，测量与几何仍强制为标题保留一整行高度与 `imageGap`，图片偏在下方且上方多出一大块空白。
2. 图片仅固定在标题下方，无法调整到顶部 / 左侧 / 右侧，也不能直接在画布上调整显示尺寸。
3. 节点图片设置了 `pointerEvents="none"`，用户导入截图或细图后无法在画布或只读查看器中点击放大预览。

## Decision

### 1. 纯图片节点居中与四方向图片布局

- `TopicImage` 与 `ImageSize` 新增可选字段 `position?: 'top' | 'bottom' | 'left' | 'right'`，缺省与历史文档保持 `'bottom'` 语义不变；`parseDocument` 按白名单校验。
- `measureTopic` 与 `topicContentGeometry` 共用纯图片判定：存在有效图片、标题为空、无 markers、无待办/备注/链接主行控件且未处于文字编辑态（`forceTitleRow` 为假）时，`lines` 为空数组，不再预留标题行与 `imageGap`，节点采用四周等宽留白（`paddingX`），图片水平垂直居中。
- 纯图片节点进入文字编辑态时，由 `layoutMindmap({ editingTopic })` 传入 `forceTitleRow: true` 临时展开标题输入行，留空退出后自动恢复纯图片居中；导出时 `paintedRuns` 天然跳过空 `lines`，避免缺字检测误报。
- 有文字或主行控件时，按 `top / bottom / left / right` 计算图片与主行的共享几何：`left / right` 为水平并排且垂直居中，`top / bottom` 为垂直堆叠；文字编辑框 `textRect`、markers、details 与导出 SVG/PNG/PDF 全部复用同一套几何。

### 2. 图片选中态、悬浮工具栏、四角等比缩放与双击放大预览

- `<LoadingSvgImage>` 保持与静态导出完全一致的几何与属性；非静态导出且开启交互时，在图片上方叠一层透明命中 `<rect data-topic-image>`，不破坏导出的 `<image>` 属性一致性。
- 编辑态交互（仅挂在 `EDITOR_PLUGINS`）：
  - 单击图片激活所属主题并同时选中图片，图片外显示浅蓝边框与四个角缩放手柄，正上方弹出悬浮工具栏（顶部/底部/左侧/右侧定位、放大预览、替换图片、删除图片）。
  - 双击图片打开大图 Lightbox 预览，不进入文字编辑；按 `F2`、首键打字或双击节点非图片区域仍进入原地文字编辑。
  - 拖拽四角控制柄通过 `ImageResizePlugin` 实时等比预览缩放（锚定中心主题不抖动），松手提交一次 `updateContentCommand`，按 `Esc` 取消恢复；拖拽图片主体越过阈值仍由 `DragPlugin` 拖动节点并收起图片选中态。
  - 画布切页、视图切换、进入文字编辑、`Esc` 与选区变化都会清理 `selectedImageId`；选中图片时按 `Delete/Backspace` 或工具栏删除按钮优先只删除图片并支持撤销。
- 只读态（编辑器预览、公开分享页、桌面 XMind 只读查看）：不渲染选中框、缩放手柄与编辑工具栏，仅在点击图片（且非画布平移后的误触）时打开 `ImageLightbox`。

## Related decisions

- [主题附加内容格式与测量](../architecture/2026-10-23-wmind-topic-content-model.md)：扩展了主行与图片的共用几何，保留外置标签和详情行不重叠契约。
- [SVG 渲染与只读查看器抽象](../architecture/2026-10-18-wmind-editor-svg-viewer.md)：保持只读插件隔离与静态导出净化。

## Alternatives considered

**在 `<image>` 上直接挂 `pointerEvents="auto"` 并内联角控制柄**：少一层透明命中 `<rect>`，但会改变实时查看器与导出 `<image>` 元素的属性集合并增加导出净化复杂度；单独透明命中层与 `showBadges` 守卫保持导出零污染。

**鼠标悬停即弹出图片悬浮按钮**：不需要选中态管理，但鼠标掠过密集图片节点时会频繁闪动遮挡相邻主题，也无法自然承载四角缩放与 `Delete` 删图；采用点击图片激活节点并选中图片的显式状态更克制清晰。

**将图片尺寸放宽到超过 `IMAGE_METRICS` 约束**：支持把图片拉到整屏，但会破坏导入超大 XMind 原图时的防爆版上限和既有单测契约；保持节点内最大 `320×240` 与 Lightbox 最高 `500%` 放大预览互补，兼顾导图整洁度与看清细节。

## Consequences

- 纯图片节点无多余上方空白，支持四方向图文排布，画布编辑与 SVG/PNG/PDF 导出几何一致。
- 编辑器、只读预览、公开分享页与桌面只读查看统一获得图片 Lightbox 放大查看能力。
- 老 `.wmind` 文档无需迁移，缺省 `position` 继续按图片在下方渲染。
