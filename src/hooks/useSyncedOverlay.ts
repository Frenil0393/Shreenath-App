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
 * - Interruptible spring entry and symmetric close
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
    progress.stop();
    offset.stop();
    scale.stop();
    opacity.stop();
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
      const fromDrag = dragCommitted.current;
      const clampedVel = fromDrag ? Math.min(Math.max(dragVelocity.current, 0), 2600) : 0;
      const currentPos = Math.max(0, offset.get());
      const offscreenMin =
        axis === 'x'
          ? Math.max(exitOffset, 340)
          : typeof window !== 'undefined'
            ? Math.min(Math.max(Math.round(window.innerHeight * 0.56), dismissRange + 140), 520)
            : dismissRange + 140;
      const targetOffset = reduced
        ? 0
        : fromDrag
          ? Math.max(currentPos + 170, offscreenMin)
          : exitOffset;
      const remaining = Math.max(90, targetOffset - currentPos);
      const fastFadeDuration = fromDrag
        ? Math.max(0.13, Math.min(0.22, remaining / Math.max(clampedVel * 0.9, 1050)))
        : 0.2;

      const exitTargetControls = fromDrag
        ? [
            animate(progress, 0, { duration: fastFadeDuration, ease: [0.22, 1, 0.36, 1] }),
            animate(opacity, 0, { duration: fastFadeDuration, ease: [0.22, 1, 0.36, 1] }),
          ]
        : null;

      const offsetControl = !reduced && fromDrag
        ? animate(offset, targetOffset, {
            type: 'spring',
            stiffness: 520,
            damping: 44,
            mass: 0.68,
            velocity: clampedVel,
            restDelta: 3,
            restSpeed: 24,
          })
        : null;

      const controls = reduced
        ? [
            animate(progress, 0, { duration: 0.08 }),
            animate(offset, 0, { duration: 0.08 }),
            animate(scale, 1, { duration: 0.08 }),
            animate(opacity, 0, { duration: 0.08 }),
          ]
        : fromDrag && exitTargetControls && offsetControl
          ? [...exitTargetControls, offsetControl]
          : [
              animate(progress, 0, appleCloseTransition),
              animate(offset, targetOffset, appleCloseTransition),
              animate(scale, exitScale, appleCloseTransition),
              animate(opacity, 0, { duration: 0.18, ease: appleCloseTransition.ease }),
            ];

      activeAnims.current = controls;
      // Unmount as soon as visual fade completes (never trap DOM while spring tail decays off-screen).
      const waitList = exitTargetControls ?? controls;
      Promise.all(waitList).then(
        () => {
          if (!cancelled && !presentRef.current) {
            stopAll();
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
    if (!presentRef.current) return;
    if (recoveryFrame.current) {
      cancelAnimationFrame(recoveryFrame.current);
      recoveryFrame.current = 0;
    }
    dragCommitted.current = false;
    stopAll();
    progress.set(1);
    scale.set(1);
    opacity.set(1);
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (!dismissible || reduced || !presentRef.current) return;
    const livePos = Math.max(0, offset.get());
    const gestureOffset = axis === 'x' ? info.offset.x : info.offset.y;
    const delta = Math.max(livePos, gestureOffset);
    const vel = axis === 'x' ? info.velocity.x : info.velocity.y;
    const safeVel = Math.max(-1800, Math.min(2600, vel));

    if (shouldDismissDrag(delta, safeVel, distanceThreshold, velocityThreshold, projectionThreshold)) {
      dragCommitted.current = true;
      dragVelocity.current = Math.max(0, safeVel);
      onClose();
      // If parent intercepted close (e.g. unsaved changes confirmation), glide smoothly back to 0.
      if (recoveryFrame.current) cancelAnimationFrame(recoveryFrame.current);
      recoveryFrame.current = requestAnimationFrame(() => {
        recoveryFrame.current = 0;
        if (presentRef.current) {
          dragCommitted.current = false;
          const snap = animate(offset, 0, { ...appleDragSnapSpring, velocity: safeVel });
          activeAnims.current = [snap];
        }
      });
    } else {
      dragCommitted.current = false;
      const snap = animate(offset, 0, { ...appleDragSnapSpring, velocity: safeVel });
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
