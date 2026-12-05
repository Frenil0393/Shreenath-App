// Shared motion curves, springs, and backdrop blur helpers.
export const APPLE_BACKDROP_MAX_BLUR = 2.5;

// Canonical sheet & navigation presentation Bezier curve.
export const APPLE_IOS_EASE = [0.32, 0.72, 0, 1] as const;

// Animate only composited properties; never animate layout dimensions.
export const interfaceTransition = { duration: 0.28, ease: APPLE_IOS_EASE };

export const mobileIosEase = APPLE_IOS_EASE;
export const mobileFluxEase = APPLE_IOS_EASE;
export const mobileExitEase = APPLE_IOS_EASE;

// Critically damped springs tuned for responsive desktop & mobile surfaces.
export const appleUnitSpring = {
  type: 'spring' as const,
  stiffness: 440,
  damping: 38,
  mass: 0.78,
  restDelta: 0.004,
  restSpeed: 0.06,
};

export const appleMotionSpring = {
  type: 'spring' as const,
  stiffness: 440,
  damping: 38,
  mass: 0.78,
  restDelta: 0.5,
  restSpeed: 4,
};

export const appleDragSnapSpring = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 32,
  mass: 0.72,
  restDelta: 0.5,
  restSpeed: 5,
};

export const appleOpenTransition = { duration: 0.28, ease: APPLE_IOS_EASE } as const;
export const appleCloseTransition = { duration: 0.22, ease: APPLE_IOS_EASE } as const;

export const mobileSpring = { type: 'spring' as const, damping: 34, stiffness: 380, mass: 0.8 };
export const mobileDrawerSpring = { type: 'spring' as const, damping: 36, stiffness: 400, mass: 0.8 };
export const mobileDialogSpring = { type: 'spring' as const, damping: 36, stiffness: 420, mass: 0.72 };
export const mobileFabSpring = { type: 'spring' as const, damping: 24, stiffness: 440, mass: 0.6 };
export const mobilePillSpring = { type: 'spring' as const, damping: 30, stiffness: 420, mass: 0.7 };

export function clamp01(value: number): number {
  return value <= 0 ? 0 : value >= 1 ? 1 : value;
}

/** Quantize backdrop blur in 0.2px steps to keep WebView and GPU passes smooth. */
export function formatBackdropBlur(progress: number, maxBlur = APPLE_BACKDROP_MAX_BLUR): string {
  if (maxBlur <= 0) return 'blur(0px)';
  const quantized = Math.round(clamp01(progress) * maxBlur * 5) / 5;
  return quantized <= 0 ? 'blur(0px)' : `blur(${quantized.toFixed(1)}px)`;
}

/**
 * Defers cold initial entrance animations until Chromium completes Frame-0 layout, focus setup,
 * and GPU layer promotion, preventing Frame-1 jumps while preserving exact spring timings (60Hz/120Hz).
 */
export function scheduleAfterColdFrame(waitForFirstPaint: boolean, onStart: () => void): () => void {
  if (!waitForFirstPaint || typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') {
    onStart();
    return () => {};
  }
  let frame = 0;
  let cancelled = false;
  frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!cancelled) onStart();
    });
  });
  return () => {
    cancelled = true;
    if (frame) cancelAnimationFrame(frame);
  };
}

/** Exponential deceleration projection for fluid gesture momentum. */
export function projectMomentum(position: number, velocity: number, decelerationRate = 0.993): number {
  return position + ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/** Decide whether a drag gesture should commit dismissal using velocity sign & momentum projection. */
export function shouldDismissDrag(
  offset: number,
  velocity: number,
  distanceThreshold = 68,
  velocityThreshold = 260,
  projectionThreshold = 110,
): boolean {
  if (offset < 4 && velocity <= velocityThreshold) return false;
  if (velocity > velocityThreshold) return true;
  if (velocity < -180) return false;
  if (velocity < -40 && offset < distanceThreshold) return false;
  return offset > distanceThreshold || projectMomentum(offset, velocity) > projectionThreshold;
}

export const mobilePageMotion = (reduced: boolean | null) => ({
  initial: { opacity: 0, y: reduced ? 0 : 8 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: reduced ? 0 : -6, transition: { duration: 0.14, ease: APPLE_IOS_EASE } },
  transition: { duration: reduced ? 0.1 : 0.24, ease: APPLE_IOS_EASE },
});
export const pageMotion = {
  initial: { opacity: 0, y: 4 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -2, transition: { duration: 0.12, ease: APPLE_IOS_EASE } },
  transition: { duration: 0.26, ease: APPLE_IOS_EASE },
};
export const tabVariants = {
  enter: (direction: number) => ({ opacity: 0, x: direction > 0 ? 20 : -20 }),
  center: { opacity: 1, x: 0 },
  exit: (direction: number) => ({ opacity: 0, x: direction > 0 ? -12 : 12, transition: { duration: 0.12, ease: APPLE_IOS_EASE } }),
};
export const pressMotion = {
  'data-motion-press': true,
  whileTap: { scale: 0.975 },
  transition: { type: 'spring' as const, stiffness: 480, damping: 32, mass: 0.6 },
};
