import { useEffect } from 'react';

const MOUSE_SMOOTH_TAU_MS = 92;
const TRACKPAD_SMOOTH_TAU_MS = 40;
const STOP_THRESHOLD_PX = 0.15;
const EXTERNAL_SCROLL_TOLERANCE_PX = 2.5;
const TRACKPAD_LOCK_MS = 280;

interface ScrollAnimState {
  currentTop: number;
  targetTop: number;
  lastWrittenTop: number;
  currentLeft: number;
  targetLeft: number;
  lastWrittenLeft: number;
  tauMs: number;
  rafId: number | null;
  lastFrameTime: number;
  prevInlineScrollBehavior: string;
}

const activeStates = new WeakMap<HTMLElement, ScrollAnimState>();
const activeElements = new Set<HTMLElement>();

function shouldSkipDesktopSmoothScroll(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  // Preserve smooth animations on Windows 7 (matching MotionConfig reducedMotion="never").
  if (document.documentElement.dataset.win7 === 'true') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function getMaxScrollTop(el: HTMLElement): number {
  return Math.max(0, el.scrollHeight - el.clientHeight);
}

function getMaxScrollLeft(el: HTMLElement): number {
  return Math.max(0, el.scrollWidth - el.clientWidth);
}

function canScrollInAxis(
  el: HTMLElement,
  axis: 'y' | 'x',
  delta: number,
  state?: ScrollAnimState,
): { scrollable: boolean; hasRoom: boolean; containBoundary: boolean } {
  const style = window.getComputedStyle(el);
  const isRoot = el === document.scrollingElement || el === document.documentElement || el === document.body;

  if (axis === 'y') {
    const overflowY = style.overflowY;
    const allowsOverflow = isRoot
      ? overflowY !== 'hidden'
      : overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';
    const maxTop = getMaxScrollTop(el);
    const scrollable = allowsOverflow && maxTop > 1;
    if (!scrollable) return { scrollable: false, hasRoom: false, containBoundary: false };

    const activePos = state?.rafId !== null && state?.rafId !== undefined ? state.targetTop : el.scrollTop;
    const hasRoom = delta > 0 ? activePos < maxTop - 0.5 : activePos > 0.5;
    const overscrollY = style.overscrollBehaviorY || style.overscrollBehavior;
    const containBoundary = overscrollY === 'contain' || overscrollY === 'none';
    return { scrollable: true, hasRoom, containBoundary };
  }

  const overflowX = style.overflowX;
  const allowsOverflow = isRoot
    ? overflowX !== 'hidden'
    : overflowX === 'auto' || overflowX === 'scroll' || overflowX === 'overlay';
  const maxLeft = getMaxScrollLeft(el);
  const scrollable = allowsOverflow && maxLeft > 1;
  if (!scrollable) return { scrollable: false, hasRoom: false, containBoundary: false };

  const activePos = state?.rafId !== null && state?.rafId !== undefined ? state.targetLeft : el.scrollLeft;
  const hasRoom = delta > 0 ? activePos < maxLeft - 0.5 : activePos > 0.5;
  const overscrollX = style.overscrollBehaviorX || style.overscrollBehavior;
  const containBoundary = overscrollX === 'contain' || overscrollX === 'none';
  return { scrollable: true, hasRoom, containBoundary };
}

function findScrollTarget(startNode: EventTarget | null, dx: number, dy: number): HTMLElement | null {
  if (!(startNode instanceof Node)) return null;
  const startEl = startNode instanceof Element ? startNode : startNode.parentElement;
  if (!startEl) return null;

  if (startEl.closest('[data-no-smooth-scroll], select, input[type="number"], input[type="range"]')) {
    return null;
  }

  const primaryAxis: 'y' | 'x' = Math.abs(dy) >= Math.abs(dx) ? 'y' : 'x';
  const primaryDelta = primaryAxis === 'y' ? dy : dx;
  if (primaryDelta === 0) return null;

  let current: HTMLElement | null = startEl as HTMLElement;
  const rootScroller = (document.scrollingElement as HTMLElement | null) ?? document.documentElement;

  while (current && current !== document.body && current !== document.documentElement) {
    const existing = activeStates.get(current);
    const check = canScrollInAxis(current, primaryAxis, primaryDelta, existing);
    if (check.scrollable) {
      if (check.hasRoom) return current;
      // Stop scroll chaining if container declares overscroll-behavior: contain/none.
      if (check.containBoundary) return null;
    }
    current = current.parentElement;
  }

  if (rootScroller) {
    const existing = activeStates.get(rootScroller);
    const check = canScrollInAxis(rootScroller, primaryAxis, primaryDelta, existing);
    if (check.scrollable && check.hasRoom) {
      return rootScroller;
    }
  }

  return null;
}

function normalizeWheelDelta(rawDelta: number, deltaMode: number, pageExtent: number): number {
  if (deltaMode === 1) return rawDelta * 36;
  if (deltaMode === 2) return rawDelta * Math.max(240, pageExtent * 0.85);
  return rawDelta;
}

export function cancelDesktopSmoothScroll(el: HTMLElement | null | undefined): void {
  if (!el) return;
  const state = activeStates.get(el);
  if (!state) return;
  if (state.rafId !== null) {
    window.cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
  el.style.scrollBehavior = state.prevInlineScrollBehavior;
  activeElements.delete(el);
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function startOrUpdateAnimation(el: HTMLElement, deltaX: number, deltaY: number, tauMs: number = MOUSE_SMOOTH_TAU_MS): void {
  const maxTop = getMaxScrollTop(el);
  const maxLeft = getMaxScrollLeft(el);
  let state = activeStates.get(el);

  if (!state) {
    state = {
      currentTop: el.scrollTop,
      targetTop: el.scrollTop,
      lastWrittenTop: el.scrollTop,
      currentLeft: el.scrollLeft,
      targetLeft: el.scrollLeft,
      lastWrittenLeft: el.scrollLeft,
      tauMs,
      rafId: null,
      lastFrameTime: 0,
      prevInlineScrollBehavior: el.style.scrollBehavior,
    };
    activeStates.set(el, state);
  }
  state.tauMs = tauMs;

  if (state.rafId === null) {
    state.currentTop = el.scrollTop;
    state.targetTop = el.scrollTop;
    state.lastWrittenTop = el.scrollTop;
    state.currentLeft = el.scrollLeft;
    state.targetLeft = el.scrollLeft;
    state.lastWrittenLeft = el.scrollLeft;
    state.lastFrameTime = performance.now();
    state.prevInlineScrollBehavior = el.style.scrollBehavior;
    // Override CSS scroll-behavior during per-frame rAF updates so Chromium never double-eases.
    el.style.scrollBehavior = 'auto';
  }

  if (deltaY !== 0) {
    const remainingY = state.targetTop - state.currentTop;
    const reversingY = remainingY !== 0 && Math.sign(deltaY) !== Math.sign(remainingY);
    const anchorY = reversingY ? state.currentTop : state.targetTop;
    state.targetTop = clamp(anchorY + deltaY, 0, maxTop);
  }

  if (deltaX !== 0) {
    const remainingX = state.targetLeft - state.currentLeft;
    const reversingX = remainingX !== 0 && Math.sign(deltaX) !== Math.sign(remainingX);
    const anchorX = reversingX ? state.currentLeft : state.targetLeft;
    state.targetLeft = clamp(anchorX + deltaX, 0, maxLeft);
  }

  if (state.rafId !== null) return;

  activeElements.add(el);

  const step = (now: number) => {
    if (!el.isConnected) {
      cancelDesktopSmoothScroll(el);
      return;
    }

    const s = activeStates.get(el);
    if (!s || s.rafId === null) return;

    // Detect external scroll intervention (scrollbar drag, ScrollToTopButton, accordion collapse, Home/End).
    if (
      Math.abs(el.scrollTop - s.lastWrittenTop) > EXTERNAL_SCROLL_TOLERANCE_PX ||
      Math.abs(el.scrollLeft - s.lastWrittenLeft) > EXTERNAL_SCROLL_TOLERANCE_PX
    ) {
      s.rafId = null;
      el.style.scrollBehavior = s.prevInlineScrollBehavior;
      activeElements.delete(el);
      return;
    }

    const liveMaxTop = getMaxScrollTop(el);
    const liveMaxLeft = getMaxScrollLeft(el);
    s.targetTop = clamp(s.targetTop, 0, liveMaxTop);
    s.targetLeft = clamp(s.targetLeft, 0, liveMaxLeft);

    const dt = Math.min(40, Math.max(4, now - s.lastFrameTime));
    s.lastFrameTime = now;
    const alpha = 1 - Math.exp(-dt / s.tauMs);

    const diffY = s.targetTop - s.currentTop;
    const diffX = s.targetLeft - s.currentLeft;

    const doneY = Math.abs(diffY) < STOP_THRESHOLD_PX;
    const doneX = Math.abs(diffX) < STOP_THRESHOLD_PX;

    s.currentTop = doneY ? s.targetTop : s.currentTop + diffY * alpha;
    s.currentLeft = doneX ? s.targetLeft : s.currentLeft + diffX * alpha;

    el.scrollTop = s.currentTop;
    el.scrollLeft = s.currentLeft;
    s.lastWrittenTop = el.scrollTop;
    s.lastWrittenLeft = el.scrollLeft;

    if (doneY && doneX) {
      s.rafId = null;
      el.style.scrollBehavior = s.prevInlineScrollBehavior;
      activeElements.delete(el);
      return;
    }

    s.rafId = window.requestAnimationFrame(step);
  };

  state.rafId = window.requestAnimationFrame(step);
}

/**
 * Enables silky inertial mouse-wheel & cursor scrolling across every scrollable list,
 * overlay, settings page, notification column, modal, and picker on the desktop layout.
 */
export function useDesktopSmoothScroll(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return undefined;

    let lastWheelAt = 0;
    let trackpadLockUntil = 0;

    const isPrecisionTrackpad = (event: WheelEvent, now: number): boolean => {
      if (event.deltaMode !== 0) {
        trackpadLockUntil = 0;
        return false;
      }

      const legacy = event as WheelEvent & { wheelDeltaY?: number; wheelDeltaX?: number };
      const absY = Math.abs(event.deltaY);
      const absX = Math.abs(event.deltaX);
      const dt = now - lastWheelAt;

      // Keep active trackpad drags and OS momentum flicks locked even through fast deltas or exact-120 wheelDelta frames.
      if (now < trackpadLockUntil) {
        trackpadLockUntil = now + TRACKPAD_LOCK_MS;
        return true;
      }

      const hasLegacyY = typeof legacy.wheelDeltaY === 'number' && legacy.wheelDeltaY !== 0;
      const hasLegacyX = typeof legacy.wheelDeltaX === 'number' && legacy.wheelDeltaX !== 0;
      const wheelY = hasLegacyY ? Math.abs(legacy.wheelDeltaY!) : 0;
      const wheelX = hasLegacyX ? Math.abs(legacy.wheelDeltaX!) : 0;

      const isDiscreteNotchY = hasLegacyY && wheelY >= 120 && wheelY % 120 === 0;
      const isDiscreteNotchX = hasLegacyX && wheelX >= 120 && wheelX % 120 === 0;

      // Diagonal two-axis panning or non-120 legacy wheelDelta unmistakably marks a trackpad even at high DPI scales.
      if (
        (absX > 0 && absY > 0) ||
        (hasLegacyY && !isDiscreteNotchY) ||
        (hasLegacyX && !isDiscreteNotchX)
      ) {
        trackpadLockUntil = now + TRACKPAD_LOCK_MS;
        return true;
      }

      if (isDiscreteNotchY || isDiscreteNotchX) {
        return false;
      }

      // Fallback when wheelDeltaX/Y is unavailable (non-Chromium/synthetic events).
      if (
        !Number.isInteger(event.deltaY) ||
        !Number.isInteger(event.deltaX) ||
        (dt < 26 && (absY < 48 || absX < 48)) ||
        (absY > 0 && absY < 40) ||
        (absX > 0 && absX < 40)
      ) {
        trackpadLockUntil = now + TRACKPAD_LOCK_MS;
        return true;
      }

      return false;
    };

    const handleWheel = (event: WheelEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey) return;
      if (shouldSkipDesktopSmoothScroll()) return;

      const now = performance.now();
      const trackpad = isPrecisionTrackpad(event, now);
      lastWheelAt = now;

      let rawX = event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX;
      let rawY = event.shiftKey && event.deltaX === 0 ? 0 : event.deltaY;
      if (trackpad && !event.shiftKey) {
        // Dampen minor unintentional sideways wobble during vertical two-finger swipes (and vice versa).
        if (Math.abs(rawY) > 6 && Math.abs(rawX) < Math.abs(rawY) * 0.25 && Math.abs(rawX) < 3) rawX = 0;
        if (Math.abs(rawX) > 6 && Math.abs(rawY) < Math.abs(rawX) * 0.25 && Math.abs(rawY) < 3) rawY = 0;
      }
      if (rawX === 0 && rawY === 0) return;

      const target = findScrollTarget(event.target, rawX, rawY);
      if (!target) return;

      const deltaY = normalizeWheelDelta(rawY, event.deltaMode, target.clientHeight);
      const deltaX = normalizeWheelDelta(rawX, event.deltaMode, target.clientWidth);
      if (Math.abs(deltaY) < 0.05 && Math.abs(deltaX) < 0.05) return;

      event.preventDefault();
      startOrUpdateAnimation(target, deltaX, deltaY, trackpad ? TRACKPAD_SMOOTH_TAU_MS : MOUSE_SMOOTH_TAU_MS);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (shouldSkipDesktopSmoothScroll()) return;

      const key = event.key;
      if (key !== 'PageDown' && key !== 'PageUp' && key !== 'Home' && key !== 'End') return;

      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        activeEl.closest('input, textarea, select, [contenteditable="true"], [role="listbox"], [role="combobox"], [role="slider"]')
      ) {
        return;
      }

      const deltaGuess = key === 'PageDown' || key === 'End' ? 1 : -1;
      let target = findScrollTarget(activeEl || document.body, 0, deltaGuess);

      // If focus sits on body/header/sidebar after switching views, fall back to the active desktop page scroller.
      if (!target && (!activeEl || activeEl === document.body || activeEl.closest('.desktop-sidebar, header'))) {
        const candidates = Array.from(
          document.querySelectorAll<HTMLElement>(
            '.desktop-page-overlay .glass-scroll-page, .desktop-main .glass-scroll-page, .records-table tbody, .notification-list',
          ),
        );
        target =
          candidates.find((el) => {
            if (el.offsetParent === null) return false;
            const check = canScrollInAxis(el, 'y', deltaGuess, activeStates.get(el));
            return check.scrollable && check.hasRoom;
          }) ?? null;
      }

      if (!target) return;

      const maxTop = getMaxScrollTop(target);
      if (maxTop <= 1) return;

      const pageStep = Math.max(160, Math.round(target.clientHeight * 0.85));
      let delta = 0;
      if (key === 'PageDown') delta = pageStep;
      else if (key === 'PageUp') delta = -pageStep;
      else if (key === 'Home') delta = -target.scrollTop;
      else if (key === 'End') delta = maxTop - target.scrollTop;

      if (Math.abs(delta) < 1) return;
      event.preventDefault();
      startOrUpdateAnimation(target, 0, delta);
    };

    window.addEventListener('wheel', handleWheel, { passive: false, capture: true });
    window.addEventListener('keydown', handleKeyDown, { capture: true });

    return () => {
      window.removeEventListener('wheel', handleWheel, { capture: true });
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      Array.from(activeElements).forEach((el) => cancelDesktopSmoothScroll(el));
    };
  }, [enabled]);
}
