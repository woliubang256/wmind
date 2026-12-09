# Agent Note: 导图列表全文搜索与画布内悬浮查找

Status: implemented

## Problem

原有搜索能力存在两处明显缺口：

1. 首页导图列表（`GET /api/v1/maps?q=...`）仅对 `maps.title` 执行 SQL `LIKE/ILIKE`，用户记得某个节点文字或备注却忘记文件名时完全搜不到。
2. 打开导图后的画布与预览页面没有类似浏览器的 `Ctrl/⌘ + F` 悬浮查找与高亮跳转能力，大图里定位某个主题很费力。

## Decision

### 1. 列表搜索：同时匹配导图标题与结构化文档内容

- `MapService.List` 在 `keyword` 非空时通过既有 `MapRepo.ListAllIncludingDeleted(ctx, ownerID)`（PostgreSQL 与 SQLite 双库均已实现并过契约测试）拉取当前属主的导图，剔除回收站项后在服务层执行大小写不敏感的字面匹配（天然避免 `%`/`_` 通配符误匹配）。
- `service/map_search.go` 仅反序列化用户可见文本字段：画布标题、主题标题、标签、纯文本与去标签 HTML 备注、自由主题及概要/边界/联系线标题，刻意忽略样式、主题、扩展和内嵌 base64 附件，防止搜索常见英文词命中 JSON 键名或二进制内容。
- 匹配成功后按 `MapSort`（`updated` / `title` / `created`，同值按 `id DESC` 打破并列）排序并分页；当命中不同于导图标题的内容文本时，填充可选响应字段 `matchSnippet`（`omitempty`，非搜索或仅标题命中时省略）。
- 前端 `RecentPage` / `MapCard` 在搜索态下高亮展示 `matchSnippet`，并在卡片链接附加 `?find=<keyword>`；进入编辑器后自动打开悬浮搜索条并切到首个命中的画布与节点，随后清理 URL 查询参数。

### 2. 画布内搜索：浏览器风格悬浮查找条与独立高亮层

- `editor/model/search.ts` 提供纯函数 `searchSheet(sheet, query)`，在当前画布内按阅读顺序检索主题标题、标签、备注（含折叠后代并记录 `ancestorIds`）、自由主题及概要/边界/联系线标题，同一元素去重。
- 编辑器工具栏视图分组新增搜索图标按钮，`Ctrl/⌘ + F` 在编辑器工作区（含预览态）打开或重新全选聚焦右上角胶囊形 `CanvasSearchBar`，显示 `当前/总数`、上一个/下一个（`Shift+Enter` / `Enter`）与关闭（`Esc` 并归还画布焦点）。
- 命中节点通过 `MindMapViewer` 内独立的 `<g className="layer-search-highlights">` 临时层绘制高亮外框（不修改节点属性，不进文档历史，也不污染 `ExportCanvas` 静态导出）；跳转时保持当前缩放用 `centeredViewport` 居中，并在编辑态自动展开折叠祖先使目标可见（只读预览态退回最近可见祖先）。

## Related decisions

- [最近列表、回收站与缩略图](../architecture/2026-10-21-wmind-map-list-and-thumbnails.md)：沿用既有 `GET /api/v1/maps` 契约、三种排序与 `id DESC` 并列打破规则，不破坏双库迁移一致性与备份表头。
- [SVG 渲染与只读查看器抽象](../architecture/2026-10-18-wmind-editor-svg-viewer.md)：遵循临时高亮走独立 overlay 层的约定。

## Alternatives considered

**在数据库对 `maps.document` 直接执行 `LIKE/ILIKE` 或新增 `search_text` 列**：SQL 直搜会把 JSON 键名、颜色值、ID 与内嵌 base64 附件全部搜出来造成大量假阳性；新增列需要双库迁移、存量数据回填并改动 `backupformat` 的严格表头校验。单用户未删除导图量级下，结构化精简反序列化既无假阳性、又零 schema 变更，同时天然打通 Web（PG/SQLite）与桌面端（本地 SQLite）。

**画布内 `Ctrl+F` 默认跨全部画布混排结果**：可省去用户切画布，但会与「搜索本画布、像浏览器 Ctrl+F 一样直接跳转」的直觉冲突，容易在按回车浏览时突然切走当前画布；因此画布内 `Ctrl+F` 专注当前画布，仅在从首页列表搜索带 `?find=` 跳转进来且当前画布无命中时自动切到首个命中画布。

## Consequences

- 首页列表搜索同时覆盖标题与节点内容并给出上下文片段，点击即可直达对应节点；Web 端与桌面端本地库一致生效。
- 编辑器与预览态获得原生浏览器手感的 `Ctrl/⌘ + F` 悬浮查找、自动展开折叠路径与高亮居中定位。
- 代价：单用户导图数量增长到数千张且每张较大时，关键词搜索的服务层全量扫描延迟会上升；届时再引入独立派生倒排表或 FTS 索引即可，不影响现有 HTTP 契约。
