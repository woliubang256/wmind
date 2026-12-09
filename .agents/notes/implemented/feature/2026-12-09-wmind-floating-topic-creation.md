# Agent Note: 双击画布空白处原地新建自由主题与自由定位

Status: implemented

## Problem

原有编辑器只能通过「把已有主题拖到画布空白处脱离树」来产生自由主题，且 `Topic` 模型缺少坐标字段：所有自由主题只能按顺序堆在主树最下方，既不支持双击画布空白处原地创建，也无法把自由主题拖动到任意空白位置或重新挂回主树。

## Decision

### 1. 相对中心主题的可选坐标 `Topic.position`

- 在 `Topic` 模型新增可选字段 `position?: { x: number; y: number }`，语义为**自由主题自身中心相对中心主题中心的偏移**（与 XMind `position` 同构）。
- `parseDocument` 校验并夹紧有限数值，老 `.wmind` 文档缺省该字段时不报错、不迁移；`placeFloating` 对无 `position` 的自由主题继续沿用原有主树下方确定性排布，对带 `position` 的自由主题精确摆放到 `rootCenter + position`。
- XMind 现代格式导入与导出同步读写 `position`，保持自由主题坐标往返。

### 2. 双击空白处原地创建与零跳动视口补偿

- `EditingPlugin` 在编辑态捕获画布空白区域的主键双击（排除节点、概要、联系线、控制柄、边界、折叠按钮、内容控件、图片、缩放手柄及刚结束手势后的误触），将点击屏幕坐标转为相对中心主题中心的偏移，派发 `addFloatingTopicCommand`。
- 新建自由主题默认标题为「自由主题 / Floating topic」，立即选中并进入框内原地透明编辑态（全选文案可直接打字覆盖，支持一步撤销）。
- 当新建或拖动自由主题落到画布左上方向、导致 `layoutMindmap` 的 `finalize()` 改变全局左上偏移时，`EditorPage` 通过 `pendingRootAnchorRef` 在布局生效后的 `useLayoutEffect` 中按中心主题位移差反向平移 `viewport`，确保画面零跳动。

### 3. 自由主题拖动重定位与重新挂回主树

- `resolveDrop` 新增 `'reposition'` 落点：全部被拖节点均为自由主题且落在空白处时，松手派发 `moveFloatingTopicsCommand` 批量更新坐标（单条历史）；拖到主树节点时允许挂回主树并清除 `position`。
- 从主树拖离转为自由主题（`detachTopicsCommand`）记录松手相对坐标，不再跳去主树底部；对带坐标的自由主题按 `Enter` 新建同级自由主题时，在其下方就近排布。
- 仍保持「中心主题不可移动」「自由主题不可作为其他节点的拖拽父级目标」两条既有不变量。

## Related decisions

- [拖拽与多选](../architecture/2026-10-18-wmind-editor-drag-select.md)：在保留既有树移动、回归取消和批量历史语义的前提下，扩展了自由主题的空白重定位与挂回主树能力。
- [触摸画布手势](2026-10-26-wmind-touch-canvas-gestures.md)：双击空白新建走 `shouldSuppressCanvasClick` 守卫，避免触摸平移/双指缩放结束时误创建自由主题。

## Alternatives considered

**只新增双击创建而不存坐标，统一排在主树下方**：改动最小，无需碰布局与拖拽；但用户双击画布右上角却看到节点飞到整棵树最底端，与空间直觉严重背离，因此引入向后兼容的可选相对坐标。

**保存绝对世界坐标而非相对中心主题偏移**：读取直接，但 `layoutMindmap` 的 `finalize` 每次都会把内容包围盒归一化到 `(padding, padding)`，主树增删节点会导致所有自由主题的绝对坐标整体漂移；以中心主题中心为原点与主树解耦且天然兼容 XMind。

## Consequences

- 用户可在画布任意空白处双击原地创建自由主题并立即输入，也可自由拖动调整位置或拖回主树。
- 既有无坐标的 `.wmind` 文档和单测完全兼容；只读预览与公开分享页不挂载 `EditingPlugin`，不受影响。
