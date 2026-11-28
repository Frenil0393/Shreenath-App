import { useLayoutEffect } from 'react';

let owners = 0;
let restore: (() => void) | undefined;

// A nested calendar or confirmation must not unlock its parent dialog.
export function useModalScrollLock(open: boolean) {
  useLayoutEffect(() => {
    if (!open) return;
    owners++;
    if (!restore) {
      const { body, documentElement } = document;
      const bodyOverflow = body.style.overflow;
      const htmlOverflow = documentElement.style.overflow;
      const padding = body.style.paddingRight;
      const gutter = window.innerWidth - documentElement.clientWidth;
      if (gutter > 0) body.style.paddingRight = `${parseFloat(getComputedStyle(body).paddingRight) + gutter}px`;
      body.style.overflow = 'hidden';
      documentElement.style.overflow = 'hidden';
      restore = () => {
        body.style.overflow = bodyOverflow;
        documentElement.style.overflow = htmlOverflow;
        body.style.paddingRight = padding;
      };
    }
    return () => {
      if (--owners === 0) {
        // ModalBackdrop stays mounted until the actual exit finishes.
        restore?.();
        restore = undefined;
      }
    };
  }, [open]);
}
