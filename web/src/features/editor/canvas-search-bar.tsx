import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui/icon';
import { cn } from '@/lib/utils';

export interface CanvasSearchBarProps {
  query: string;
  onQueryChange(value: string): void;
  matchCount: number;
  activeIndex: number;
  onNext(): void;
  onPrev(): void;
  onClose(): void;
  inputRef: RefObject<HTMLInputElement | null>;
  className?: string;
}

/**
 * 画布内浏览器风格悬浮查找条（Ctrl/⌘ + F）。
 *
 * 定位在画布右上角，输入实时高亮并定位到当前画布内的匹配项，
 * Enter / Shift+Enter 循环跳转，Esc 关闭并归还画布焦点。
 */
export function CanvasSearchBar({
  query,
  onQueryChange,
  matchCount,
  activeIndex,
  onNext,
  onPrev,
  onClose,
  inputRef,
  className,
}: CanvasSearchBarProps) {
  const { t } = useTranslation();
  const hasQuery = query.trim().length > 0;
  const counter = hasQuery
    ? matchCount > 0
      ? `${activeIndex + 1}/${matchCount}`
      : '0/0'
    : '';

  return (
    <div
      role="search"
      aria-label={t('editor.search.label')}
      data-canvas-search-bar=""
      onPointerDown={(event) => event.stopPropagation()}
      className={cn(
        'absolute z-30 flex items-center gap-1 rounded-full border border-border/80 bg-popover/95 py-1.5 pl-3.5 pr-1.5 text-popover-foreground shadow-lg backdrop-blur-md',
        className,
      )}
    >
      <input
        ref={inputRef}
        type="text"
        value={query}
        autoFocus
        placeholder={t('editor.search.placeholder')}
        aria-label={t('editor.search.placeholder')}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
            return;
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            if (matchCount > 0) {
              if (event.shiftKey) onPrev();
              else onNext();
            }
          }
        }}
        className="w-40 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground sm:w-52"
      />
      {counter ? (
        <span
          data-canvas-search-count=""
          aria-live="polite"
          className={cn(
            'shrink-0 px-1 text-xs tabular-nums',
            matchCount === 0 ? 'text-destructive' : 'text-muted-foreground',
          )}
        >
          {counter}
        </span>
      ) : null}
      <span className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
      <button
        type="button"
        title={t('editor.search.prev')}
        aria-label={t('editor.search.prev')}
        disabled={matchCount === 0}
        onClick={onPrev}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
      >
        <Icon name="chevron-up" className="size-4" />
      </button>
      <button
        type="button"
        title={t('editor.search.next')}
        aria-label={t('editor.search.next')}
        disabled={matchCount === 0}
        onClick={onNext}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40"
      >
        <Icon name="chevron-down" className="size-4" />
      </button>
      <button
        type="button"
        title={t('common.close')}
        aria-label={t('common.close')}
        onClick={onClose}
        className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon name="x" className="size-4" />
      </button>
    </div>
  );
}
