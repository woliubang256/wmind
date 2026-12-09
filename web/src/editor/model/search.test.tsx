import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { docWithTree } from '../test-utils';
import { createSheet, createTopic } from '../model/create';
import { findInitialMatchSheetId, searchSheet } from './search';
import { resolveKey } from '../interaction/keymap';
import { layoutMindmap } from '../layout/mindmap';
import { MindMapViewer } from '../viewer/mind-map-viewer';
import { TopicsLayer } from '../viewer/layers';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('画布内关键字搜索', () => {
  it('覆盖主题标题、标签、备注（含折叠后代）、自由主题与附属结构，同节点去重', () => {
    const doc = docWithTree();
    const sheet = doc.sheets[0]!;
    const a1 = sheet.rootTopic.children.attached[0]!.children.attached[0]!;
    const a2 = sheet.rootTopic.children.attached[0]!.children.attached[1]!;
    const a2x = a2.children.attached[0]!;
    a1.title = 'Gateway 方案';
    a1.labels = ['gateway-label'];
    a1.notes.plain = 'gateway note';
    a2x.title = '折叠里的 Gateway 子项';
    sheet.floatingTopics[0]!.notes.html = '<p><strong>Gateway</strong> 自由备忘</p>';
    sheet.summaries.push({ id: 'sum-1', topicId: 'a', range: ['a1', 'a2'], title: 'Gateway 汇总', style: null });
    sheet.boundaries.push({ id: 'bnd-1', title: 'Gateway 边界', range: ['b'], style: null });
    sheet.relationships.push({ id: 'rel-1', end1Id: 'a1', end2Id: 'b1', title: 'Gateway 关联', style: null });

    const matches = searchSheet(sheet, 'gateway');
    expect(matches.map((m) => m.id)).toEqual(['a1', 'a2x', 'f1', 'sum-1', 'bnd-1', 'rel-1']);
    // 折叠后代带完整祖先链，供跳转时自动展开
    const hidden = matches.find((m) => m.id === 'a2x')!;
    expect(hidden.ancestorIds).toEqual(['root', 'a', 'a2']);
    // 同一节点多字段命中仅返回一条
    expect(matches.filter((m) => m.id === 'a1')).toHaveLength(1);
    expect(matches.find((m) => m.id === 'f1')?.field).toBe('note');
  });

  it('空字符串或纯空白返回空结果', () => {
    const sheet = docWithTree().sheets[0]!;
    expect(searchSheet(sheet, '')).toEqual([]);
    expect(searchSheet(sheet, '   ')).toEqual([]);
  });

  it('findInitialMatchSheetId 优先当前画布，否则回退到首个命中的其他画布', () => {
    const doc = docWithTree();
    const second = createSheet({ id: 'sheet-2', title: '第二画布' });
    second.rootTopic = createTopic({ id: 'root-2', title: '仅在画布二出现的关键词' });
    doc.sheets.push(second);

    expect(findInitialMatchSheetId(doc, doc.sheets[0]!.id, '仅在画布二')).toBe('sheet-2');
    expect(findInitialMatchSheetId(doc, doc.sheets[0]!.id, 'A1')).toBe(doc.sheets[0]!.id);
    expect(findInitialMatchSheetId(doc, doc.sheets[0]!.id, '不存在')).toBeNull();
  });

  it('Ctrl/Cmd + F 映射到 view.search，带 Shift 不拦截', () => {
    expect(resolveKey({ key: 'f', ctrlKey: true })).toBe('view.search');
    expect(resolveKey({ key: 'F', metaKey: true })).toBe('view.search');
    expect(resolveKey({ key: 'F', ctrlKey: true, shiftKey: true })).toBeNull();
  });

  it('搜索高亮渲染在独立覆盖层，不污染导出层', () => {
    const doc = docWithTree();
    const sheet = doc.sheets[0]!;
    const layout = layoutMindmap({ sheet, theme: doc.theme });

    const html = renderToStaticMarkup(
      <MindMapViewer
        sheet={sheet}
        theme={doc.theme}
        layout={layout}
        searchMatchIds={new Set(['a1', 'b1'])}
        activeSearchMatchId="a1"
      />,
    );
    expect(html).toContain('data-search-highlight="a1" data-search-active="true"');
    expect(html).toContain('data-search-highlight="b1"');

    const exportSvg = renderToStaticMarkup(<svg><TopicsLayer layout={layout} showBadges={false} /></svg>);
    expect(exportSvg).not.toContain('data-search-highlight');
  });
});
