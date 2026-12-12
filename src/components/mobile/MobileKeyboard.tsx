import { useEffect, useRef } from 'react';

/**
 * MobileKeyboard — single source of truth for keyboard-aware UI on mobile.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * ARCHITECTURE — why this works and why previous approaches failed
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * PROBLEM: The search-bar toolbar sits at a CSS `bottom` value that includes
 * the tab-bar height + safe-area-inset (≈ 73–107px). If we naively apply
 * `translateY(-keyboardHeight)` the toolbar moves up correctly BUT there is
 * a gap equal to its resting bottom offset between the toolbar and the
 * keyboard top.
 *
 * PREVIOUS FAILED APPROACHES:
 *   1. Sentinel element to measure bottom: unreliable, `var()` in inline
 *      styles may not resolve in all WebView versions, returned 0.
 *   2. `window.scrollTo(0,0)` inside rAF: fights WebView scroll management
 *      every frame, causes jitter/flicker.
 *   3. Single CSS variable `--toolbar-kb-offset` shared across all toolbars
 *      with different resting bottoms: impossible to satisfy all at once.
 *
 * NEW DESIGN — zero-gap, pixel-perfect:
 *
 *   • Toolbars are repositioned to `bottom: 0` in CSS.
 *   • Their resting visual position is supplied by a CSS variable
 *     `--m-toolbar-rest-{name}` which is a *negative* translateY offset
 *     that places them in the correct visual position above the tab bar.
 *     e.g. record toolbar: --m-toolbar-rest-record = -(73px + safeArea)
 *
 *   • The JS (here) only sets ONE variable: `--m-kb-height` = current
 *     keyboard height in pixels (0 when hidden).
 *
 *   • CSS does the rest:
 *       transform: translateY(calc(var(--m-toolbar-rest-X) - var(--m-kb-height, 0px)))
 *
 *     When keyboard is closed: translateY(rest + 0) → correct resting position.
 *     When keyboard is open:   translateY(rest - kbH) → toolbar sits exactly
 *       on top of keyboard because the bar started at bottom:0 and moved up kbH.
 *
 *   • NO transition on transform during keyboard tracking. The smooth
 *     animation comes from the keyboard itself (OS-level animation).
 *
 *   • body scroll is already prevented by `overflow: hidden` on the root,
 *     so we do NOT call window.scrollTo().
 *
 * SCROLL INTO VIEW:
 *   Form fields in dialogs (not toolbar search inputs) are scrolled into the
 *   visible area after the keyboard settles.
 *
 * VARIABLES SET:
 *   --m-kb-height  : keyboard height in px (0 when no keyboard)
 *   --vv-height    : current visualViewport.height (for dialog max-height)
 */
export default function MobileKeyboard({ onFocusChange }: { onFocusChange: (value: boolean) => void }) {
  // Stable ref for the viewport baseline (height with no keyboard open)
  const baselineRef = useRef(0);
  const rafRef = useRef<number | null>(null);

  // ── Viewport baseline initialisation ───────────────────────────────────
  useEffect(() => {
    const vv = window.visualViewport;

    const initBaseline = () => {
      const h = vv ? vv.height + (vv.offsetTop || 0) : window.innerHeight;
      baselineRef.current = h;
      // Initialise variables immediately so CSS reflects correct state before
      // the first keyboard open
      document.documentElement.style.setProperty('--m-kb-height', '0px');
      document.documentElement.style.setProperty('--vv-height', `${vv ? vv.height : window.innerHeight}px`);
    };

    initBaseline();

    // Re-calibrate on window resize (orientation change) when keyboard is closed
    const onWindowResize = () => {
      // Only update baseline if keyboard is not currently showing
      const current = vv ? vv.height + (vv.offsetTop || 0) : window.innerHeight;
      const kbNow = Math.max(0, baselineRef.current - current);
      if (kbNow < 50) {
        baselineRef.current = current;
        document.documentElement.style.setProperty('--vv-height', `${vv ? vv.height : window.innerHeight}px`);
      }
    };

    window.addEventListener('resize', onWindowResize, { passive: true });
    return () => window.removeEventListener('resize', onWindowResize);
  }, []);

  // ── Main keyboard / focus / scroll effect ─────────────────────────────
  useEffect(() => {
    let scrollTimer: number | undefined;

    // ── Scroll helper ────────────────────────────────────────────────────
    const scrollIntoViewIfNeeded = (field: HTMLElement) => {
      // Never auto-scroll the toolbar search inputs — they handle their own positioning
      if (field.closest('.m-record-toolbar, .m-notification-toolbar, .m-pending-toolbar, .m-ledger-toolbar, .glass-search')) return;

      let container = field.parentElement;
      while (container && !/(auto|scroll)/.test(getComputedStyle(container).overflowY)) {
        container = container.parentElement;
      }
      if (!container) return;

      const vv = window.visualViewport;
      const bounds = field.getBoundingClientRect();
      const area = container.getBoundingClientRect();
      const top = Math.max(area.top, vv?.offsetTop ?? 0) + 12;
      const bottom = Math.min(area.bottom, (vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight)) - 12;
      const delta = bounds.bottom > bottom ? bounds.bottom - bottom : bounds.top < top ? bounds.top - top : 0;

      if (delta && Math.abs(delta) > 6) {
        try {
          container.scrollBy({ top: delta, behavior: 'smooth' });
        } catch {
          container.scrollTop += delta;
        }
      }
    };

    const scheduleScroll = (field: HTMLElement, delay = 200) => {
      if (scrollTimer) window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(() => {
        if (document.activeElement === field && field.isConnected) {
          scrollIntoViewIfNeeded(field);
        }
      }, delay);
    };

    // ── Focus in / out ────────────────────────────────────────────────────
    const isEditableField = (el: Element | null): el is HTMLElement =>
      Boolean(
        el?.isConnected &&
        (el.matches('input:not([type="hidden"]):not([readonly]), textarea:not([readonly]), [contenteditable="true"]'))
      );

    const handleFocusIn = (event: FocusEvent) => {
      const field = event.target as HTMLElement | null;
      if (!isEditableField(field)) return;
      onFocusChange(true);
      document.body.classList.add('search-focused');
      scheduleScroll(field, 250);
    };

    const handleFocusOut = () => {
      // Slight delay so we don't flicker if focus moves between fields
      window.setTimeout(() => {
        if (!isEditableField(document.activeElement)) {
          onFocusChange(false);
          document.body.classList.remove('search-focused');
        }
      }, 50);
    };

    // ── Core keyboard offset tracking ─────────────────────────────────────
    //
    // We update --m-kb-height on EVERY visualViewport resize event,
    // synchronised to the display refresh via requestAnimationFrame.
    // No debounce. No threshold. No CSS transition on transform.
    //
    // The CSS does the layout math:
    //   transform: translateY(calc(var(--m-toolbar-rest-X) - var(--m-kb-height, 0px)))
    //
    // When kb=0:   translateY(rest - 0) → toolbar sits at resting position above tab bar
    // When kb=NNN: translateY(rest - NNN) → toolbar sits flush above keyboard
    //
    // This is mathematically zero-gap because the toolbar's bottom is 0 in CSS,
    // and we move it up by exactly the keyboard height.
    //
    const updateKeyboardHeight = () => {
      if (rafRef.current !== null) return; // already scheduled this frame
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const vv = window.visualViewport;
        if (!vv) return;

        const currentH = vv.height + (vv.offsetTop || 0);
        const baseline = baselineRef.current || currentH;

        const rawKb = Math.max(0, baseline - currentH);
        const kbHeight = rawKb < 30 ? 0 : rawKb;

        // When keyboard is fully gone, re-lock baseline to current height and clean up focus/attributes
        if (kbHeight === 0) {
          baselineRef.current = currentH;
          document.body.removeAttribute('data-keyboard');
          document.body.classList.remove('search-focused');
          onFocusChange(false);
          const active = document.activeElement;
          if (
            active instanceof HTMLElement &&
            (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)
          ) {
            active.blur();
          }
          window.dispatchEvent(new CustomEvent('mobile-search-focus', { detail: false }));
        } else {
          document.body.setAttribute('data-keyboard', 'true');
        }

        document.documentElement.style.setProperty('--m-kb-height', `${kbHeight}px`);
        document.documentElement.style.setProperty('--vv-height', `${vv.height}px`);
      });
    };

    const handleViewportResize = () => {
      // 1. Update keyboard height immediately (pixel-perfect tracking)
      updateKeyboardHeight();
    };

    // ── Mutation observer — reset if no editable is focused ─────────────
    const observer = new MutationObserver(() => {
      if (!isEditableField(document.activeElement)) onFocusChange(false);
    });

    // ── Dismiss handler ──────────────────────────────────────────────────
    const handleDismiss = () => {
      if (scrollTimer) {
        window.clearTimeout(scrollTimer);
        scrollTimer = undefined;
      }
      onFocusChange(false);
      document.body.classList.remove('search-focused');
      document.body.removeAttribute('data-keyboard');
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)
      ) {
        active.blur();
      }
      window.dispatchEvent(new CustomEvent('mobile-search-focus', { detail: false }));
      // Immediately reset offset when keyboard is explicitly dismissed
      document.documentElement.style.setProperty('--m-kb-height', '0px');
      const vv = window.visualViewport;
      const h = vv ? vv.height + (vv.offsetTop || 0) : window.innerHeight;
      baselineRef.current = h;
      document.documentElement.style.setProperty('--vv-height', `${vv ? vv.height : window.innerHeight}px`);
    };

    const preventWindowScroll = () => {
      if (window.scrollY !== 0 || document.documentElement.scrollTop !== 0) {
        window.scrollTo(0, 0);
        document.documentElement.scrollTop = 0;
      }
    };

    const cancelScroll = () => {
      if (scrollTimer) {
        window.clearTimeout(scrollTimer);
        scrollTimer = undefined;
      }
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    window.addEventListener('touchstart', cancelScroll, { passive: true });
    window.addEventListener('scroll', preventWindowScroll, { passive: true });
    window.addEventListener('mobile-keyboard-dismiss', handleDismiss);
    window.visualViewport?.addEventListener('resize', handleViewportResize, { passive: true });
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      if (scrollTimer) window.clearTimeout(scrollTimer);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      window.removeEventListener('touchstart', cancelScroll);
      window.removeEventListener('scroll', preventWindowScroll);
      window.removeEventListener('mobile-keyboard-dismiss', handleDismiss);
      window.visualViewport?.removeEventListener('resize', handleViewportResize);
      observer.disconnect();
      onFocusChange(false);
      // Reset on unmount
      document.documentElement.style.setProperty('--m-kb-height', '0px');
    };
  }, [onFocusChange]);

  return null;
}
