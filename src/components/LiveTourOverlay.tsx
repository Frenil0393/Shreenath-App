import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import '../styles/tutorial-font.css';

export interface LiveTourStep {
  id: string;
  title: string;
  description: string;
  placement?: 'top' | 'bottom' | 'left' | 'right';
}

interface LiveTourOverlayProps {
  isOpen: boolean;
  steps: LiveTourStep[];
  onClose: () => void;
  onStepChange?: (stepId: string | null, index: number) => void;
  refreshKey?: number;
}

const FONT_STACK = '"Hind Vadodara", -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, sans-serif';
const VIEWPORT_MARGIN = 20;

const clampCoordinate = (value: number, size: number, viewport: number) => {
  if (viewport <= size + VIEWPORT_MARGIN * 2) {
    return Math.max(VIEWPORT_MARGIN, (viewport - size) / 2);
  }
  const max = viewport - size - VIEWPORT_MARGIN;
  return Math.min(Math.max(value, VIEWPORT_MARGIN), max);
};

const LiveTourOverlay: React.FC<LiveTourOverlayProps> = ({ isOpen, steps, onClose, onStepChange, refreshKey }) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const [highlightBorderRadius, setHighlightBorderRadius] = useState('22px');
  const [highlightReady, setHighlightReady] = useState(false);
  const calloutRef = useRef<HTMLDivElement | null>(null);
  const [calloutSize, setCalloutSize] = useState({ width: 0, height: 0 });

  const activeStep = steps[currentIndex] ?? null;

  useEffect(() => {
    if (isOpen) {
      setCurrentIndex(0);
    } else {
      setTargetRect(null);
      setHighlightReady(false);
    }
  }, [isOpen, steps]);

  useEffect(() => {
    if (!isOpen || steps.length > 0) {
      return;
    }
    onStepChange?.(null, -1);
    onClose();
  }, [isOpen, steps.length, onClose, onStepChange]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') {
      return;
    }
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      onStepChange?.(null, -1);
      return;
    }
    if (activeStep) {
      onStepChange?.(activeStep.id, currentIndex);
    }
  }, [isOpen, activeStep?.id, currentIndex, onStepChange]);

  const updateTargetRect = useCallback(() => {
    if (!isOpen || !activeStep || typeof document === 'undefined') {
      setTargetRect(null);
      return;
    }
    const node = document.querySelector(`[data-tour-id="${activeStep.id}"]`) as HTMLElement | null;
    if (!node) {
      setTargetRect(null);
      setHighlightBorderRadius('22px');
      return;
    }
    setTargetRect(node.getBoundingClientRect());
    const computedStyle = window.getComputedStyle(node);
    setHighlightBorderRadius(computedStyle.borderRadius || '22px');
  }, [activeStep, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setHighlightReady(false);
    updateTargetRect();
  }, [isOpen, currentIndex, refreshKey, updateTargetRect, activeStep?.id]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleDomChange = () => updateTargetRect();
    window.addEventListener('resize', handleDomChange);
    window.addEventListener('scroll', handleDomChange, true);
    return () => {
      window.removeEventListener('resize', handleDomChange);
      window.removeEventListener('scroll', handleDomChange, true);
    };
  }, [isOpen, updateTargetRect]);

  const measureCallout = useCallback(() => {
    const node = calloutRef.current;
    if (!node) {
      setCalloutSize({ width: 0, height: 0 });
      return;
    }
    const rect = node.getBoundingClientRect();
    setCalloutSize({ width: rect.width, height: rect.height });
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) {
      return;
    }
    measureCallout();
    const node = calloutRef.current;
    if (!node || typeof ResizeObserver === 'undefined') {
      return;
    }
    const observer = new ResizeObserver(() => measureCallout());
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [isOpen, currentIndex, measureCallout]);

  const handlePrev = useCallback(() => {
    setCurrentIndex((index) => Math.max(index - 1, 0));
  }, []);

  const handleNext = useCallback(() => {
    setCurrentIndex((index) => {
      if (index >= steps.length - 1) {
        onClose();
        return index;
      }
      return index + 1;
    });
  }, [steps.length, onClose]);
  useEffect(() => {
    if (targetRect) {
      setHighlightReady(true);
    }
  }, [targetRect]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
      if (event.key === 'ArrowRight' || event.key === 'Enter') {
        event.preventDefault();
        handleNext();
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose, handleNext, handlePrev]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setCurrentIndex((index) => {
      if (index > steps.length - 1) {
        return Math.max(steps.length - 1, 0);
      }
      return index;
    });
  }, [isOpen, steps.length]);

  const calloutPosition = useMemo(() => {
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
    const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0;
    const width = calloutSize.width || Math.min(360, Math.max(280, viewportWidth - VIEWPORT_MARGIN * 2));
    const height = calloutSize.height || 220;

    if (!targetRect || !viewportWidth || !viewportHeight) {
      return {
        top: clampCoordinate((viewportHeight - height) / 2 || VIEWPORT_MARGIN, height, viewportHeight || height + VIEWPORT_MARGIN * 2),
        left: clampCoordinate((viewportWidth - width) / 2 || VIEWPORT_MARGIN, width, viewportWidth || width + VIEWPORT_MARGIN * 2),
      };
    }

    let top = targetRect.bottom + VIEWPORT_MARGIN;
    let left = targetRect.left + targetRect.width / 2 - width / 2;
    switch (activeStep?.placement) {
      case 'top':
        top = targetRect.top - height - VIEWPORT_MARGIN;
        break;
      case 'left':
        left = targetRect.left - width - VIEWPORT_MARGIN;
        top = targetRect.top + targetRect.height / 2 - height / 2;
        break;
      case 'right':
        left = targetRect.right + VIEWPORT_MARGIN;
        top = targetRect.top + targetRect.height / 2 - height / 2;
        break;
      default:
        break;
    }

    const clampedTop = clampCoordinate(top, height, viewportHeight);
    const clampedLeft = clampCoordinate(left, width, viewportWidth);
    return { top: clampedTop, left: clampedLeft };
  }, [activeStep?.placement, calloutSize.height, calloutSize.width, targetRect]);

  if (!steps.length) {
    return null;
  }

  return (
    <AnimatePresence>
      {isOpen && activeStep && (
        <motion.div
          key="live-tour-overlay"
          className="fixed inset-0 z-[60] pointer-events-none"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: 'easeInOut' }}
        >
          <AnimatePresence>
            {targetRect && highlightReady && (
              <motion.div
                key="live-tour-highlight"
                className="pointer-events-none fixed z-[61] border-2 border-[#FFD600] shadow-[0_18px_40px_rgba(0,0,0,0.2)]"
                initial={false}
                animate={{
                  top: targetRect.top,
                  left: targetRect.left,
                  width: targetRect.width,
                  height: targetRect.height,
                }}
                transition={{ type: 'spring', stiffness: 260, damping: 36, mass: 0.75 }}
                style={{ boxShadow: '0 12px 32px rgba(0,0,0,0.35)', borderRadius: highlightBorderRadius }}
              />
            )}
          </AnimatePresence>

          <motion.div
            ref={calloutRef}
            className="fixed z-[62] w-[min(360px,calc(100vw-32px))] pointer-events-auto rounded-[24px] border border-black/10 bg-white p-5 text-[#1c1c1e] shadow-[0_28px_60px_rgba(15,15,38,0.35)] dark:border-white/10 dark:bg-[#1c1c1e]/95 dark:text-white"
            style={{ top: calloutPosition.top, left: calloutPosition.left, fontFamily: FONT_STACK }}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 260, damping: 26, mass: 0.7 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between text-[12px] uppercase text-ios-gray-500 dark:text-white/70">
              <span>સ્ટેપ {currentIndex + 1} / {steps.length}</span>
              <span className="text-[11px] font-semibold text-ios-blue">લાઇવ ટૂર</span>
            </div>
            <h3 className="mt-2 text-[19px] font-semibold tracking-tight text-ios-gray-900 dark:text-white">
              {activeStep.title}
            </h3>
            <p className="mt-2 text-[15px] leading-relaxed text-ios-gray-600 dark:text-white/80">
              {activeStep.description}
            </p>
            {!targetRect && (
              <p className="mt-3 rounded-[14px] bg-ios-gray-100/80 px-3 py-2 text-[13px] text-ios-gray-700 dark:bg-white/10 dark:text-white/80">
                આ વિભાગ હાલ સ્ક્રીન પર નથી દેખાતો, પરંતુ સૂચનો યાદ રાખો અને તૈયાર થયા પછી આગળ વધો.
              </p>
            )}

            <div className="mt-4 flex items-center gap-2 text-[13px]">
              <button
                type="button"
                onClick={handlePrev}
                disabled={currentIndex === 0}
                className={`flex-1 rounded-[14px] border px-3 py-2 font-semibold transition-colors ${
                  currentIndex === 0
                    ? 'cursor-not-allowed border-ios-gray-200 text-ios-gray-400 dark:border-white/10 dark:text-white/40'
                    : 'border-ios-gray-300 text-ios-gray-700 hover:bg-ios-gray-50 dark:border-white/15 dark:text-white/85 dark:hover:bg-white/10'
                }`}
              >
                પાછળ
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="flex-1 rounded-[14px] bg-[#0A84FF] px-3 py-2 font-semibold text-white shadow-ios-md transition hover:bg-[#0b7ae6]"
              >
                {currentIndex === steps.length - 1 ? 'સમાપ્ત' : 'આગળ'}
              </button>
            </div>

            <div className="mt-3 flex items-center justify-between">
              <div className="flex items-center gap-1">
                {steps.map((_, idx) => (
                  <span
                    key={`tour-dot-${idx}`}
                    className={`h-1.5 rounded-full transition-all ${
                      idx === currentIndex ? 'w-6 bg-[#0A84FF]' : 'w-2 bg-ios-gray-300 dark:bg-white/30'
                    }`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={onClose}
                className="text-[13px] font-semibold text-[#0A84FF] underline-offset-4 hover:underline"
              >
                ટૂર બંધ કરો
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default LiveTourOverlay;
