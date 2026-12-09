import { collectBoundaries, collectSummaries } from './traverse';
import type { Sheet, Topic, WmindDocument } from './types';

export type SearchMatchKind = 'topic' | 'summary' | 'boundary' | 'relationship';

export interface SheetSearchMatch {
  id: string;
  sheetId: string;
  kind: SearchMatchKind;
  field: 'title' | 'label' | 'note';
  text: string;
  /** 从最外层祖先到直接父节点的 id 链，用于命中折叠分支时逐级展开。 */
  ancestorIds: string[];
}

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function matchTopicField(topic: Topic, lowerQuery: string): { field: 'title' | 'label' | 'note'; text: string } | null {
  if (topic.title && topic.title.toLowerCase().includes(lowerQuery)) {
    return { field: 'title', text: topic.title };
  }
  for (const label of topic.labels) {
    if (label && label.toLowerCase().includes(lowerQuery)) {
      return { field: 'label', text: label };
    }
  }
  const plainNote = topic.notes.plain.trim();
  if (plainNote && plainNote.toLowerCase().includes(lowerQuery)) {
    return { field: 'note', text: plainNote };
  }
  if (!plainNote && topic.notes.html) {
    const stripped = stripHtmlTags(topic.notes.html);
    if (stripped && stripped.toLowerCase().includes(lowerQuery)) {
      return { field: 'note', text: stripped };
    }
  }
  return null;
}

/**
 * 在单张画布内按阅读顺序搜索关键字（大小写不敏感）。
 *
 * 覆盖中心主题、全部子主题（含折叠子树）、自由主题及其子树、概要、边界与联系线标题。
 * 同一元素多处命中时去重为一条，避免「下一个」在同一个节点上原地停顿。
 */
export function searchSheet(sheet: Sheet, rawQuery: string): SheetSearchMatch[] {
  const lowerQuery = rawQuery.trim().toLowerCase();
  if (!lowerQuery) return [];

  const matches: SheetSearchMatch[] = [];
  const visitTopic = (topic: Topic, ancestors: string[]): void => {
    const hit = matchTopicField(topic, lowerQuery);
    if (hit) {
      matches.push({
        id: topic.id,
        sheetId: sheet.id,
        kind: 'topic',
        field: hit.field,
        text: hit.text,
        ancestorIds: ancestors,
      });
    }
    const nextAncestors = [...ancestors, topic.id];
    for (const child of topic.children.attached) visitTopic(child, nextAncestors);
    for (const child of topic.children.detached) visitTopic(child, nextAncestors);
  };

  visitTopic(sheet.rootTopic, []);
  for (const floating of sheet.floatingTopics) {
    visitTopic(floating, []);
  }

  for (const summary of collectSummaries(sheet)) {
    if (summary.title && summary.title.toLowerCase().includes(lowerQuery)) {
      matches.push({
        id: summary.id,
        sheetId: sheet.id,
        kind: 'summary',
        field: 'title',
        text: summary.title,
        ancestorIds: [],
      });
    }
  }

  for (const boundary of collectBoundaries(sheet)) {
    if (boundary.title && boundary.title.toLowerCase().includes(lowerQuery)) {
      matches.push({
        id: boundary.id,
        sheetId: sheet.id,
        kind: 'boundary',
        field: 'title',
        text: boundary.title,
        ancestorIds: [],
      });
    }
  }

  for (const relationship of sheet.relationships) {
    if (relationship.title && relationship.title.toLowerCase().includes(lowerQuery)) {
      matches.push({
        id: relationship.id,
        sheetId: sheet.id,
        kind: 'relationship',
        field: 'title',
        text: relationship.title,
        ancestorIds: [],
      });
    }
  }

  return matches;
}

/**
 * 从列表搜索结果跳转到导图时，优先定位当前画布，若当前画布无命中则切到第一个命中的画布。
 */
export function findInitialMatchSheetId(
  doc: WmindDocument,
  currentSheetId: string,
  rawQuery: string,
): string | null {
  const current = doc.sheets.find((item) => item.id === currentSheetId);
  if (current && searchSheet(current, rawQuery).length > 0) return current.id;
  for (const sheet of doc.sheets) {
    if (sheet.id === currentSheetId) continue;
    if (searchSheet(sheet, rawQuery).length > 0) return sheet.id;
  }
  return null;
}
