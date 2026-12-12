import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export interface VirtualWindowOptions {
  itemCount: number;
  estimatedRowHeight: number;
  containerRef: RefObject<HTMLElement>;
  overscan?: number;
  threshold?: number;
  resetKey?: string | number;
}

export interface VirtualWindowResult {
  startIndex: number;
  endIndex: number;
  topSpacerPx: number;
  bottomSpacerPx: number;
  isVirtualized: boolean;
  onScroll: () => void;
}

const NOOP = () => {};

/**
 * Lightweight viewport windowing for long scrollable tables and lists (> threshold rows)
 * without altering scroll containers, dividers, or row animations.
 */
export function useVirtualWindow({
  itemCount,
  estimatedRowHeight,
  containerRef,
  overscan = 16,
  threshold = 120,
  resetKey,
}: VirtualWindowOptions): VirtualWindowResult {
  const isVirtualized = itemCount > threshold;
  const rowHeight = Math.max(24, estimatedRowHeight);

  const [range, setRange] = useState<{ start: number; end: number }>(() => {
    const initialVisible = Math.ceil(720 / rowHeight);
    return {
      start: 0,
      end: isVirtualized ? Math.min(itemCount, initialVisible + overscan) : itemCount,
    };
  });

  const rafRef = useRef<number | null>(null);
  const rangeRef = useRef(range);
  rangeRef.current = range;

  const computeAndSetRange = useCallback(() => {
    if (!isVirtualized) {
      if (rangeRef.current.start !== 0 || rangeRef.current.end !== itemCount) {
        setRange({ start: 0, end: itemCount });
      }
      return;
    }

    const el = containerRef.current;
    const scrollTop = el ? el.scrollTop : 0;
    const viewportHeight = el && el.clientHeight > 0 ? el.clientHeight : 720;

    const firstVisible = Math.floor(scrollTop / rowHeight);
    const visibleCount = Math.max(1, Math.ceil(viewportHeight / rowHeight));
    const nextStart = Math.max(0, firstVisible - overscan);
    const nextEnd = Math.min(itemCount, firstVisible + visibleCount + overscan);

    // Bucket updates so micro-scrolls only re-slice once approaching the overscan buffer edge
    const cur = rangeRef.current;
    const minTriggerBuffer = Math.max(4, Math.floor(overscan / 2));
    const closeToTopEdge = nextStart > 0 && cur.start > firstVisible - minTriggerBuffer;
    const closeToBottomEdge = nextEnd < itemCount && cur.end < firstVisible + visibleCount + minTriggerBuffer;
    const boundsShiftedFar =
      Math.abs(nextStart - cur.start) >= minTriggerBuffer ||
      Math.abs(nextEnd - cur.end) >= minTriggerBuffer ||
      cur.end > itemCount;

    if (closeToTopEdge || closeToBottomEdge || boundsShiftedFar) {
      setRange({ start: nextStart, end: nextEnd });
    }
  }, [containerRef, isVirtualized, itemCount, overscan, rowHeight]);

  useEffect(() => {
    computeAndSetRange();
  }, [computeAndSetRange, resetKey]);

  useEffect(() => {
    if (!isVirtualized) return;
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      computeAndSetRange();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [containerRef, isVirtualized, computeAndSetRange]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const onScroll = useCallback(() => {
    if (!isVirtualized || rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      computeAndSetRange();
    });
  }, [computeAndSetRange, isVirtualized]);

  if (!isVirtualized) {
    return {
      startIndex: 0,
      endIndex: itemCount,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
      isVirtualized: false,
      onScroll: NOOP,
    };
  }

  const startIndex = Math.max(0, Math.min(itemCount, range.start));
  const endIndex = Math.min(itemCount, Math.max(startIndex, range.end));

  return {
    startIndex,
    endIndex,
    topSpacerPx: startIndex * rowHeight,
    bottomSpacerPx: Math.max(0, (itemCount - endIndex) * rowHeight),
    isVirtualized: true,
    onScroll,
  };
}
