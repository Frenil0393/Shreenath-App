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

  useModalScrollLock(present);
  useDialogFocus(present, panel);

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
    if (!present) return;
    document.body.classList.add("mobile-dialog-open");
    return () => {
      const stillOpen = document.querySelectorAll('.m-dialog-layer[data-state="open"]').length > 1;
      if (!stillOpen) {
        document.body.classList.remove("mobile-dialog-open");
      }
      if (document.activeElement && document.activeElement.matches("input, textarea")) {
        (document.activeElement as HTMLElement).blur();
      }
      document.body.classList.remove("search-focused");
      window.dispatchEvent(new CustomEvent("mobile-keyboard-dismiss"));
    };
  }, [present]);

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
    ? "0 24px 56px rgba(0, 0, 0, 0.52), 0 6px 18px rgba(0, 0, 0, 0.32)"
    : alert
    ? "0 16px 40px rgba(0, 0, 0, 0.14), 0 3px 10px rgba(0, 0, 0, 0.05)"
    : "0 18px 46px rgba(0, 0, 0, 0.12), 0 4px 14px rgba(0, 0, 0, 0.04)";

  const dragAllowed = !reduced && !reducedMotion && !alert;
  const canDrag = dragAllowed && present;

  return (
    <div
      ref={layer}
      className={"m-dialog-layer " + className}
      data-mobile-overlay="true"
      data-state={present ? "open" : "closing"}
      style={{ pointerEvents: present ? "auto" : "none" }}
    >
      <motion.div
        className="m-dialog-scrim"
        aria-hidden="true"
        style={{ ...scrimStyle, pointerEvents: present ? "auto" : "none" }}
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
        drag={dragAllowed ? "y" : false}
        dragControls={drag}
        dragListener={false}
        dragDirectionLock
        dragMomentum={false}
        dragConstraints={{ top: 0, bottom: 900 }}
        dragElastic={{ top: 0.04, bottom: 0.18 }}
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
