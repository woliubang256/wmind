import { describe, expect, it } from 'vitest';
import { createEditorStore } from '../store/editor-store';
import { deterministicIds, docWithTree } from '../test-utils';
import { findTopic } from '../model/traverse';
import {
  addFloatingTopicCommand,
  detachTopicsCommand,
  moveFloatingTopicsCommand,
  moveTopicsCommand,
} from './topic';
import { layoutMindmap } from '../layout/mindmap';
import { parseDocument } from '../model/validate';

function makeStore() {
  return createEditorStore({
    doc: docWithTree(),
    now: () => 1_000,
    nextId: deterministicIds('new'),
  });
}

const childIds = (store: ReturnType<typeof makeStore>, id: string): string[] =>
  findTopic(store.getState().doc, id)!.topic.children.attached.map((t) => t.id);

const floatingIds = (store: ReturnType<typeof makeStore>): string[] =>
  store.getState().doc.sheets[0]!.floatingTopics.map((t) => t.id);

describe('moveTopicsCommand', () => {
  it('批量移动只产生一条历史', () => {
    const store = makeStore();
    store.getState().dispatch(moveTopicsCommand(['a1', 'b1'], 'b'));

    // b1 本来就在 b 下面，先被摘掉再按传入顺序插回去，所以排在 a1 之后。
    expect(childIds(store, 'b')).toEqual(['a1', 'b1']);
    expect(store.getState().past).toHaveLength(1);
  });

  it('按给定下标插入，保持传入顺序', () => {
    const store = makeStore();
    // a 的子节点是 [a1, a2]，插到最前面。
    store.getState().dispatch(moveTopicsCommand(['b1'], 'a', 0));
    expect(childIds(store, 'a')).toEqual(['b1', 'a1', 'a2']);
  });

  it('下标越界时追加到末尾而不是报错', () => {
    const store = makeStore();
    store.getState().dispatch(moveTopicsCommand(['b1'], 'a', 99));
    expect(childIds(store, 'a')).toEqual(['a1', 'a2', 'b1']);
  });

  it('同时拖父节点与子节点时，子节点跟着父节点走，不会复制一份', () => {
    const store = makeStore();
    store.getState().dispatch(moveTopicsCommand(['a', 'a1'], 'b'));

    // a1 仍然只存在于 a 下面。
    expect(childIds(store, 'a')).toEqual(['a1', 'a2']);
    expect(childIds(store, 'b')).toEqual(['b1', 'a']);
    expect(childIds(store, 'root')).toEqual(['b']);
  });

  it('任一个被拖节点是目标的祖先时整批拒绝', () => {
    const store = makeStore();
    const before = store.getState().doc;
    store.getState().dispatch(moveTopicsCommand(['a1', 'a'], 'a1'));
    expect(store.getState().doc).toBe(before);
    expect(store.getState().past).toHaveLength(0);
  });

  it('包含根节点时整批拒绝（根不能移动）', () => {
    const store = makeStore();
    const before = store.getState().doc;
    store.getState().dispatch(moveTopicsCommand(['root', 'a1'], 'b'));
    expect(store.getState().doc).toBe(before);
  });

  it('自由主题不能作为父节点', () => {
    const store = makeStore();
    const before = store.getState().doc;
    store.getState().dispatch(moveTopicsCommand(['a1'], 'f1'));
    expect(store.getState().doc).toBe(before);
  });

  it('展开折叠的目标，否则移进去的内容看不见', () => {
    const store = makeStore();
    store.getState().dispatch(moveTopicsCommand(['b1'], 'a2'));
    expect(findTopic(store.getState().doc, 'a2')!.topic.collapsed).toBe(false);
  });
});

describe('detachTopicsCommand', () => {
  it('批量转为自由主题，只产生一条历史', () => {
    const store = makeStore();
    store.getState().dispatch(detachTopicsCommand(['a1', 'b1']));

    expect(floatingIds(store)).toEqual(['f1', 'a1', 'b1']);
    expect(childIds(store, 'a')).toEqual(['a2']);
    expect(store.getState().past).toHaveLength(1);
  });

  it('同时拖父节点与子节点时只搬父节点', () => {
    const store = makeStore();
    store.getState().dispatch(detachTopicsCommand(['a', 'a1']));

    expect(floatingIds(store)).toEqual(['f1', 'a']);
    expect(childIds(store, 'a')).toEqual(['a1', 'a2']);
  });

  it('根节点与已是自由主题的节点被跳过', () => {
    const store = makeStore();
    const before = store.getState().doc;
    store.getState().dispatch(detachTopicsCommand(['root', 'f1']));
    expect(store.getState().doc).toBe(before);
  });

  it('带坐标脱离时记录松手相对坐标', () => {
    const store = makeStore();
    store.getState().dispatch(detachTopicsCommand(['a1'], { x: 320, y: -120 }));
    const detached = findTopic(store.getState().doc, 'a1')!;
    expect(detached.isFloating).toBe(true);
    expect(detached.topic.position).toEqual({ x: 320, y: -120 });
  });
});

describe('自由主题原地创建、定位布局与拖动', () => {
  it('addFloatingTopicCommand 在指定坐标创建自由主题并进入编辑，撤销可移除', () => {
    const store = makeStore();
    store.getState().dispatch(addFloatingTopicCommand('自由主题', { x: 240, y: -160 }));
    const state = store.getState();
    const createdId = state.selection[0]!;
    expect(state.editingId).toBe(createdId);
    const created = findTopic(state.doc, createdId)!;
    expect(created.isFloating).toBe(true);
    expect(created.topic.title).toBe('自由主题');
    expect(created.topic.position).toEqual({ x: 240, y: -160 });

    // 布局把自由主题中心放在中心主题中心 + position 上
    const sheet = state.doc.sheets[0]!;
    const layout = layoutMindmap({ sheet, theme: state.doc.theme });
    const rootBox = layout.boxes.get(sheet.rootTopic.id)!;
    const floatBox = layout.boxes.get(createdId)!;
    expect((floatBox.x + floatBox.width / 2) - (rootBox.x + rootBox.width / 2)).toBeCloseTo(240, 1);
    expect((floatBox.y + floatBox.height / 2) - (rootBox.y + rootBox.height / 2)).toBeCloseTo(-160, 1);

    // parseDocument 保留 position
    const parsed = parseDocument(JSON.parse(JSON.stringify(state.doc)));
    expect(findTopic(parsed.document, createdId)?.topic.position).toEqual({ x: 240, y: -160 });

    store.getState().undo();
    expect(findTopic(store.getState().doc, createdId)).toBeNull();
  });

  it('moveFloatingTopicsCommand 批量更新坐标且仅记一条历史', () => {
    const store = makeStore();
    store.getState().dispatch(moveFloatingTopicsCommand([{ id: 'f1', position: { x: -180, y: 120 } }]));
    expect(findTopic(store.getState().doc, 'f1')!.topic.position).toEqual({ x: -180, y: 120 });
    expect(store.getState().past).toHaveLength(1);
  });

  it('自由主题可以拖回主树挂载并清除 position', () => {
    const store = makeStore();
    store.getState().dispatch(moveFloatingTopicsCommand([{ id: 'f1', position: { x: 100, y: 100 } }]));
    store.getState().dispatch(moveTopicsCommand(['f1'], 'b'));
    const moved = findTopic(store.getState().doc, 'f1')!;
    expect(moved.isFloating).toBe(false);
    expect(moved.parent?.id).toBe('b');
    expect(moved.topic.position).toBeUndefined();
    expect(floatingIds(store)).not.toContain('f1');
  });
});
