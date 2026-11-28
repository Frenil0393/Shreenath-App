import { useRef, useCallback } from 'react';

/**
 * Hook that hides a toolbar when the user scrolls down and reveals it when
 * they scroll back up. Uses requestAnimationFrame to stay on the main thread
 * without layout thrash.
 *
 * Options:
 *   bodyClass — a CSS class toggled on document.body in sync with hide/show,
 *               so sibling elements (tab bar, shaders) can react via CSS.
 *
 * Usage:
 *   const toolbarRef = useRef<HTMLDivElement>(null);
 *   const { onScroll, forceShow, reset } = useScrollHideToolbar(toolbarRef, { bodyClass: 'scroll-hiding' });
 *   // attach onScroll to the scroll container's onScroll prop
 *   // attach toolbarRef to the toolbar div
 */
export function useScrollHideToolbar(
  toolbarRef: React.RefObject<HTMLElement | null>,
  options?: { bodyClass?: string },
) {
  const lastScrollY = useRef(0);
  const ticking = useRef(false);
  const hidden = useRef(false);
  const bodyClass = options?.bodyClass;

  const setHidden = (nextHidden: boolean) => {
    const toolbar = toolbarRef.current;
    if (nextHidden === hidden.current) return;
    hidden.current = nextHidden;

    if (toolbar) {
      // Enable transition ONLY during this deliberate scroll-hide/show animation.
      // The toolbar normally has NO transition on transform so it tracks the keyboard
      // pixel-perfectly (zero lag). We briefly enable it here for the scroll animation,
      // then remove the class after the transition finishes.
      toolbar.classList.add('is-scroll-animating');
      const cleanup = () => toolbar.classList.remove('is-scroll-animating');
      toolbar.addEventListener('transitionend', cleanup, { once: true });
      // Safety fallback in case transitionend doesn't fire
      window.setTimeout(cleanup, 400);

      if (nextHidden) toolbar.setAttribute('data-scroll-hidden', 'true');
      else toolbar.removeAttribute('data-scroll-hidden');
    }
    if (bodyClass) {
      if (nextHidden) document.body.classList.add(bodyClass);
      else document.body.classList.remove(bodyClass);
    }
  };

  const onScroll = useCallback(
    (e: React.UIEvent<HTMLElement>) => {
      const container = e.currentTarget as HTMLElement;
      if (ticking.current) return;
      ticking.current = true;

      window.requestAnimationFrame(() => {
        ticking.current = false;
        const currentY = container.scrollTop;
        const delta = currentY - lastScrollY.current;

        // Dead-zone: ignore micro-jitter under 6 px
        if (Math.abs(delta) < 6) {
          lastScrollY.current = currentY;
          return;
        }

        if (delta > 0 && currentY > 40 && !hidden.current) {
          setHidden(true);   // Scrolling down — hide
        } else if (delta < 0 && hidden.current) {
          setHidden(false);  // Scrolling up — show
        }

        lastScrollY.current = currentY;
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toolbarRef, bodyClass],
  );

  /** Call this whenever the keyboard opens so the toolbar is always visible while typing */
  const forceShow = useCallback(() => {
    if (hidden.current) setHidden(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toolbarRef, bodyClass]);

  /** Reset state (e.g. when page/tab changes) */
  const reset = useCallback(() => {
    setHidden(false);
    lastScrollY.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toolbarRef, bodyClass]);

  return { onScroll, forceShow, reset };
}
