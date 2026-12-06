import IosSelect from './IosSelect';
import Check from './icons/Checkmark';
import ProgressBar from './ProgressBar';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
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
  page?: 'dashboard' | 'record' | 'instant' | 'notifications' | 'openwa' | 'settings' | 'pending';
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
  const [panelHeight, setPanelHeight] = useState(() => Math.min(390, window.innerHeight - 32));
  const panel = useRef<HTMLDivElement>(null);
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
        if (scrolled !== node) {
          scrolled = node;
          if (bounds.height < height - 100 && (bounds.top < 70 || bounds.bottom > height - 16)) {
            node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
            settleUntil = Math.max(settleUntil, now + 520);
          }
        }
        const bx = Math.max(8, bounds.left - 5);
        const by = Math.max(8, bounds.top - 5);
        const next: Bounds = {
          x: bx,
          y: by,
          width: Math.max(0, Math.min(width - 8, bounds.right + 5) - bx),
          height: Math.max(0, Math.min(height - 8, bounds.bottom + 5) - by),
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

  const width = Math.min(380, viewport.width - 32);
  const bottom = Math.max(16, viewport.height - panelHeight - 24);
  const mobile = viewport.width < 1024;
  const above = target ? target.y - panelHeight - 14 : bottom;
  const below = target ? target.y + target.height + 14 : bottom;
  const y = mobile && target
    ? above >= 16 ? above : below + panelHeight <= viewport.height - 16 ? below : bottom
    : bottom;
  const coversRightTarget = target && target.x > viewport.width * 0.45 && target.y + target.height > y;
  const x = mobile ? (viewport.width - width) / 2 : coversRightTarget ? 24 : Math.max(16, viewport.width - width - 24);
  const panelTransition = reduced ? { duration: 0 } : appleMotionSpring;
  const stepTransition = reduced ? { duration: 0 } : { duration: 0.22, ease: APPLE_IOS_EASE };
  const stepCustom = { direction: nav.direction, reduced };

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
            backdropFilter: reducedTransparency ? 'none' : formatBackdropBlur(1),
            WebkitBackdropFilter: reducedTransparency ? 'none' : formatBackdropBlur(1),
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
        lang="gu"
        style={{ width }}
        initial={false}
        animate={{ x, y }}
        transition={panelTransition}
      >
        <header className="tour-panel-header">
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
