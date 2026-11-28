import { useLayoutEffect, useRef, type HTMLAttributes, type RefObject, type SyntheticEvent } from 'react';
import {
  animate,
  motion,
  useMotionValue,
  usePresence,
  useReducedMotion,
  type AnimationPlaybackControlsWithThen,
} from 'motion/react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useModalScrollLock } from '../hooks/useModalScrollLock';
import { useSyncedScrim } from '../hooks/useSyncedOverlay';
import { appleCloseTransition, appleUnitSpring, clamp01, scheduleAfterColdFrame } from '../utils/motion';

type Props = HTMLAttributes<HTMLDivElement> & { dialogRef?: RefObject<HTMLElement> };

// One owner for enter/exit sync. Progress drives scrim blur (0 -> 6px), scrim opacity,
// and panel entrance/exit curves together while remaining cleanly interruptible.
export default function ModalBackdrop({ children, className = '', dialogRef, ...props }: Props) {
  const layer = useRef<HTMLDivElement>(null);
  const progress = useMotionValue(0);
  const [present, safeToRemove] = usePresence();
  const remove = useRef(safeToRemove);
  remove.current = safeToRemove;
  const presentRef = useRef(present);
  presentRef.current = present;
  const reducedMotion = Boolean(useReducedMotion());
  const { scrimStyle } = useSyncedScrim(progress);

  useModalScrollLock(true);
  useDialogFocus(Boolean(dialogRef), dialogRef ?? layer);

  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const update = () => layer.current?.style.setProperty('--dialog-height', `${viewport?.height ?? window.innerHeight}px`);
    update();
    viewport?.addEventListener('resize', update);
    return () => viewport?.removeEventListener('resize', update);
  }, []);

  useLayoutEffect(() => {
    const root = layer.current;
    if (!root) return;
    const panel = root.querySelector<HTMLElement>(':scope > [role="dialog"], :scope > [role="alertdialog"]');
    const sheet =
      window.matchMedia('(max-width: 1023px)').matches &&
      (root.classList.contains('desktop-form-backdrop') || root.classList.contains('glass-dialog-backdrop'));

    const applyPanelFrame = (raw: number, settled: boolean) => {
      if (!panel) return;
      const v = clamp01(raw);
      panel.style.opacity = v.toFixed(4);
      if (reducedMotion || (settled && v >= 0.999)) {
        panel.style.transform = 'none';
        panel.style.willChange = 'auto';
        return;
      }
      panel.style.willChange = 'transform, opacity';
      const rise = sheet ? (1 - v) * 24 : (1 - v) * 12;
      const scale = sheet ? 1 : 0.955 + 0.045 * v;
      panel.style.transform = `translate3d(0, ${rise.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    };

    applyPanelFrame(progress.get(), false);
    const unsubscribe = progress.on('change', (v) => applyPanelFrame(v, false));

    let cancelled = false;
    let control: AnimationPlaybackControlsWithThen | null = null;
    const transition = reducedMotion
      ? { duration: 0.08 }
      : present
        ? appleUnitSpring
        : appleCloseTransition;
    const coldOpen = present && progress.get() < 0.02;

    const cancelColdSchedule = scheduleAfterColdFrame(coldOpen, () => {
      if (cancelled) return;
      control = animate(progress, present ? 1 : 0, transition);
      control.then(
        () => {
          if (cancelled) return;
          applyPanelFrame(present ? 1 : 0, true);
          if (!presentRef.current) {
            remove.current?.();
          }
        },
        () => {
          /* Interrupted by reopen or unmount; live MotionValue value is preserved automatically. */
        },
      );
    });

    return () => {
      cancelled = true;
      cancelColdSchedule();
      unsubscribe();
      control?.stop();
    };
  }, [present, reducedMotion, progress]);

  const guardExit = (event: SyntheticEvent) => {
    if (present) return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div
      {...props}
      ref={layer}
      className={'modal-layer ' + className}
      data-state={present ? 'open' : 'closing'}
      onClickCapture={guardExit}
      onPointerDownCapture={guardExit}
      onKeyDownCapture={guardExit}
    >
      <motion.div className="modal-scrim" aria-hidden="true" style={scrimStyle} />
      {children}
    </div>
  );
}
