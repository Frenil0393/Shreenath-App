import IosSelect from './IosSelect';
import Check from './icons/Checkmark';
import ProgressBar from './ProgressBar';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';
import { useModalScrollLock } from '../hooks/useModalScrollLock';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { useReducedTransparency } from '../hooks/useSyncedOverlay';
import { APPLE_IOS_EASE, formatBackdropBlur, interfaceTransition } from '../utils/motion';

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

function TourSession({ steps, onClose, onStepChange, refreshKey }: Omit<Props, 'isOpen'>) {
  const [index, setIndex] = useState(0);
  const [target, setTarget] = useState<Bounds | null>(null);
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const [panelHeight, setPanelHeight] = useState(() => Math.min(390, window.innerHeight - 32));
  const panel = useRef<HTMLDivElement>(null);
  const callback = useRef(onStepChange);
  callback.current = onStepChange;
  const reduced = useReducedMotion();
  const reducedTransparency = useReducedTransparency();
  const maskId = 'tour-' + useId().replace(/:/g, '');
  const step = steps[Math.min(index, steps.length - 1)];
  const chapters = steps.filter((item, i) => i === 0 || item.chapter !== steps[i - 1].chapter);
  useModalScrollLock(true);
  useDialogFocus(true, panel);

  useEffect(() => {
    setIndex((current) => Math.min(current, steps.length - 1));
  }, [steps.length]);

  useEffect(() => {
    callback.current?.(step.id, index);
  }, [step.id, index]);

  useEffect(() => {
    let frame = 0;
    let disposed = false;
    let scrolled: HTMLElement | null = null;
    const start = performance.now();
    const root = document.getElementById('root');
    setTarget(null);
    const measure = () => {
      frame = 0;
      if (disposed) return;
      const width = window.innerWidth,
        height = window.innerHeight;
      setViewport((old) => (old.width === width && old.height === height ? old : { width, height }));
      const node = document.querySelector<HTMLElement>(`[data-tour-id="${step.id}"]`);
      const bounds = node?.getBoundingClientRect();
      if (!node || !bounds || !bounds.width || !bounds.height) {
        setTarget(null);
      } else {
        if (scrolled !== node) {
          scrolled = node;
          if (bounds.height < height - 100 && (bounds.top < 70 || bounds.bottom > height - 16)) {
            node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
          }
        }
        const x = Math.max(8, bounds.left - 5),
          y = Math.max(8, bounds.top - 5);
        const next = {
          x,
          y,
          width: Math.max(0, Math.min(width - 8, bounds.right + 5) - x),
          height: Math.max(0, Math.min(height - 8, bounds.bottom + 5) - y),
        };
        setTarget((old) =>
          old &&
          Math.abs(old.x - next.x) < 0.5 &&
          Math.abs(old.y - next.y) < 0.5 &&
          Math.abs(old.width - next.width) < 0.5 &&
          Math.abs(old.height - next.height) < 0.5
            ? old
            : next,
        );
      }
      // Follow the short page entrance, then only respond to actual layout changes.
      if (performance.now() - start < 450) frame = requestAnimationFrame(measure);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const observer = new MutationObserver(schedule);
    if (root) observer.observe(root, { childList: true, subtree: true });
    const resize = new ResizeObserver(schedule);
    if (root) resize.observe(root);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    schedule();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      resize.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
    };
  }, [step.id, refreshKey, reduced]);

  useLayoutEffect(() => {
    if (!panel.current) return;
    const measure = () => setPanelHeight(panel.current?.offsetHeight ?? 350);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(panel.current);
    return () => observer.disconnect();
  }, []);

  const next = () => (index === steps.length - 1 ? onClose() : setIndex((i) => Math.min(i + 1, steps.length - 1)));
  const previous = () => setIndex((i) => Math.max(0, i - 1));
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
  const transition = reduced ? { duration: 0 } : interfaceTransition;
  const spotlightCutoutClip = target
    ? (() => {
        const r = Math.min(18, target.width / 2, target.height / 2);
        const { x: tx, y: ty, width: tw, height: th } = target;
        return `path(evenodd, "M 0 0 H ${viewport.width} V ${viewport.height} H 0 Z M ${tx + r} ${ty} H ${tx + tw - r} A ${r} ${r} 0 0 1 ${tx + tw} ${ty + r} V ${ty + th - r} A ${r} ${r} 0 0 1 ${tx + tw - r} ${ty + th} H ${tx + r} A ${r} ${r} 0 0 1 ${tx} ${ty + th - r} V ${ty + r} A ${r} ${r} 0 0 1 ${tx + r} ${ty} Z")`;
      })()
    : undefined;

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
      <motion.div
        className="tour-blur-backdrop"
        aria-hidden="true"
        style={{
          clipPath: spotlightCutoutClip,
          backdropFilter: reducedTransparency ? 'none' : formatBackdropBlur(1),
          WebkitBackdropFilter: reducedTransparency ? 'none' : formatBackdropBlur(1),
        }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{
          opacity: 0,
          transition: { duration: reduced ? 0 : 0.2, ease: APPLE_IOS_EASE },
        }}
        transition={reduced ? { duration: 0 } : { duration: 0.28, ease: APPLE_IOS_EASE }}
      />
      <svg className="tour-spotlight" width="100%" height="100%" aria-hidden="true">
        <defs>
          <mask id={maskId}>
            <rect width="100%" height="100%" fill="white" />
            {target && <rect {...target} rx="18" fill="black" />}
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="var(--tour-scrim)" mask={`url(#${maskId})`} />
        {target && <rect {...target} rx="18" fill="none" stroke="var(--apple-blue)" strokeWidth="2" />}
      </svg>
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
        transition={transition}
      >
        <header className="tour-panel-header">
          <span>
            <Compass size={18} /> એપની મુલાકાત
          </span>
          {!step.chapter && (
            <small>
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
              onChange={(value) => setIndex(steps.findIndex((item) => item.chapter === value))}
              options={chapters.map((chapter) => ({ value: chapter.chapter!, label: chapter.chapter! }))}
              className="tour-chapter-select font-gu-rounded"
            />{' '}
            <span>
              {index + 1} / {steps.length}
            </span>
          </label>
        )}
        <div className="tour-step-content" aria-live="polite" aria-atomic="true">
          <motion.div
            key={step.id}
            initial={{ opacity: 0, y: reduced ? 0 : 5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={transition}
          >
            <h3 id={maskId + '-title'}>{step.title}</h3>
            <p id={maskId + '-body'}>{step.description}</p>
          </motion.div>
        </div>
        <p
          className="tour-unavailable"
          aria-hidden={Boolean(target)}
          style={{ visibility: target ? 'hidden' : 'visible' }}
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
