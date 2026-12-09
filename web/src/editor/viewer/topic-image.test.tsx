import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { docWithTree } from '../test-utils';
import { layoutMindmap } from '../layout/mindmap';
import { measureTopic, setMeasureBackend, type MeasureBackend } from '../layout/measure';
import { NODE_METRICS } from '../layout/constants';
import { topicContentGeometry } from '../layout/topic-content';
import { computeStyle } from '../theme/resolve';
import { createTopic, defaultTheme } from '../model/create';
import { parseDocument } from '../model/validate';
import { paintedRuns } from '../export/fonts';
import { DEFAULT_EXPORT_OPTIONS, buildExportContext } from '../export/context';
import { MindMapViewer } from './mind-map-viewer';
import { TopicsLayer } from './layers';
import { computeResizedImageSize } from './plugins/image-resize';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const fixedBackend: MeasureBackend = {
  widthOf: (text, font) => [...text].length * font.size * 0.5,
  baselineOffset: (font) => font.size * 0.3,
};

beforeEach(() => {
  setMeasureBackend(fixedBackend);
});

afterEach(() => {
  setMeasureBackend(null);
});

describe('纯图片节点居中与四方向图片定位', () => {
  const theme = defaultTheme();
  const baseStyle = (topic = createTopic({ id: 't', title: '' })) =>
    computeStyle(topic, { depth: 1, branchIndex: 0, isRoot: false, isFloating: false, isSummary: false }, theme);

  it('无文字纯图片节点去掉空标题占位，图片水平垂直居中且四周留白均匀', () => {
    const topic = createTopic({ id: 'img-only', title: '' });
    topic.image = { src: '/uploads/logo.png', width: 120, height: 80 };
    const style = baseStyle(topic);
    const size = measureTopic(topic, style);

    expect(size.lines).toEqual([]);
    expect(size.width).toBe(120 + NODE_METRICS.paddingX * 2);
    expect(size.height).toBe(80 + NODE_METRICS.paddingX * 2);

    const box = {
      id: topic.id,
      x: 10,
      y: 20,
      width: size.width,
      height: size.height,
      depth: 1,
      branchIndex: 0,
      side: 'right' as const,
      collapsed: false,
      childCount: 0,
      hiddenChildren: 0,
    };
    const geo = topicContentGeometry(box, style, size.lines, size.image);
    expect(geo.imageX - box.x).toBeCloseTo(NODE_METRICS.paddingX, 5);
    expect(geo.imageY - box.y).toBeCloseTo(NODE_METRICS.paddingX, 5);
    expect((box.x + box.width) - (geo.imageX + size.image!.width)).toBeCloseTo(NODE_METRICS.paddingX, 5);
    expect((box.y + box.height) - (geo.imageY + size.image!.height)).toBeCloseTo(NODE_METRICS.paddingX, 5);
  });

  it('纯图片节点进入编辑态（forceTitleRow）临时展开标题行，导出时不产生空文字 run', () => {
    const doc = docWithTree();
    const sheet = doc.sheets[0]!;
    const child = sheet.rootTopic.children.attached[0]!;
    child.title = '';
    child.image = { src: '/uploads/a.png', width: 100, height: 60 };

    const normalLayout = layoutMindmap({ sheet, theme: doc.theme });
    expect(normalLayout.sizes.get(child.id)!.lines).toEqual([]);

    const editLayout = layoutMindmap({ sheet, theme: doc.theme, editingTopic: { id: child.id, title: '' } });
    expect(editLayout.sizes.get(child.id)!.lines).toEqual(['']);
    expect(editLayout.boxes.get(child.id)!.height).toBeGreaterThan(normalLayout.boxes.get(child.id)!.height);

    const ctx = buildExportContext(doc, sheet.id, { ...DEFAULT_EXPORT_OPTIONS, scope: 'current' });
    const runs = paintedRuns(ctx);
    expect(runs.every((run) => run.text.length > 0)).toBe(true);
  });

  it.each(['top', 'bottom', 'left', 'right'] as const)('图片位于 %s 时文字与图片保持分离且不重叠', (position) => {
    const topic = createTopic({ id: `p-${position}`, title: '分支主题' });
    topic.image = { src: '/uploads/p.png', width: 120, height: 80, position };
    const style = baseStyle(topic);
    const size = measureTopic(topic, style);
    const box = {
      id: topic.id,
      x: 0,
      y: 0,
      width: size.width,
      height: size.height,
      depth: 1,
      branchIndex: 0,
      side: 'right' as const,
      collapsed: false,
      childCount: 0,
      hiddenChildren: 0,
    };
    const geo = topicContentGeometry(box, style, size.lines, size.image);
    if (position === 'top') {
      expect(geo.imageY + 80).toBeLessThanOrEqual(geo.textRect.y);
    } else if (position === 'bottom') {
      expect(geo.textRect.y + geo.textRect.height).toBeLessThanOrEqual(geo.imageY);
    } else if (position === 'left') {
      expect(geo.imageX + 120).toBeLessThanOrEqual(geo.textRect.x);
    } else {
      expect(geo.textRect.x + geo.textRect.width).toBeLessThanOrEqual(geo.imageX);
    }
  });

  it('parseDocument 保留合法图片位置并在非法时回退', () => {
    const doc = docWithTree();
    doc.sheets[0]!.rootTopic.image = { src: '/uploads/a.png', width: 100, height: 80, position: 'left' };
    const parsed = parseDocument(JSON.parse(JSON.stringify(doc)));
    expect(parsed.document.sheets[0]!.rootTopic.image?.position).toBe('left');
    expect(parsed.warnings).toHaveLength(0);

    const raw = JSON.parse(JSON.stringify(doc));
    raw.sheets[0].rootTopic.image.position = 'diagonal';
    const fallback = parseDocument(raw);
    expect(fallback.document.sheets[0]!.rootTopic.image?.position).toBe('bottom');
    expect(fallback.warnings.length).toBeGreaterThan(0);
  });
});

describe('图片选中态、工具栏、等比缩放与只读隔离', () => {
  it('编辑态选中图片时渲染四角控制柄与悬浮工具栏，只读和导出不渲染编辑元素', () => {
    const doc = docWithTree();
    const sheet = doc.sheets[0]!;
    const root = sheet.rootTopic;
    root.image = { src: '/uploads/a.png', width: 120, height: 80, position: 'top' };
    const layout = layoutMindmap({ sheet, theme: doc.theme });

    const editHtml = renderToStaticMarkup(
      <MindMapViewer
        sheet={sheet}
        theme={doc.theme}
        layout={layout}
        selection={new Set([root.id])}
        selectedImageId={root.id}
        onSelectImage={() => {}}
        onPreviewImage={() => {}}
        onUpdateImage={() => {}}
        onReplaceImage={() => {}}
        onRemoveImage={() => {}}
      />,
    );
    expect(editHtml).toContain(`data-topic-image="${root.id}"`);
    expect(editHtml).toContain(`data-topic-image-selection="${root.id}"`);
    expect(editHtml.match(/data-image-resize-handle="/g)).toHaveLength(4);
    expect(editHtml).toContain(`data-topic-image-toolbar="${root.id}"`);
    expect(editHtml).toContain('aria-pressed="true" data-image-position="top"');
    expect(editHtml).toContain('data-image-action="preview"');
    expect(editHtml).toContain('data-image-action="replace"');
    expect(editHtml).toContain('data-image-action="remove"');

    const readOnlyHtml = renderToStaticMarkup(
      <MindMapViewer
        sheet={sheet}
        theme={doc.theme}
        layout={layout}
        readOnly
        selectedImageId={root.id}
        onPreviewImage={() => {}}
      />,
    );
    expect(readOnlyHtml).toContain(`data-topic-image="${root.id}"`);
    expect(readOnlyHtml).not.toContain('data-topic-image-selection');
    expect(readOnlyHtml).not.toContain('data-topic-image-toolbar');
    expect(readOnlyHtml).not.toContain('data-image-resize-handle');

    const exportSvg = renderToStaticMarkup(<svg><TopicsLayer layout={layout} showBadges={false} /></svg>);
    expect(exportSvg).not.toContain('data-topic-image=');
    expect(exportSvg).not.toContain('data-topic-image-selection');
  });

  it('四角缩放保持原始宽高比并遵守最小与最大尺寸上限', () => {
    const grown = computeResizedImageSize(120, 80, 60, 40, 'se');
    expect(grown.width).toBe(180);
    expect(grown.height).toBe(120);

    const shrunk = computeResizedImageSize(120, 80, 110, 0, 'nw');
    expect(shrunk.width).toBeGreaterThanOrEqual(24);
    expect(shrunk.height).toBeGreaterThanOrEqual(24);

    const capped = computeResizedImageSize(200, 150, 900, 900, 'se');
    expect(capped.width).toBeLessThanOrEqual(320);
    expect(capped.height).toBeLessThanOrEqual(240);
  });
});
