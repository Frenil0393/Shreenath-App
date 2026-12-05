import { useEffect, type RefObject } from 'react';

export function useDialogFocus(open: boolean, panel: RefObject<HTMLElement>) {
  useEffect(() => {
    if (!open) return;
    const node = panel.current;
    if (!node) return;
    const prior = document.activeElement as HTMLElement | null;
    node.focus({ preventScroll: true });
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !node.contains(document.activeElement)) return;
      const scope = node.querySelector<HTMLElement>('[role="dialog"]') ?? node;
      const controls = scope.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), [tabindex="0"]',
      );
      if (!controls.length) return;
      const first = controls[0],
        last = controls[controls.length - 1];
      if (!scope.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus({ preventScroll: true });
        return;
      }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === node)) {
        event.preventDefault();
        last.focus({ preventScroll: true });
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    node.addEventListener('keydown', trap);
    return () => {
      node.removeEventListener('keydown', trap);
      const isTouch =
        typeof window !== 'undefined' && window.matchMedia?.('(max-width: 1023px)').matches;
      const focusInsideDialog = node.contains(document.activeElement) || document.activeElement === document.body;
      if (
        focusInsideDialog &&
        prior?.isConnected &&
        !(isTouch && prior.matches('input, textarea, select'))
      ) {
        prior.focus({ preventScroll: true });
      }
    };
  }, [open, panel]);
}
