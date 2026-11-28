import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  animate,
  useIsPresent,
  useMotionValue,
  usePresence,
  useReducedMotion,
  useTransform,
  type AnimationPlaybackControlsWithThen,
  type MotionValue,
  type PanInfo,
} from 'motion/react';
import {
  APPLE_BACKDROP_MAX_BLUR,
  appleCloseTransition,
  appleDragSnapSpring,
  appleMotionSpring,
  appleUnitSpring,
  clamp01,
  scheduleAfterColdFrame,
  shouldDismissDrag,
} from '../utils/motion';

/** Observe accessibility transparency preferences so scrim blur drops cleanly when requested. */
export function useReducedTransparency(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-transparency: reduce)').matches ||
        window.matchMedia('(prefers-contrast: more)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const queries = [
      window.matchMedia('(prefers-reduced-transparency: reduce)'),
      window.matchMedia('(prefers-contrast: more)'),
    ];
    const update = () => setReduced(queries.some((query) => query.matches));
    update();
    queries.forEach((query) => query.addEventListener('change', update));
    return () => queries.forEach((query) => query.removeEventListener('change', update));
  }, []);

  return reduced;
}

/** Synchronize scrim opacity and progressive Gaussian blur with modal presence and live drag offset. */
export function useSyncedScrim(
  progress: MotionValue<number>,
  dragOffset?: MotionValue<number>,
  dragDismissRange = 240,
) {
  const reducedTransparency = useReducedTransparency();
  const fallbackOffset = useMotionValue(0);
  const trackedOffset = dragOffset ?? fallbackOffset;

  const effective = useTransform([progress, trackedOffset], ([p, delta]) => {
    const progressValue = clamp01(p as number);
    if (!dragOffset) return progressValue;
    const distance = Math.max(0, delta as number);
    const dragFactor = clamp01(1 - distance / dragDismissRange);
    return clamp01(progressValue * dragFactor);
  });

  const opacity = useTransform(effective, (value) => clamp01(value));
  const fixedBackdropBlur = reducedTransparency || APPLE_BACKDROP_MAX_BLUR <= 0 ? 'none' : `blur(${APPLE_BACKDROP_MAX_BLUR}px)`;

  return {
    effective,
    reducedTransparency,
    scrimStyle: {
      opacity,
      backdropFilter: fixedBackdropBlur,
      WebkitBackdropFilter: fixedBackdropBlur,
    },
  };
}

export interface DraggableSheetOptions {
  axis: 'x' | 'y';
  onClose: () => void;
  dismissible?: boolean;
  dismissRange?: number;
  distanceThreshold?: number;
  velocityThreshold?: number;
  projectionThreshold?: number;
  enterOffset?: number;
  exitOffset?: number;
  enterScale?: number;
  exitScale?: number;
}

/**
 * Shared MotionValue controller for popups and drawers supporting:
 * - Interruptible iOS spring entry and symmetric close
 * - 1:1 drag-to-dismiss with live increasing/decreasing backdrop blur
 * - Velocity handoff and snap-back when dismissal is cancelled or intercepted (e.g. unsaved form guard)
 */
export function useDraggableSheetPresence({
  axis,
  onClose,
  dismissible = true,
  dismissRange = 240,
  distanceThreshold = 68,
  velocityThreshold = 260,
  projectionThreshold = 110,
  enterOffset = 22,
  exitOffset = 20,
  enterScale = 0.95,
  exitScale = 0.95,
}: DraggableSheetOptions) {
  const [present, safeToRemove] = usePresence();
  const isPresent = useIsPresent();
  const reduced = Boolean(useReducedMotion());

  const safeRemoveRef = useRef(safeToRemove);
  safeRemoveRef.current = safeToRemove;
  const presentRef = useRef(present);
  presentRef.current = present;

  const progress = useMotionValue(0);
  const offset = useMotionValue(reduced ? 0 : enterOffset);
  const scale = useMotionValue(reduced ? 1 : enterScale);
  const opacity = useMotionValue(0);

  const activeAnims = useRef<AnimationPlaybackControlsWithThen[]>([]);
  const dragCommitted = useRef(false);
  const dragVelocity = useRef(0);
  const recoveryFrame = useRef(0);

  const stopAll = () => {
    activeAnims.current.forEach((control) => control.stop());
    activeAnims.current = [];
  };

  useLayoutEffect(() => {
    let cancelled = false;
    stopAll();
    if (recoveryFrame.current) {
      cancelAnimationFrame(recoveryFrame.current);
      recoveryFrame.current = 0;
    }

    let cancelColdSchedule = () => {};

    if (present) {
      dragCommitted.current = false;
      const coldOpen = progress.get() < 0.02;
      cancelColdSchedule = scheduleAfterColdFrame(coldOpen, () => {
        if (cancelled) return;
        const controls = reduced
          ? [
              animate(progress, 1, { duration: 0.1 }),
              animate(offset, 0, { duration: 0.1 }),
              animate(scale, 1, { duration: 0.1 }),
              animate(opacity, 1, { duration: 0.1 }),
            ]
          : [
              animate(progress, 1, appleUnitSpring),
              animate(offset, 0, appleMotionSpring),
              animate(scale, 1, appleUnitSpring),
              animate(opacity, 1, { duration: 0.2, ease: appleCloseTransition.ease }),
            ];
        activeAnims.current = controls;
      });
    } else {
      const fromDrag = dragCommitted.current && offset.get() > 12;
      const vel = fromDrag ? Math.max(0, dragVelocity.current) : 0;
      const targetOffset = reduced
        ? 0
        : fromDrag
          ? Math.max(offset.get() + 200, dismissRange + 60)
          : exitOffset;

      const controls = reduced
        ? [
            animate(progress, 0, { duration: 0.08 }),
            animate(offset, 0, { duration: 0.08 }),
            animate(scale, 1, { duration: 0.08 }),
            animate(opacity, 0, { duration: 0.08 }),
          ]
        : fromDrag
          ? [
              animate(progress, 0, { duration: 0.22, ease: appleCloseTransition.ease }),
              animate(offset, targetOffset, {
                type: 'spring',
                stiffness: 380,
                damping: 36,
                mass: 0.78,
                velocity: vel,
                restDelta: 2,
                restSpeed: 10,
              }),
              animate(opacity, 0, { duration: 0.2, ease: appleCloseTransition.ease }),
            ]
          : [
              animate(progress, 0, appleCloseTransition),
              animate(offset, targetOffset, appleCloseTransition),
              animate(scale, exitScale, appleCloseTransition),
              animate(opacity, 0, { duration: 0.18, ease: appleCloseTransition.ease }),
            ];

      activeAnims.current = controls;
      Promise.all(controls).then(
        () => {
          if (!cancelled && !presentRef.current) {
            safeRemoveRef.current?.();
          }
        },
        () => {
          /* Animation stopped due to interruption or unmount. */
        },
      );
    }

    return () => {
      cancelled = true;
      cancelColdSchedule();
      stopAll();
      if (recoveryFrame.current) {
        cancelAnimationFrame(recoveryFrame.current);
        recoveryFrame.current = 0;
      }
    };
  }, [present, reduced, enterOffset, exitOffset, enterScale, exitScale, dismissRange, progress, offset, scale, opacity]);

  const handleDragStart = () => {
    stopAll();
    progress.set(1);
    scale.set(1);
    opacity.set(1);
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (!dismissible || reduced || !presentRef.current) return;
    const livePos = Math.max(0, offset.get());
    const delta = Math.max(livePos, axis === 'x' ? info.offset.x : info.offset.y);
    const vel = axis === 'x' ? info.velocity.x : info.velocity.y;

    if (shouldDismissDrag(delta, vel, distanceThreshold, velocityThreshold, projectionThreshold)) {
      dragCommitted.current = true;
      dragVelocity.current = Math.max(0, vel);
      onClose();
      // If parent intercepted close (e.g. unsaved changes confirmation), glide smoothly back to 0.
      if (recoveryFrame.current) cancelAnimationFrame(recoveryFrame.current);
      recoveryFrame.current = requestAnimationFrame(() => {
        recoveryFrame.current = 0;
        if (presentRef.current) {
          dragCommitted.current = false;
          const snap = animate(offset, 0, { ...appleDragSnapSpring, velocity: vel });
          activeAnims.current = [snap];
        }
      });
    } else {
      dragCommitted.current = false;
      const snap = animate(offset, 0, { ...appleDragSnapSpring, velocity: vel });
      activeAnims.current = [snap];
    }
  };

  const { scrimStyle, reducedTransparency } = useSyncedScrim(progress, offset, dismissRange);

  return {
    present,
    isPresent,
    reduced,
    reducedTransparency,
    progress,
    offset,
    scale,
    opacity,
    scrimStyle,
    handleDragStart,
    handleDragEnd,
  };
}
