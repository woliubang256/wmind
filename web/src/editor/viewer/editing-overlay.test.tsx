import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { docWithTree } from '../test-utils';
import { alignLayoutToAnchor, layoutMindmap } from '../layout/mindmap';
import { setMeasureBackend, type MeasureBackend } from '../layout/measure';
import { MindMapViewer } from './mind-map-viewer';
import { TopicsLayer } from './layers';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const fixedBackend: MeasureBackend = {
  widthOf: (text, font) => [...text].length * font.size * 0.6,
  baselineOffset: (font) => font.size * 0.3,
};

beforeEach(() => {
  setMeasureBackend(fixedBackend);
});

afterEach(() => {
  setMeasureBackend(null);
});

describe('主题框内原地编辑', () => {
  it('编辑态隐藏底层 SVG 文本并显示实线高亮框，且输入框透明对齐、不带白底和外框', () => {
    const doc = docWithTree();
    const sheet = doc.sheets[0]!;
    const root = sheet.rootTopic;
    root.style = { fontStyle: 'italic', textDecoration: 'underline', textColor: '#FFFFFF', fill: '#0288D1' };
    const layout = layoutMindmap({ sheet, theme: doc.theme });

    const html = renderToStaticMarkup(
      <MindMapViewer
        sheet={sheet}
        theme={doc.theme}
        layout={layout}
        selection={new Set([root.id])}
        editingId={root.id}
        onCommitTitle={() => {}}
        onCancelEdit={() => {}}
      />,
    );

    const textareaMatch = /<textarea[^>]*data-topic-inline-editor=""[^>]*>/.exec(html);
    expect(textareaMatch).not.toBeNull();
    const tag = textareaMatch![0];
    expect(tag).toContain('rows="1"');
    expect(tag).toContain('bg-transparent');
    expect(tag).toContain('border-0');
    expect(tag).not.toContain('bg-white');
    expect(tag).toContain('font-style:italic');
    expect(tag).toContain('text-decoration:underline');
    expect(tag).toContain('color:#FFFFFF');
    expect(tag).toContain('caret-color:#FFFFFF');

    const rootGroup = renderToStaticMarkup(
      <svg><TopicsLayer layout={layout} selection={new Set([root.id])} editingId={root.id} keep={new Set([root.id])} /></svg>,
    );
    const rootSegment = rootGroup.slice(rootGroup.indexOf(`data-topic-id="${root.id}"`), rootGroup.indexOf(`data-topic-id="a"`));
    expect(rootSegment).not.toContain('<text');
    expect(rootSegment).toContain('data-topic-editing-ring=""');
    expect(rootSegment).not.toContain('stroke-dasharray');
  });

  it('草稿标题驱动节点实时撑大，alignLayoutToAnchor 保持中心主题锚点不动', () => {
    const doc = docWithTree();
    const sheet = doc.sheets[0]!;
    const leftChild = sheet.rootTopic.children.attached[1]!;
    leftChild.title = '短';
    const base = layoutMindmap({ sheet, theme: doc.theme });
    const draft = layoutMindmap({
      sheet,
      theme: doc.theme,
      editingTopic: { id: leftChild.id, title: '很长的左侧分支标题用来触发节点撑大与整体左边界变化' },
    });
    expect(draft.boxes.get(leftChild.id)!.width).toBeGreaterThan(base.boxes.get(leftChild.id)!.width);

    const aligned = alignLayoutToAnchor(draft, base, sheet.rootTopic.id);
    const baseRoot = base.boxes.get(sheet.rootTopic.id)!;
    const alignedRoot = aligned.boxes.get(sheet.rootTopic.id)!;
    expect(alignedRoot.x + alignedRoot.width / 2).toBeCloseTo(baseRoot.x + baseRoot.width / 2, 5);
    expect(alignedRoot.y + alignedRoot.height / 2).toBeCloseTo(baseRoot.y + baseRoot.height / 2, 5);
  });

  it('只读模式下不渲染原地编辑输入框', () => {
    const doc = docWithTree();
    const sheet = doc.sheets[0]!;
    const html = renderToStaticMarkup(
      <MindMapViewer
        sheet={sheet}
        theme={doc.theme}
        readOnly
        editingId={sheet.rootTopic.id}
        onCommitTitle={() => {}}
      />,
    );
    expect(html).not.toContain('<textarea');
  });
});
