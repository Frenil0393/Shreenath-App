import { ReactNode, RefObject, useLayoutEffect, useRef, useState } from 'react';
import { cancelDesktopSmoothScroll } from '../hooks/useDesktopSmoothScroll';

const EXPAND_DURATION_MS = 560;
const SHRINK_DURATION_MS = 580;
const SCROLL_TOP_COMFORT_PX = 16;

// Balanced Apple iOS/macOS ease-in-out curve: avoids front-loaded collapse snaps
// and distributes motion evenly before gliding into rest.
const BEZIER_P1X = 0.38;
const BEZIER_P1Y = 0.0;
const BEZIER_P2X = 0.28;
const BEZIER_P2Y = 1.0;

function sampleCurve(t: number, p1: number, p2: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * t * p1 + 3 * inv * t * t * p2 + t * t * t;
}

function sampleCurveDerivative(t: number, p1: number, p2: number): number {
  const inv = 1 - t;
  return 3 * inv * inv * p1 + 6 * inv * t * (p2 - p1) + 3 * t * t * (1 - p2);
}

function easeIOS(progress: number): number {
  const x = Math.min(1, Math.max(0, progress));
  if (x === 0 || x === 1) return x;

  let t = x;
  for (let i = 0; i < 6; i += 1) {
    const err = sampleCurve(t, BEZIER_P1X, BEZIER_P2X) - x;
    if (Math.abs(err) < 1e-5) break;
    const d = sampleCurveDerivative(t, BEZIER_P1X, BEZIER_P2X);
    if (Math.abs(d) < 1e-6) break;
    t -= err / d;
  }

  let lo = 0;
  let hi = 1;
  if (t < 0 || t > 1 || Math.abs(sampleCurve(t, BEZIER_P1X, BEZIER_P2X) - x) > 1e-4) {
    t = x;
    for (let i = 0; i < 12; i += 1) {
      const currentX = sampleCurve(t, BEZIER_P1X, BEZIER_P2X);
      if (Math.abs(currentX - x) < 1e-5) break;
      if (x > currentX) lo = t;
      else hi = t;
      t = (lo + hi) * 0.5;
    }
  }

  return Math.min(1, Math.max(0, sampleCurve(t, BEZIER_P1Y, BEZIER_P2Y)));
}

function shouldSkipMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  // Preserve full animations on Windows 7 (matching MotionConfig reducedMotion="never").
  if (document.documentElement.dataset.win7 === 'true') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function findScrollContainer(el: HTMLElement | null): HTMLElement | null {
  let current = el?.parentElement ?? null;
  while (current && current !== document.body && current !== document.documentElement) {
    const style = window.getComputedStyle(current);
    const overflowY = style.overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') &&
        current.scrollHeight > current.clientHeight + 1) {
      return current;
    }
    current = current.parentElement;
  }
  return (document.scrollingElement as HTMLElement | null) ?? null;
}

interface SmoothAccordionProps {
  isOpen: boolean;
  className?: string;
  scrollAnchorRef?: RefObject<HTMLElement>;
  children: ReactNode;
}

export default function SmoothAccordion({
  isOpen,
  className = '',
  scrollAnchorRef,
  children,
}: SmoothAccordionProps) {
  const [shouldRender, setShouldRender] = useState(isOpen);
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const rafIdRef = useRef<number | null>(null);
  const currentHeightRef = useRef<number>(0);
  const activeModeRef = useRef<'idle' | 'expanding' | 'shrinking'>('idle');
  const initializedRef = useRef(false);

  const cancelAnimation = () => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  };

  useLayoutEffect(() => {
    return () => cancelAnimation();
  }, []);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;

    if (!initializedRef.current) {
      initializedRef.current = true;
      outer.style.height = isOpen ? 'auto' : '0px';
      currentHeightRef.current = isOpen ? outer.getBoundingClientRect().height : 0;
      return;
    }

    if (isOpen && !shouldRender) {
      outer.style.height = `${Math.max(0, currentHeightRef.current).toFixed(2)}px`;
      setShouldRender(true);
      return;
    }

    const inner = innerRef.current;
    cancelAnimation();

    if (shouldSkipMotion()) {
      if (isOpen) {
        outer.style.height = 'auto';
        outer.style.willChange = '';
        if (inner) {
          inner.style.opacity = '1';
          inner.style.transform = 'none';
          inner.style.willChange = '';
        }
        currentHeightRef.current = inner?.scrollHeight ?? outer.scrollHeight;
      } else {
        outer.style.height = '0px';
        outer.style.willChange = '';
        currentHeightRef.current = 0;
        setShouldRender(false);
      }
      activeModeRef.current = 'idle';
      return;
    }

    if (isOpen) {
      if (!inner) return;

      const measuredNow = outer.style.height === 'auto'
        ? outer.getBoundingClientRect().height
        : currentHeightRef.current;
      const startH = Math.max(0, measuredNow);
      const targetH = Math.max(0, inner.scrollHeight);

      if (Math.abs(targetH - startH) < 0.5) {
        outer.style.height = 'auto';
        inner.style.opacity = '1';
        inner.style.transform = 'none';
        currentHeightRef.current = targetH;
        activeModeRef.current = 'idle';
        return;
      }

      const startOpacity = startH > 0 && inner.style.opacity
        ? Math.min(1, Math.max(0.2, parseFloat(inner.style.opacity) || 0.2))
        : 0.2;

      activeModeRef.current = 'expanding';
      outer.style.height = `${startH.toFixed(2)}px`;
      outer.style.willChange = 'height';
      inner.style.opacity = String(startOpacity);
      inner.style.transform = `translate3d(0, ${(-8 * (1 - startH / Math.max(1, targetH))).toFixed(2)}px, 0)`;
      inner.style.willChange = 'transform, opacity';

      let startTime: number | null = null;
      const tick = (now: number) => {
        if (startTime === null) startTime = now;
        const rawProgress = Math.min(1, (now - startTime) / EXPAND_DURATION_MS);
        const p = easeIOS(rawProgress);
        const h = startH + (targetH - startH) * p;
        const opacity = startOpacity + (1 - startOpacity) * Math.min(1, p * 1.4);
        const translateY = -8 * (1 - p);

        currentHeightRef.current = h;
        outer.style.height = `${h.toFixed(2)}px`;
        inner.style.opacity = opacity.toFixed(3);
        inner.style.transform = `translate3d(0, ${translateY.toFixed(2)}px, 0)`;

        if (rawProgress < 1) {
          rafIdRef.current = window.requestAnimationFrame(tick);
        } else {
          rafIdRef.current = null;
          activeModeRef.current = 'idle';
          currentHeightRef.current = targetH;
          outer.style.height = 'auto';
          outer.style.willChange = '';
          inner.style.opacity = '1';
          inner.style.transform = 'none';
          inner.style.willChange = '';
        }
      };

      rafIdRef.current = window.requestAnimationFrame(tick);
      return;
    }

    // Shrinking branch (isOpen === false)
    if (!shouldRender) {
      outer.style.height = '0px';
      currentHeightRef.current = 0;
      activeModeRef.current = 'idle';
      return;
    }

    const startH = outer.style.height === 'auto' || outer.style.height === ''
      ? Math.max(outer.getBoundingClientRect().height, inner?.scrollHeight ?? 0)
      : Math.max(0, currentHeightRef.current || outer.getBoundingClientRect().height);

    if (startH < 0.5) {
      outer.style.height = '0px';
      outer.style.willChange = '';
      currentHeightRef.current = 0;
      activeModeRef.current = 'idle';
      setShouldRender(false);
      return;
    }

    const scrollEl = findScrollContainer(outer);
    const startScrollTop = scrollEl ? scrollEl.scrollTop : 0;
    let targetScrollTop = startScrollTop;

    if (scrollEl) {
      const expandedMaxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      const collapsedMaxScroll = Math.max(0, expandedMaxScroll - startH);
      const anchor = scrollAnchorRef?.current ?? outer;
      const isDocScroll = scrollEl === document.scrollingElement;
      const scrollRectTop = isDocScroll ? 0 : scrollEl.getBoundingClientRect().top;
      const scrollPaddingTop = isDocScroll
        ? 0
        : (parseFloat(window.getComputedStyle(scrollEl).paddingTop) || 0);
      let topComfortPx = Math.max(SCROLL_TOP_COMFORT_PX, scrollPaddingTop + 12);

      // If a fixed mobile header overlaps the scroll viewport, clear it cleanly.
      const mobileHeader = document.querySelector<HTMLElement>('.m-header');
      if (mobileHeader && window.getComputedStyle(mobileHeader).display !== 'none') {
        const headerBottom = mobileHeader.getBoundingClientRect().bottom;
        if (headerBottom > scrollRectTop) {
          topComfortPx = Math.max(topComfortPx, headerBottom - scrollRectTop + 14);
        }
      }

      const anchorTopRel = anchor.getBoundingClientRect().top - scrollRectTop;

      // When scrolled past the section header (e.g. clicking Show Less near the bottom),
      // glide scrollTop back into view in lockstep with height so Show Less -> View All
      // rises smoothly from the bottom edge instead of shooting off-screen upward.
      const desiredScrollTop = anchorTopRel < topComfortPx
        ? Math.max(0, startScrollTop + anchorTopRel - topComfortPx)
        : startScrollTop;

      targetScrollTop = Math.min(collapsedMaxScroll, desiredScrollTop);
    }

    const scrollDelta = targetScrollTop - startScrollTop;
    const hasScrollSync = scrollEl !== null && Math.abs(scrollDelta) > 0.5;
    if (hasScrollSync && scrollEl) {
      cancelDesktopSmoothScroll(scrollEl);
    }

    activeModeRef.current = 'shrinking';
    outer.style.height = `${startH.toFixed(2)}px`;
    outer.style.willChange = 'height';
    if (inner) {
      inner.style.opacity = inner.style.opacity || '1';
      inner.style.transform = inner.style.transform || 'translate3d(0, 0px, 0)';
      inner.style.willChange = 'transform, opacity';
    }

    let startTime: number | null = null;
    const tick = (now: number) => {
      if (startTime === null) startTime = now;
      const rawProgress = Math.min(1, (now - startTime) / SHRINK_DURATION_MS);
      const p = easeIOS(rawProgress);
      const h = startH * (1 - p);

      currentHeightRef.current = h;
      outer.style.height = `${h.toFixed(2)}px`;

      if (hasScrollSync && scrollEl) {
        scrollEl.scrollTop = startScrollTop + scrollDelta * p;
      }

      if (inner) {
        const tailFade = p > 0.55 ? 1 - ((p - 0.55) / 0.45) * 0.78 : 1;
        inner.style.opacity = Math.max(0.22, tailFade).toFixed(3);
        inner.style.transform = `translate3d(0, ${(-6 * p).toFixed(2)}px, 0)`;
      }

      if (rawProgress < 1) {
        rafIdRef.current = window.requestAnimationFrame(tick);
      } else {
        rafIdRef.current = null;
        activeModeRef.current = 'idle';
        currentHeightRef.current = 0;
        outer.style.height = '0px';
        outer.style.willChange = '';
        if (hasScrollSync && scrollEl) {
          scrollEl.scrollTop = targetScrollTop;
        }
        if (inner) {
          inner.style.willChange = '';
        }
        setShouldRender(false);
      }
    };

    rafIdRef.current = window.requestAnimationFrame(tick);
  }, [isOpen, shouldRender]);

  return (
    <div
      ref={outerRef}
      className={className}
      style={{
        overflow: 'hidden',
        overflowAnchor: 'none',
      }}
      aria-hidden={!isOpen}
    >
      {shouldRender && <div ref={innerRef}>{children}</div>}
    </div>
  );
}
