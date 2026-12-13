/**
 * VirtualMasonryGrid Component
 *
 * Virtualized Masonry grid using @virtuoso.dev/masonry.
 */

import { memo, useMemo, useRef, useEffect, type ReactNode } from 'react';
import { VirtuosoMasonry } from '@virtuoso.dev/masonry';
import { useI18n } from '../../../i18n';
import type { CombinedMediaItem } from '../hooks/useCombinedMedia';
import { useColumnCount } from '../hooks/useColumnCount';
import MasonryItem from './MasonryItem';
import styles from './VirtualMasonryGrid.module.css';

interface VirtualMasonryGridProps {
  items: CombinedMediaItem[];
  onLoadMore?: () => void;
  onItemClick?: (item: CombinedMediaItem) => void;
  onItemDelete?: (hash: string) => void;
  onItemDeleteRequest?: (hash: string) => void;
  hasMore?: boolean;
  loading?: boolean;
  selectionMode?: boolean;
  selectedHashes?: Set<string>;
  onToggleSelect?: (hash: string) => void;
  emptyMessage?: string;
  emptyAction?: ReactNode;
}

interface VirtuosoItemContentProps {
  data?: CombinedMediaItem;
  index?: number;
  context?: GridItemContext;
}

/** Dynamic grid state, republished by VirtuosoMasonry whenever its identity changes. */
interface GridItemContext {
  selectionMode: boolean;
  selectedHashes?: Set<string>;
  onItemClick?: (item: CombinedMediaItem) => void;
  onItemDelete?: (hash: string) => void;
  onItemDeleteRequest?: (hash: string) => void;
  onToggleSelect?: (hash: string) => void;
}

/**
 * Masonry Item Content Component for VirtuosoMasonry
 *
 * VirtuosoMasonry publishes ItemContent once on mount, so this component must
 * stay module-stable: every interactive value arrives through `context`, which
 * the library republishes on change.
 */
const MasonryItemContent = memo(function MasonryItemContent({
  data,
  context,
}: VirtuosoItemContentProps) {
  if (!data?.hash || !context) {
    if (!data?.hash) console.warn('[VirtualMasonryGrid] Skipping invalid masonry item:', data);
    return null;
  }

  return (
    <div className={styles.itemWrapper}>
      <MasonryItem
        item={data}
        onClick={() => context.onItemClick?.(data)}
        onDelete={context.onItemDelete}
        onDeleteRequest={context.onItemDeleteRequest}
        selectionMode={context.selectionMode}
        selected={Boolean(context.selectedHashes?.has(data.hash))}
        onToggleSelect={context.onToggleSelect}
      />
    </div>
  );
});

/**
 * VirtualMasonryGrid main component
 */
const VirtualMasonryGrid = memo(function VirtualMasonryGrid({
  items,
  onLoadMore,
  onItemClick,
  onItemDelete,
  onItemDeleteRequest,
  hasMore = false,
  loading = false,
  selectionMode = false,
  selectedHashes,
  onToggleSelect,
  emptyMessage,
  emptyAction,
}: VirtualMasonryGridProps) {
  const { t } = useI18n();
  const containerRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Responsive column count
  const { columnCount, containerWidth } = useColumnCount({
    containerRef,
    columnWidth: 200,
    gap: 10,
  });
  // Don't mount the grid until the container has a real width. Tab panes can be
  // mounted while hidden (width 0), and measuring/building the masonry at that
  // width leaves items sized to zero — lazy images then never start loading.
  const layoutReady = containerWidth > 0;

  // Observe the end sentinel instead of latching on a scroll event. If a page
  // is short enough that the sentinel stays visible after loading, the freshly
  // re-armed observer triggers the next page immediately.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasMore || loading) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onLoadMore?.();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loading, onLoadMore, items.length, layoutReady]);

  const isEmpty = items.length === 0 && !loading;

  const itemContext = useMemo<GridItemContext>(
    () => ({
      selectionMode,
      selectedHashes,
      onItemClick,
      onItemDelete,
      onItemDeleteRequest,
      onToggleSelect,
    }),
    [selectionMode, selectedHashes, onItemClick, onItemDelete, onItemDeleteRequest, onToggleSelect]
  );

  return (
    <div ref={containerRef} className={styles.container}>
      {isEmpty ? (
        <div className={styles.empty}>
          <p>{emptyMessage ?? t('library.empty')}</p>
          {emptyAction}
        </div>
      ) : layoutReady ? (
        <>
          <VirtuosoMasonry
            // VirtuosoMasonry builds its layout realm once, with the column
            // count from the first render. Our column count starts at 1 and is
            // measured in a layout effect, so the initial realm can be left
            // observing mismatched column indexes and drops the first resize
            // batch — which stacks items on top of each other in columns 2+.
            // Remounting when the column count settles gives the grid a clean
            // realm.
            key={columnCount}
            data={items}
            context={itemContext}
            columnCount={columnCount}
            useWindowScroll
            ItemContent={MasonryItemContent}
            initialItemCount={50}
          />

          {hasMore && <div ref={sentinelRef} style={{ height: 1 }} />}

          {loading && (
            <div className={styles.loadingIndicator}>
              <span>{t('common.loading')}</span>
            </div>
          )}

          {!hasMore && items.length > 0 && (
            <div className={styles.endIndicator}>
              <span>{t('library.loadedAll', { count: items.length })}</span>
            </div>
          )}
        </>
      ) : (
        <div className={styles.loadingIndicator}>
          <span>{t('common.loading')}</span>
        </div>
      )}
    </div>
  );
});

export default VirtualMasonryGrid;
