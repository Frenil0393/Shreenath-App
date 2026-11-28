import { useEffect, useRef, type ReactNode } from "react";
import {
  motion,
  useDragControls,
  useReducedMotion,
} from "motion/react";
import { useModalScrollLock } from "../../hooks/useModalScrollLock";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useDraggableSheetPresence } from "../../hooks/useSyncedOverlay";

/** Mobile-only surface: one MotionValue controller for open/close spring curves, scrim blur, and 1:1 drag-to-dismiss. */
export default function MobileDialog({
  children,
  label,
  labelledBy,
  onClose,
  className = "",
  alert = false,
  origin: _origin,
}: {
  children: ReactNode;
  label?: string;
  labelledBy?: string;
  onClose: () => void;
  className?: string;
  alert?: boolean;
  origin?: "fab" | "center" | "bottom" | string;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const drag = useDragControls();
  const reducedMotion = Boolean(useReducedMotion());

  const {
    present,
    reduced,
    offset: y,
    scale,
    opacity,
    scrimStyle,
    handleDragStart,
    handleDragEnd,
  } = useDraggableSheetPresence({
    axis: "y",
    onClose: () => close.current(),
    dismissible: !alert,
    dismissRange: 240,
    distanceThreshold: 68,
    velocityThreshold: 260,
    projectionThreshold: 110,
    enterOffset: alert ? 10 : 22,
    exitOffset: alert ? 10 : 20,
    enterScale: alert ? 0.92 : 0.955,
    exitScale: alert ? 0.92 : 0.955,
  });

  useModalScrollLock(true);
  useDialogFocus(true, panel);

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const resize = () => {
      layer.current?.style.setProperty(
        "--m-visible-height",
        `${viewport.height}px`
      );
      layer.current?.style.setProperty(
        "--m-visible-top",
        `${viewport.offsetTop}px`
      );
    };
    resize();
    viewport.addEventListener("resize", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
    };
  }, []);

  useEffect(() => {
    document.body.classList.add("mobile-dialog-open");
    return () => {
      document.body.classList.remove("mobile-dialog-open");
      if (document.activeElement && document.activeElement.matches("input, textarea")) {
        (document.activeElement as HTMLElement).blur();
      }
      document.body.classList.remove("search-focused");
      window.dispatchEvent(new CustomEvent("mobile-keyboard-dismiss"));
    };
  }, []);

  useEffect(() => {
    const isTop = () => {
      const layers = document.querySelectorAll('[data-mobile-overlay="true"]');
      return layers[layers.length - 1] === layer.current;
    };
    const dismiss = (event: Event) => {
      if (isTop()) {
        event.preventDefault();
        close.current();
      }
    };
    const key = (event: KeyboardEvent) => {
      if (document.querySelector(".anchored-popover")) return;
      if (
        event.key === "Escape" &&
        isTop() &&
        (alert || !document.querySelector('[role="alertdialog"]'))
      ) {
        event.stopImmediatePropagation();
        close.current();
      }
    };
    window.addEventListener("mobile-dismiss-overlay", dismiss);
    document.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("mobile-dismiss-overlay", dismiss);
      document.removeEventListener("keydown", key, true);
    };
  }, [alert]);

  const isDark = typeof document !== "undefined" && document.documentElement.classList.contains("dark");
  const maxShadow = isDark
    ? "0 28px 64px rgba(0, 0, 0, 0.55), 0 6px 20px rgba(0, 0, 0, 0.35)"
    : alert
    ? "0 18px 45px rgba(0, 0, 0, 0.16), 0 3px 12px rgba(0, 0, 0, 0.05)"
    : "0 20px 50px rgba(0, 0, 0, 0.14), 0 4px 14px rgba(0, 0, 0, 0.05)";

  const canDrag = !reduced && !reducedMotion && !alert && present;

  return (
    <div
      ref={layer}
      className={"m-dialog-layer " + className}
      data-mobile-overlay="true"
      data-state={present ? "open" : "closing"}
    >
      <motion.div
        className="m-dialog-scrim"
        aria-hidden="true"
        style={scrimStyle}
        onClick={present ? () => close.current() : undefined}
      />
      <motion.div
        ref={panel}
        tabIndex={-1}
        role={alert ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-label={label}
        aria-labelledby={labelledBy}
        className="m-dialog-panel"
        style={{
          y,
          scale,
          opacity,
          boxShadow: maxShadow,
          transformOrigin: "center center",
          pointerEvents: present ? "auto" : "none",
        }}
        drag={canDrag ? "y" : false}
        dragControls={drag}
        dragListener={false}
        dragDirectionLock
        dragConstraints={{ top: 0, bottom: 560 }}
        dragElastic={{ top: 0.04, bottom: 0.22 }}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        {!alert && (
          <div
            className="m-dialog-handle"
            aria-hidden="true"
            onPointerDown={(event) => {
              if (canDrag) drag.start(event);
            }}
          >
            <span />
          </div>
        )}
        <div
          className="m-dialog-inner"
          onPointerDown={(event) => {
            if (!canDrag) return;
            const target = event.target as HTMLElement | null;
            if (
              target?.closest('.m-dialog-heading, [data-drag-handle="true"]') &&
              !target.closest('button, a, input, select, textarea, [role="button"]')
            ) {
              drag.start(event);
            }
          }}
        >
          {children}
        </div>
      </motion.div>
    </div>
  );
}
