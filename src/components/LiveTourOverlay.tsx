import IosSelect from './IosSelect';
import Check from './icons/Checkmark';
import ProgressBar from './ProgressBar';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';
import { useModalScrollLock } from '../hooks/useModalScrollLock';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useReducedTransparency } from '../hooks/useSyncedOverlay';
import { APPLE_IOS_EASE, appleMotionSpring, formatBackdropBlur } from '../utils/motion';

export interface LiveTourStep {
  id: string;
  title: string;
  description: string;
  chapter?: string;
  page?: 'dashboard' | 'record' | 'instant' | 'notifications' | 'openwa' | 'settings' | 'pending' | 'ledger';
  placement?: 'top' | 'bottom' | 'left' | 'right';
}
interface Props {
  isOpen: boolean;
  steps: LiveTourStep[];
  onClose: () => void;
  onStepChange?: (id: string | null, index: number) => void;
  refreshKey?: number;
}
type Bounds = { x: number; y: number; width: number; height: number };
type SpringChannel = { value: number; velocity: number };
type SpotlightSpringState = {
  initialized: boolean;
  x: SpringChannel;
  y: SpringChannel;
  width: SpringChannel;
  height: SpringChannel;
  opacity: SpringChannel;
  dest: Bounds | null;
  frame: number;
  lastTime: number;
};

// Analytical critically damped spring (~290ms settle, zero overshoot, refresh-rate independent).
const SPOTLIGHT_OMEGA = 24;
const OPACITY_OMEGA = 21;
const MISSING_TARGET_GRACE_MS = 220;
const RECT_SETTLE_EPSILON = 0.25;
const VELOCITY_SETTLE_EPSILON = 0.6;
const OPACITY_SETTLE_EPSILON = 0.006;

function stepCriticallyDamped(ch: SpringChannel, target: number, omega: number, dt: number): boolean {
  const displacement = ch.value - target;
  const decay = Math.exp(-omega * dt);
  const combined = ch.velocity + omega * displacement;
  ch.value = target + decay * (displacement + combined * dt);
  ch.velocity = decay * (ch.velocity - combined * omega * dt);
  return Math.abs(ch.value - target) > RECT_SETTLE_EPSILON || Math.abs(ch.velocity) > VELOCITY_SETTLE_EPSILON;
}

function stepOpacityDamped(ch: SpringChannel, target: number, dt: number): boolean {
  const displacement = ch.value - target;
  const decay = Math.exp(-OPACITY_OMEGA * dt);
  const combined = ch.velocity + OPACITY_OMEGA * displacement;
  ch.value = Math.max(0, Math.min(1, target + decay * (displacement + combined * dt)));
  ch.velocity = decay * (ch.velocity - combined * OPACITY_OMEGA * dt);
  return Math.abs(ch.value - target) > OPACITY_SETTLE_EPSILON || Math.abs(ch.velocity) > 0.02;
}

function createSpringState(): SpotlightSpringState {
  return {
    initialized: false,
    x: { value: 0, velocity: 0 },
    y: { value: 0, velocity: 0 },
    width: { value: 0, velocity: 0 },
    height: { value: 0, velocity: 0 },
    opacity: { value: 0, velocity: 0 },
    dest: null,
    frame: 0,
    lastTime: 0,
  };
}

function buildCutoutPath(vw: number, vh: number, bx: number, by: number, bw: number, bh: number): string {
  const r = Math.max(0, Math.min(18, bw / 2, bh / 2));
  const fx = bx.toFixed(1);
  const fy = by.toFixed(1);
  const fw = bw.toFixed(1);
  const fh = bh.toFixed(1);
  if (r < 0.5) {
    return `path(evenodd, "M 0 0 H ${vw} V ${vh} H 0 Z M ${fx} ${fy} H ${(bx + bw).toFixed(1)} V ${(by + bh).toFixed(1)} H ${fx} Z")`;
  }
  const rx = r.toFixed(1);
  const x1 = (bx + r).toFixed(1);
  const x2 = (bx + bw - r).toFixed(1);
  const y1 = (by + r).toFixed(1);
  const y2 = (by + bh - r).toFixed(1);
  const right = (bx + bw).toFixed(1);
  const bottom = (by + bh).toFixed(1);
  void fw;
  void fh;
  return `path(evenodd, "M 0 0 H ${vw} V ${vh} H 0 Z M ${x1} ${fy} H ${x2} A ${rx} ${rx} 0 0 1 ${right} ${y1} V ${y2} A ${rx} ${rx} 0 0 1 ${x2} ${bottom} H ${x1} A ${rx} ${rx} 0 0 1 ${fx} ${y2} V ${y1} A ${rx} ${rx} 0 0 1 ${x1} ${fy} Z")`;
}

function boundsClose(a: Bounds | null, b: Bounds | null, eps = 0.75): boolean {
  if (!a || !b) return a === b;
  return (
    Math.abs(a.x - b.x) < eps &&
    Math.abs(a.y - b.y) < eps &&
    Math.abs(a.width - b.width) < eps &&
    Math.abs(a.height - b.height) < eps
  );
}

function findScrollParent(node: HTMLElement): HTMLElement | null {
  let parent = node.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const style = window.getComputedStyle(parent);
    const overflowY = style.overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') && parent.scrollHeight > parent.clientHeight + 2) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

function scrollTargetClearOfPanel({
  node,
  bounds,
  viewportHeight,
  panelHeight,
  mobile,
  placement,
  reduced,
}: {
  node: HTMLElement;
  bounds: DOMRect;
  viewportHeight: number;
  panelHeight: number;
  mobile: boolean;
  placement?: LiveTourStep['placement'];
  reduced: boolean;
}): boolean {
  const scrollParent = findScrollParent(node);
  const effectivePanelH = Math.max(panelHeight, mobile ? 260 : 300);

  if (scrollParent) {
    const spRect = scrollParent.getBoundingClientRect();
    const maxScroll = Math.max(0, scrollParent.scrollHeight - scrollParent.clientHeight);
    const visibleTop = Math.max(mobile ? 68 : 74, spRect.top + 8);
    const visibleBottom = Math.min(viewportHeight - (mobile ? 18 : 24), spRect.bottom - 8);

    if (mobile) {
      if (placement === 'top') {
        // Card will sit at TOP; scroll target into the LOWER band so top has room for the card
        const clearTopMin = Math.max(visibleTop, Math.min(viewportHeight * 0.45, effectivePanelH + 26));
        if (bounds.top < clearTopMin || bounds.bottom > visibleBottom) {
          const idealTop = Math.max(clearTopMin, visibleBottom - bounds.height - 16);
          const nextTop = clamp(scrollParent.scrollTop + (bounds.top - idealTop), 0, maxScroll);
          if (Math.abs(nextTop - scrollParent.scrollTop) > 2) {
            scrollParent.scrollTo({ top: nextTop, behavior: reduced ? 'auto' : 'smooth' });
            return true;
          }
        }
        return false;
      }

      // Card will sit at BOTTOM; scroll target up near TOP safe band so bottom has room for the card
      const clearBottomMax = Math.max(visibleTop + 96, viewportHeight - effectivePanelH - 26);
      if (bounds.top < visibleTop || bounds.bottom > clearBottomMax) {
        const nextTop = clamp(scrollParent.scrollTop + (bounds.top - visibleTop), 0, maxScroll);
        if (Math.abs(nextTop - scrollParent.scrollTop) > 2) {
          scrollParent.scrollTo({ top: nextTop, behavior: reduced ? 'auto' : 'smooth' });
          return true;
        }
      }
      return false;
    }

    if (bounds.top < visibleTop || bounds.bottom > visibleBottom) {
      const targetTop = bounds.height > visibleBottom - visibleTop - 24
        ? visibleTop
        : visibleTop + Math.max(0, (visibleBottom - visibleTop - bounds.height) * 0.25);
      const nextTop = clamp(scrollParent.scrollTop + (bounds.top - targetTop), 0, maxScroll);
      if (Math.abs(nextTop - scrollParent.scrollTop) > 2) {
        scrollParent.scrollTo({ top: nextTop, behavior: reduced ? 'auto' : 'smooth' });
        return true;
      }
    }
    return false;
  }

  // Fallback if element lives directly on page root without an overflow container
  const safeBottom = mobile ? 88 : 24;
  if (bounds.height < viewportHeight - 110 && (bounds.top < 74 || bounds.bottom > viewportHeight - safeBottom)) {
    node.scrollIntoView({
      block: mobile && placement === 'top' ? 'end' : mobile ? 'start' : 'center',
      inline: 'nearest',
      behavior: reduced ? 'auto' : 'smooth',
    });
    return true;
  }
  return false;
}

function clamp(value: number, min: number, max: number): number {
  if (max <= min) return min;
  return Math.max(min, Math.min(max, value));
}

function rectOverlapArea(a: Bounds, b: Bounds, padding = 10): number {
  const xOverlap = Math.max(
    0,
    Math.min(a.x + a.width, b.x + b.width + padding) - Math.max(a.x, b.x - padding),
  );
  const yOverlap = Math.max(
    0,
    Math.min(a.y + a.height, b.y + b.height + padding) - Math.max(a.y, b.y - padding),
  );
  return xOverlap * yOverlap;
}

type PlacementCandidate = {
  x: number;
  y: number;
  side?: LiveTourStep['placement'];
  rank: number;
};

function computeTourPanelPosition({
  viewport,
  target,
  panelWidth,
  panelHeight,
  mobile,
  placement,
}: {
  viewport: { width: number; height: number };
  target: Bounds | null;
  panelWidth: number;
  panelHeight: number;
  mobile: boolean;
  placement?: LiveTourStep['placement'];
}): { x: number; y: number } {
  const margin = mobile ? 14 : 24;
  const maxX = Math.max(margin, viewport.width - panelWidth - margin);
  const maxY = Math.max(margin, viewport.height - panelHeight - margin);
  const topSafe = mobile ? 16 : 74;

  if (!target) {
    return {
      x: mobile ? Math.round((viewport.width - panelWidth) / 2) : maxX,
      y: maxY,
    };
  }

  const candidates: PlacementCandidate[] = [];
  const gap = mobile ? 12 : 16;

  if (mobile) {
    const cx = Math.round((viewport.width - panelWidth) / 2);
    candidates.push(
      { x: cx, y: target.y - panelHeight - gap, side: 'top', rank: placement === 'top' ? 0 : 1 },
      { x: cx, y: target.y + target.height + gap, side: 'bottom', rank: placement === 'bottom' ? 0 : 2 },
      { x: cx, y: maxY, side: 'bottom', rank: 3 },
      { x: cx, y: topSafe, side: 'top', rank: 4 },
    );
  } else {
    const rightSideX = target.x + target.width + gap;
    const leftSideX = target.x - panelWidth - gap;
    const targetMidX = clamp(target.x + target.width / 2 - panelWidth / 2, margin, maxX);
    const alignedY = clamp(target.y, topSafe, maxY);
    const centeredY = clamp(target.y + target.height / 2 - panelHeight / 2, topSafe, maxY);

    candidates.push(
      { x: rightSideX, y: alignedY, side: 'right', rank: placement === 'right' ? 0 : 1 },
      { x: rightSideX, y: centeredY, side: 'right', rank: placement === 'right' ? 0 : 2 },
      { x: leftSideX, y: alignedY, side: 'left', rank: placement === 'left' ? 0 : 3 },
      { x: leftSideX, y: centeredY, side: 'left', rank: placement === 'left' ? 0 : 4 },
      { x: targetMidX, y: target.y + target.height + gap, side: 'bottom', rank: placement === 'bottom' ? 0 : 5 },
      { x: maxX, y: target.y + target.height + gap, side: 'bottom', rank: 6 },
      { x: targetMidX, y: target.y - panelHeight - gap, side: 'top', rank: placement === 'top' ? 0 : 7 },
      { x: maxX, y: target.y - panelHeight - gap, side: 'top', rank: 8 },
      { x: maxX, y: maxY, rank: 9 },
      { x: maxX, y: topSafe, rank: 10 },
      { x: margin, y: maxY, rank: 11 },
      { x: margin, y: topSafe, rank: 12 },
      { x: maxX, y: margin, rank: 13 },
      { x: margin, y: margin, rank: 14 },
    );
  }

  const targetCx = target.x + target.width / 2;
  const targetCy = target.y + target.height / 2;

  let bestX = mobile ? Math.round((viewport.width - panelWidth) / 2) : maxX;
  let bestY = maxY;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const raw of candidates) {
    const cx = clamp(Math.round(raw.x), margin, maxX);
    const cy = clamp(Math.round(raw.y), margin, maxY);
    const overlap = rectOverlapArea({ x: cx, y: cy, width: panelWidth, height: panelHeight }, target, 12);
    const matchesSide = Boolean(placement && raw.side === placement);
    const panelCx = cx + panelWidth / 2;
    const panelCy = cy + panelHeight / 2;
    const dist = Math.hypot(panelCx - targetCx, panelCy - targetCy);
    // Heavily prioritize zero target overlap first, then preferred side & visual proximity
    const score = overlap * 10000 + (matchesSide ? -800 : 0) + raw.rank * 60 + dist * 0.25;
    if (score < bestScore) {
      bestScore = score;
      bestX = cx;
      bestY = cy;
    }
  }

  return { x: bestX, y: bestY };
}

const stepCopyVariants = {
  enter: ({ direction, reduced }: { direction: 1 | -1; reduced: boolean }) => ({
    opacity: 0,
    x: reduced ? 0 : direction * 16,
  }),
  center: {
    opacity: 1,
    x: 0,
  },
  exit: ({ direction, reduced }: { direction: 1 | -1; reduced: boolean }) => ({
    opacity: 0,
    x: reduced ? 0 : direction * -12,
  }),
};

function TourSession({ steps, onClose, onStepChange, refreshKey }: Omit<Props, 'isOpen'>) {
  const [nav, setNav] = useState<{ index: number; direction: 1 | -1 }>({ index: 0, direction: 1 });
  const [target, setTarget] = useState<Bounds | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [viewport, setViewport] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  const [panelHeight, setPanelHeight] = useState(() => Math.min(340, window.innerHeight - 32));
  const [isDragging, setIsDragging] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const dragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const positionInitializedRef = useRef(false);
  const basePosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const panelX = useMotionValue(0);
  const panelY = useMotionValue(0);
  const blurRef = useRef<HTMLDivElement>(null);
  const maskHoleRef = useRef<SVGRectElement>(null);
  const ringHaloRef = useRef<SVGRectElement>(null);
  const ringStrokeRef = useRef<SVGRectElement>(null);
  const springRef = useRef<SpotlightSpringState>(createSpringState());
  const viewportRef = useRef(viewport);
  viewportRef.current = viewport;
  const callback = useRef(onStepChange);
  callback.current = onStepChange;
  const reduced = Boolean(useReducedMotion());
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;
  const reducedTransparency = useReducedTransparency();
  const maskId = 'tour-' + useId().replace(/:/g, '');
  const index = Math.min(nav.index, steps.length - 1);
  const step = steps[index];
  const panelHeightRef = useRef(panelHeight);
  panelHeightRef.current = panelHeight;
  const stepPlacementRef = useRef(step.placement);
  stepPlacementRef.current = step.placement;
  const chapters = steps.filter((item, i) => i === 0 || item.chapter !== steps[i - 1].chapter);
  useModalScrollLock(true);
  useDialogFocus(true, panel);

  useEffect(() => {
    setNav((current) =>
      current.index > steps.length - 1 ? { ...current, index: Math.max(0, steps.length - 1) } : current,
    );
  }, [steps.length]);

  useEffect(() => {
    callback.current?.(step.id, index);
  }, [step.id, index]);

  const applySpotlightDom = useCallback(() => {
    const s = springRef.current;
    const vw = viewportRef.current.width;
    const vh = viewportRef.current.height;
    const active = s.initialized && s.opacity.value > 0.01 && s.width.value > 2 && s.height.value > 2;
    const bx = s.x.value;
    const by = s.y.value;
    const bw = Math.max(0, s.width.value);
    const bh = Math.max(0, s.height.value);
    const rx = Math.max(0, Math.min(18, bw / 2, bh / 2)).toFixed(1);
    const op = s.opacity.value;

    const blurEl = blurRef.current;
    if (blurEl) {
      const nextClip = active && op > 0.08 ? buildCutoutPath(vw, vh, bx, by, bw, bh) : '';
      if (blurEl.style.clipPath !== nextClip) {
        blurEl.style.clipPath = nextClip;
      }
    }

    const maskEl = maskHoleRef.current;
    const haloEl = ringHaloRef.current;
    const strokeEl = ringStrokeRef.current;
    if (active) {
      const sx = bx.toFixed(2);
      const sy = by.toFixed(2);
      const sw = bw.toFixed(2);
      const sh = bh.toFixed(2);
      if (maskEl) {
        maskEl.setAttribute('x', sx);
        maskEl.setAttribute('y', sy);
        maskEl.setAttribute('width', sw);
        maskEl.setAttribute('height', sh);
        maskEl.setAttribute('rx', rx);
        maskEl.setAttribute('fill-opacity', Math.min(1, op).toFixed(3));
      }
      if (haloEl) {
        haloEl.setAttribute('x', sx);
        haloEl.setAttribute('y', sy);
        haloEl.setAttribute('width', sw);
        haloEl.setAttribute('height', sh);
        haloEl.setAttribute('rx', rx);
        haloEl.setAttribute('opacity', (op * 0.22).toFixed(3));
      }
      if (strokeEl) {
        strokeEl.setAttribute('x', sx);
        strokeEl.setAttribute('y', sy);
        strokeEl.setAttribute('width', sw);
        strokeEl.setAttribute('height', sh);
        strokeEl.setAttribute('rx', rx);
        strokeEl.setAttribute('opacity', op.toFixed(3));
      }
    } else {
      if (maskEl) {
        maskEl.setAttribute('width', '0');
        maskEl.setAttribute('height', '0');
        maskEl.setAttribute('fill-opacity', '0');
      }
      if (haloEl) haloEl.setAttribute('opacity', '0');
      if (strokeEl) strokeEl.setAttribute('opacity', '0');
    }
  }, []);

  const stepSpring = useCallback(
    (now: number) => {
      const s = springRef.current;
      s.frame = 0;
      const dest = s.dest;
      const targetOpacity = dest ? 1 : 0;

      if (reducedRef.current) {
        if (dest) {
          s.x.value = dest.x;
          s.y.value = dest.y;
          s.width.value = dest.width;
          s.height.value = dest.height;
          s.initialized = true;
        }
        s.x.velocity = 0;
        s.y.velocity = 0;
        s.width.velocity = 0;
        s.height.velocity = 0;
        s.opacity.value = targetOpacity;
        s.opacity.velocity = 0;
        applySpotlightDom();
        return;
      }

      const rawDt = s.lastTime ? (now - s.lastTime) / 1000 : 1 / 60;
      const dt = Math.max(0.001, Math.min(0.05, rawDt));
      s.lastTime = now;

      let moving = stepOpacityDamped(s.opacity, targetOpacity, dt);
      if (dest && s.initialized) {
        const mx = stepCriticallyDamped(s.x, dest.x, SPOTLIGHT_OMEGA, dt);
        const my = stepCriticallyDamped(s.y, dest.y, SPOTLIGHT_OMEGA, dt);
        const mw = stepCriticallyDamped(s.width, dest.width, SPOTLIGHT_OMEGA, dt);
        const mh = stepCriticallyDamped(s.height, dest.height, SPOTLIGHT_OMEGA, dt);
        moving = moving || mx || my || mw || mh;
      } else if (!dest && s.opacity.value <= 0.01) {
        s.opacity.value = 0;
        s.opacity.velocity = 0;
        moving = false;
      }

      if (!moving && dest) {
        s.x.value = dest.x;
        s.y.value = dest.y;
        s.width.value = dest.width;
        s.height.value = dest.height;
        s.x.velocity = 0;
        s.y.velocity = 0;
        s.width.velocity = 0;
        s.height.velocity = 0;
        s.opacity.value = 1;
        s.opacity.velocity = 0;
      }

      applySpotlightDom();
      if (moving) {
        s.frame = requestAnimationFrame(stepSpring);
      } else {
        s.lastTime = 0;
      }
    },
    [applySpotlightDom],
  );

  const driveSpotlightTo = useCallback(
    (nextDest: Bounds | null) => {
      const s = springRef.current;
      if (boundsClose(s.dest, nextDest, 0.4) && (s.initialized || !nextDest)) {
        return;
      }
      s.dest = nextDest;
      if (nextDest && !s.initialized) {
        s.initialized = true;
        s.x.value = nextDest.x;
        s.y.value = nextDest.y;
        s.width.value = nextDest.width;
        s.height.value = nextDest.height;
        s.x.velocity = 0;
        s.y.velocity = 0;
        s.width.velocity = 0;
        s.height.velocity = 0;
        s.opacity.value = reducedRef.current ? 1 : 0;
        s.opacity.velocity = 0;
      }
      if (reducedRef.current) {
        if (s.frame) {
          cancelAnimationFrame(s.frame);
          s.frame = 0;
        }
        stepSpring(performance.now());
        return;
      }
      if (!s.frame) {
        s.lastTime = performance.now();
        s.frame = requestAnimationFrame(stepSpring);
      }
    },
    [stepSpring],
  );

  // Clean up spring loop only when TourSession unmounts.
  useEffect(() => {
    const spring = springRef.current;
    return () => {
      if (spring.frame) {
        cancelAnimationFrame(spring.frame);
        spring.frame = 0;
      }
    };
  }, []);

  // Re-stamp live spring values whenever viewport resize remounts backdrop layers.
  useLayoutEffect(() => {
    applySpotlightDom();
  }, [viewport.width, viewport.height, applySpotlightDom]);

  useLayoutEffect(() => {
    let frame = 0;
    let disposed = false;
    let scrolled: HTMLElement | null = null;
    let settleUntil = performance.now() + 450;
    let missingSince: number | null = null;
    let observedNode: HTMLElement | null = null;
    let mutationObserver: MutationObserver | null = null;
    const root = document.getElementById('root');
    const docEl = document.documentElement;

    const schedule = () => {
      if (!frame && !disposed) frame = requestAnimationFrame(measure);
    };

    const disconnectMutationObserver = () => {
      if (mutationObserver) {
        mutationObserver.disconnect();
        mutationObserver = null;
      }
    };

    const ensureWaitingObserver = () => {
      if (!mutationObserver && root && !disposed) {
        mutationObserver = new MutationObserver(schedule);
        mutationObserver.observe(root, { childList: true, subtree: true });
      }
    };

    const resize = new ResizeObserver(() => {
      settleUntil = Math.max(settleUntil, performance.now() + 350);
      schedule();
    });

    const measure = () => {
      frame = 0;
      if (disposed) return;
      const now = performance.now();
      const width = window.innerWidth;
      const height = window.innerHeight;
      setViewport((old) => (old.width === width && old.height === height ? old : { width, height }));
      const node = document.querySelector<HTMLElement>(`[data-tour-id="${step.id}"]`);
      if (node !== observedNode) {
        if (observedNode) resize.unobserve(observedNode);
        observedNode = node;
        if (node) {
          resize.observe(node);
          disconnectMutationObserver();
        } else {
          ensureWaitingObserver();
        }
      }
      const bounds = node?.getBoundingClientRect();
      if (!node || !bounds || !bounds.width || !bounds.height) {
        if (missingSince === null) {
          missingSince = now;
        }
        // Grace period prevents spotlight/hint flicker during lazy page switches.
        if (now - missingSince >= MISSING_TARGET_GRACE_MS) {
          setUnavailable(true);
          setTarget(null);
          driveSpotlightTo(null);
        } else {
          settleUntil = Math.max(settleUntil, missingSince + MISSING_TARGET_GRACE_MS + 32);
        }
      } else {
        missingSince = null;
        disconnectMutationObserver();
        setUnavailable(false);
        let activeBounds = bounds;
        if (scrolled !== node) {
          scrolled = node;
          const mobileViewport = width < 1024;
          const didScroll = scrollTargetClearOfPanel({
            node,
            bounds,
            viewportHeight: height,
            panelHeight: panelHeightRef.current,
            mobile: mobileViewport,
            placement: stepPlacementRef.current,
            reduced,
          });
          if (didScroll) {
            activeBounds = node.getBoundingClientRect();
            settleUntil = Math.max(settleUntil, now + 520);
          }
        }
        const bx = Math.max(8, activeBounds.left - 5);
        const by = Math.max(8, activeBounds.top - 5);
        const next: Bounds = {
          x: bx,
          y: by,
          width: Math.max(0, Math.min(width - 8, activeBounds.right + 5) - bx),
          height: Math.max(0, Math.min(height - 8, activeBounds.bottom + 5) - by),
        };
        setTarget((old) => (boundsClose(old, next, 1) ? old : next));
        driveSpotlightTo(next);
      }
      // Keep polling briefly through initial entrance, smooth scroll, or window maximize animations.
      if (now < settleUntil && !disposed) frame = requestAnimationFrame(measure);
    };

    const onViewportChange = () => {
      settleUntil = Math.max(settleUntil, performance.now() + 450);
      schedule();
    };

    if (root) resize.observe(root);
    if (docEl) resize.observe(docEl);
    window.addEventListener('resize', onViewportChange);
    window.visualViewport?.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    const unsubWindowState = window.electronAPI?.windowControls?.onStateChange?.(() => {
      onViewportChange();
    });
    // Synchronous initial layout measure avoids a Frame-0 jump before paint.
    measure();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      disconnectMutationObserver();
      resize.disconnect();
      window.removeEventListener('resize', onViewportChange);
      window.visualViewport?.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', schedule, { capture: true });
      unsubWindowState?.();
    };
  }, [step.id, refreshKey, reduced, driveSpotlightTo]);

  useLayoutEffect(() => {
    if (!panel.current) return;
    const measure = () => setPanelHeight(panel.current?.offsetHeight ?? 350);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, []);

  const next = () => {
    if (index === steps.length - 1) {
      onClose();
      return;
    }
    setNav((current) =>
      current.index >= steps.length - 1 ? current : { index: current.index + 1, direction: 1 },
    );
  };
  const previous = () => {
    setNav((current) =>
      current.index <= 0 ? current : { index: current.index - 1, direction: -1 },
    );
  };

  const mobile = viewport.width < 1024;
  const width = mobile ? Math.min(368, viewport.width - 24) : Math.min(390, viewport.width - 32);
  const basePos = computeTourPanelPosition({
    viewport,
    target,
    panelWidth: width,
    panelHeight,
    mobile,
    placement: step.placement,
  });
  const x = basePos.x;
  const y = basePos.y;
  basePosRef.current = { x, y };
  const panelTransition = reduced ? { duration: 0 } : appleMotionSpring;
  const stepTransition = reduced ? { duration: 0 } : { duration: 0.22, ease: APPLE_IOS_EASE };
  const stepCustom = { direction: nav.direction, reduced };

  useEffect(() => {
    dragOffsetRef.current = { dx: 0, dy: 0 };
  }, [step.id]);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    if (isDragging) return;
    const minMargin = 12;
    const maxX = Math.max(minMargin, viewport.width - width - minMargin);
    const maxY = Math.max(minMargin, viewport.height - panelHeight - minMargin);
    const targetX = clamp(x + dragOffsetRef.current.dx, minMargin, maxX);
    const targetY = clamp(y + dragOffsetRef.current.dy, minMargin, maxY);

    if (!positionInitializedRef.current || reduced) {
      positionInitializedRef.current = true;
      panelX.set(targetX);
      panelY.set(targetY);
      return;
    }

    const ctrlX = animate(panelX, targetX, panelTransition);
    const ctrlY = animate(panelY, targetY, panelTransition);
    return () => {
      ctrlX.stop();
      ctrlY.stop();
    };
  }, [x, y, width, panelHeight, viewport.width, viewport.height, isDragging, reduced, panelX, panelY, panelTransition]);

  const handlePanelPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const el = event.target as HTMLElement | null;
    if (el?.closest('button, a, input, select, textarea, [role="listbox"], [data-no-drag]')) {
      return;
    }
    event.preventDefault();
    dragCleanupRef.current?.();

    const startClientX = event.clientX;
    const startClientY = event.clientY;
    const startPanelX = panelX.get();
    const startPanelY = panelY.get();
    const minMargin = 12;
    const maxX = Math.max(minMargin, viewport.width - width - minMargin);
    const maxY = Math.max(minMargin, viewport.height - panelHeight - minMargin);

    panelX.stop();
    panelY.stop();
    setIsDragging(true);

    const onMove = (moveEvent: PointerEvent) => {
      const nextX = clamp(startPanelX + (moveEvent.clientX - startClientX), minMargin, maxX);
      const nextY = clamp(startPanelY + (moveEvent.clientY - startClientY), minMargin, maxY);
      panelX.set(nextX);
      panelY.set(nextY);
    };

    const stopDrag = () => {
      dragOffsetRef.current = {
        dx: panelX.get() - basePosRef.current.x,
        dy: panelY.get() - basePosRef.current.y,
      };
      setIsDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
      dragCleanupRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    dragCleanupRef.current = stopDrag;
  };

  return (
    <motion.div
      className="tour-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: reduced ? 0 : 0.2, ease: APPLE_IOS_EASE } }}
      transition={reduced ? { duration: 0 } : { duration: 0.26, ease: APPLE_IOS_EASE }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') {
          event.preventDefault();
          onClose();
        }
        if ((event.target as HTMLElement).closest('select')) return;
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          next();
        }
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          previous();
        }
      }}
    >
      <div
        key={`tour-backdrop-${viewport.width}x${viewport.height}`}
        className="tour-backdrop-layers"
        aria-hidden="true"
        style={{ width: viewport.width, height: viewport.height }}
      >
        <div
          ref={blurRef}
          className="tour-blur-backdrop"
          style={{
            width: viewport.width,
            height: viewport.height,
            backdropFilter: reducedTransparency ? 'none' : formatBackdropBlur(4),
            WebkitBackdropFilter: reducedTransparency ? 'none' : formatBackdropBlur(4),
          }}
        />
        <svg
          className="tour-spotlight"
          width={viewport.width}
          height={viewport.height}
          viewBox={`0 0 ${viewport.width} ${viewport.height}`}
        >
          <defs>
            <mask id={maskId}>
              <rect x={0} y={0} width={viewport.width} height={viewport.height} fill="white" />
              <rect ref={maskHoleRef} x={0} y={0} width={0} height={0} rx="18" fill="black" fillOpacity={0} />
            </mask>
          </defs>
          <rect
            x={0}
            y={0}
            width={viewport.width}
            height={viewport.height}
            fill="var(--tour-scrim)"
            mask={`url(#${maskId})`}
          />
          <rect
            ref={ringHaloRef}
            x={0}
            y={0}
            width={0}
            height={0}
            rx="18"
            fill="none"
            stroke="var(--apple-blue)"
            strokeWidth="6"
            opacity={0}
          />
          <rect
            ref={ringStrokeRef}
            data-tour-ring="true"
            x={0}
            y={0}
            width={0}
            height={0}
            rx="18"
            fill="none"
            stroke="var(--apple-blue)"
            strokeWidth="2"
            opacity={0}
          />
        </svg>
      </div>
      <motion.div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={maskId + '-title'}
        aria-describedby={maskId + '-body'}
        className="tour-panel"
        data-dragging={isDragging ? 'true' : undefined}
        lang="gu"
        style={{ width, x: panelX, y: panelY }}
      >
        <div
          className="tour-drag-handle"
          aria-hidden="true"
          onPointerDown={handlePanelPointerDown}
          title="ખસેડવા માટે ખેંચો"
        >
          <span />
        </div>
        <header className="tour-panel-header" onPointerDown={handlePanelPointerDown}>
          <span>
            <Compass size={18} /> એપની મુલાકાત
          </span>
          {!step.chapter && (
            <small className="tour-step-counter">
              {index + 1} / {steps.length}
            </small>
          )}
          <button type="button" className="tour-close" aria-label="ટૂર બંધ કરો" onClick={onClose}>
            <X size={18} />
          </button>
        </header>
        {step.chapter && (
          <label className="tour-chapter-picker">
            <span className="sr-only">વિભાગ પસંદ કરો</span>
            <IosSelect
              title="વિભાગ પસંદ કરો"
              aria-label="વિભાગ પસંદ કરો"
              value={step.chapter}
              onChange={(value) => {
                const nextIndex = steps.findIndex((item) => item.chapter === value);
                if (nextIndex >= 0 && nextIndex !== index) {
                  setNav({ index: nextIndex, direction: nextIndex > index ? 1 : -1 });
                }
              }}
              options={chapters.map((chapter) => ({ value: chapter.chapter!, label: chapter.chapter! }))}
              className="tour-chapter-select font-gu-rounded"
            />{' '}
            <span className="tour-step-counter">
              {index + 1} / {steps.length}
            </span>
          </label>
        )}
        <div className="tour-step-content" aria-live="polite" aria-atomic="true">
          <AnimatePresence initial={false} mode="popLayout" custom={stepCustom}>
            <motion.div
              key={step.id}
              custom={stepCustom}
              variants={stepCopyVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={stepTransition}
            >
              <h3 id={maskId + '-title'}>{step.title}</h3>
              <p id={maskId + '-body'}>{step.description}</p>
            </motion.div>
          </AnimatePresence>
        </div>
        <p
          className="tour-unavailable"
          aria-hidden={!unavailable}
          style={{ opacity: unavailable ? 1 : 0, pointerEvents: unavailable ? 'auto' : 'none' }}
        >
          વિભાગ તૈયાર થાય ત્યારે દેખાશે. આગળનું પગલું પણ જોઈ શકો છો.
        </p>
        <ProgressBar className="tour-progress" label="ટૂરની પ્રગતિ" value={index + 1} max={steps.length} />
        <footer className="tour-panel-footer">
          <button type="button" className="tour-button" disabled={index === 0} onClick={previous}>
            <ArrowLeft size={16} />
            પાછળ
          </button>
          <button type="button" className="tour-button primary" onClick={next}>
            {index === steps.length - 1 ? (
              <>
                <Check size={16} />
                સમાપ્ત
              </>
            ) : (
              <>
                આગળ
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </footer>
      </motion.div>
    </motion.div>
  );
}

export default function LiveTourOverlay({ isOpen, ...props }: Props) {
  return createPortal(
    <AnimatePresence>{isOpen && props.steps.length > 0 && <TourSession key="tour" {...props} />}</AnimatePresence>,
    document.body,
  );
}
