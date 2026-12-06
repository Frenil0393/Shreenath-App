import React, { useEffect, useState, type RefObject } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronUp } from "lucide-react";
import { cancelDesktopSmoothScroll } from "../hooks/useDesktopSmoothScroll";

export interface ScrollToTopButtonProps {
  /** The scroll container element to watch and scroll to top */
  containerRef?: RefObject<HTMLElement | null>;
  /** Optional CSS selector to query container element (useful across tab switches/portals) */
  targetSelector?: string;
  /** Optional custom click / scroll-to-top handler */
  onClick?: () => void;
  /** Distance from bottom of the parent container (number in px or CSS string) */
  bottomOffset?: string | number;
  /** Scroll distance in px before the button appears (default: 120) */
  threshold?: number;
  /** Custom class name for the button */
  className?: string;
  /** Dependency to watch that might remount/reset container (e.g. active tab or viewMode) */
  watchDep?: unknown;
  /** Accessibility label */
  ariaLabel?: string;
}

/**
 * Centered floating "Scroll to Top" button styled matching the translucent
 * blue-accented edit action buttons with smooth spring animations.
 */
export default function ScrollToTopButton({
  containerRef,
  targetSelector,
  onClick,
  bottomOffset = 18,
  threshold = 120,
  className = "",
  watchDep,
  ariaLabel = "Scroll to top",
}: ScrollToTopButtonProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let activeContainer: HTMLElement | null = null;
    let rafId: number;

    const getEl = () =>
      containerRef?.current ||
      (targetSelector ? document.querySelector<HTMLElement>(targetSelector) : null);

    const checkScroll = () => {
      const el = getEl();
      if (!el) return;
      const isPast = el.scrollTop > threshold;
      setVisible(isPast);
    };

    const attachListener = () => {
      const el = getEl();
      if (el) {
        activeContainer = el;
        el.addEventListener("scroll", checkScroll, { passive: true });
        checkScroll();
      } else {
        rafId = requestAnimationFrame(attachListener);
      }
    };

    attachListener();

    // Also listen on window capture to catch scroll events on any child element
    const onCaptureScroll = (e: Event) => {
      const target = e.target as HTMLElement | null;
      const currentEl = getEl();
      if (
        target &&
        (target === currentEl ||
          (targetSelector && target.matches?.(targetSelector)) ||
          currentEl?.contains(target))
      ) {
        checkScroll();
      }
    };
    window.addEventListener("scroll", onCaptureScroll, { capture: true, passive: true });

    return () => {
      cancelAnimationFrame(rafId);
      if (activeContainer) {
        activeContainer.removeEventListener("scroll", checkScroll);
      }
      window.removeEventListener("scroll", onCaptureScroll, { capture: true });
    };
  }, [containerRef, targetSelector, threshold, watchDep]);

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (onClick) {
      onClick();
    }
    const el =
      containerRef?.current ||
      (targetSelector ? document.querySelector<HTMLElement>(targetSelector) : null);
    if (el) {
      cancelDesktopSmoothScroll(el);
      el.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const bottomStyle =
    typeof bottomOffset === "number" ? `${bottomOffset}px` : bottomOffset;

  return (
    <div
      className="scroll-to-top-anchor"
      style={{ bottom: bottomStyle }}
      aria-hidden={!visible}
    >
      <AnimatePresence>
        {visible && (
          <motion.button
            type="button"
            className={`scroll-to-top-btn ${className}`}
            aria-label={ariaLabel}
            title={ariaLabel}
            onClick={handleClick}
            initial={{ opacity: 0, scale: 0.65, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{
              opacity: 0,
              scale: 0.65,
              y: 10,
              transition: { duration: 0.16, ease: [0.32, 0, 0.67, 0] },
            }}
            transition={{
              type: "spring",
              stiffness: 460,
              damping: 26,
              mass: 0.75,
            }}
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.9 }}
          >
            <ChevronUp size={18} strokeWidth={2.6} />
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}
