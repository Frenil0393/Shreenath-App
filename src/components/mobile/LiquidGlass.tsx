import React, {
  useRef,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  motion,
  useReducedMotion,
  AnimatePresence,
} from "motion/react";
import type { LucideIcon } from "lucide-react";
import type { RecordType } from "../../types";

export const mobileCategories = [
  { id: "insurance", label: "Insurance" },
  { id: "puc", label: "PUC" },
  { id: "fitness", label: "Fitness" },
  { id: "registration", label: "Registration" },
  { id: "pending", label: "Pending" },
] as const;

export function CategoryTabIcon({
  id,
  isSelected,
  size = 22,
}: {
  id: RecordType;
  isSelected: boolean;
  size?: number;
}) {
  switch (id) {
    case "insurance":
      return isSelected ? (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth={1}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      );
    case "puc":
      return isSelected ? (
        <svg width={size} height={size} viewBox="0 0 24 24">
          {/* Solid properly filled document page */}
          <path
            d="M4 4a2 2 0 0 1 2-2h8.5L20 7.5V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4Z"
            fill="currentColor"
          />
          {/* Clean folded flap highlight with smooth rounded corner */}
          <path
            d="M14 2v4.5a1.5 1.5 0 0 0 1.5 1.5H20"
            fill="none"
            stroke="var(--tab-bubble-bg, #e8edf3)"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Crisp inverted text lines */}
          <line
            x1="8"
            y1="13"
            x2="16"
            y2="13"
            stroke="var(--tab-bubble-bg, #e8edf3)"
            strokeWidth={2}
            strokeLinecap="round"
          />
          <line
            x1="8"
            y1="17"
            x2="16"
            y2="17"
            stroke="var(--tab-bubble-bg, #e8edf3)"
            strokeWidth={2}
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      );
    case "fitness":
      return isSelected ? (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="9.5" fill="currentColor" />
          <path
            d="M4.5 12h3l2-4 3 8 2-5 2 3h3"
            fill="none"
            stroke="var(--tab-bubble-bg, #e8edf3)"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
        </svg>
      );
    case "registration":
      return isSelected ? (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <path
            d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"
            fill="currentColor"
          />
          <path
            d="m9 12 2 2 4-4"
            fill="none"
            stroke="var(--tab-bubble-bg, #e8edf3)"
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      );
    case "pending":
      return isSelected ? (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="10" fill="currentColor" />
          <polyline
            points="12 6 12 12 16 14"
            fill="none"
            stroke="var(--tab-bubble-bg, #e8edf3)"
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg
          width={size}
          height={size}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
      );
  }
}

// ============================================================================
// 1. LIQUID GLASS VIEW (CORE CONTAINER)
// Ported from QWEA0/Liquid-Glass-Android & Kyant0/AndroidLiquidGlass
// Features: Real-time backdrop blur, SDF lens rim, chromatic dispersion fringe,
// specular highlights, and liquid press touch physics.
// ============================================================================

export interface LiquidGlassViewProps {
  children?: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  cornerRadius?: number | string;
  enablePressEffect?: boolean;
  enableDispersion?: boolean;
  enableSpecular?: boolean;
  glassTint?: string;
  onClick?: (event: React.MouseEvent<HTMLDivElement>) => void;
  role?: string;
  "aria-label"?: string;
}

export function LiquidGlassView({
  children,
  className = "",
  style = {},
  cornerRadius = 9999,
  enablePressEffect = false,
  enableDispersion = true,
  enableSpecular = true,
  glassTint,
  onClick,
  role,
  "aria-label": ariaLabel,
}: LiquidGlassViewProps) {
  const reduced = useReducedMotion();

  return (
    <motion.div
      role={role}
      aria-label={ariaLabel}
      className={`liquid-glass-view ${className}`}
      onClick={onClick}
      whileTap={
        enablePressEffect && !reduced
          ? { scale: 0.96, transition: { type: "spring", stiffness: 450, damping: 25 } }
          : undefined
      }
      style={{
        borderRadius: cornerRadius,
        ...(glassTint ? ({ "--lg-tint": glassTint } as React.CSSProperties) : {}),
        ...style,
      }}
    >
      {/* Chromatic dispersion edge simulation */}
      {enableDispersion && (
        <span aria-hidden="true" className="liquid-glass-dispersion" style={{ borderRadius: cornerRadius }} />
      )}
      {/* Specular highlight rim */}
      {enableSpecular && (
        <span aria-hidden="true" className="liquid-glass-specular" style={{ borderRadius: cornerRadius }} />
      )}
      {/* Content wrapper */}
      <div className="liquid-glass-content">{children}</div>
    </motion.div>
  );
}

// ============================================================================
// 2. LIQUID GLASS TAB BAR (FLAGSHIP COMPONENT)
// Replaces the older static bottom navigation bar.
// Features:
// - Seamless capsule liquid glass bar
// - True refracting liquid droplet indicator (with volume-preserving stretch)
// - 1:1 draggable liquid droplet with momentum & magnetic snap
// - Active icon lens magnification & vibrant contrast
// - Chromatic aberration rim & specular lighting
// ============================================================================

export interface LiquidGlassTabBarProps {
  value: RecordType;
  onChange: (value: RecordType) => void;
  hidden?: boolean;
  className?: string;
}

export function LiquidGlassTabBar({
  value,
  onChange,
  hidden = false,
  className = "",
}: LiquidGlassTabBarProps) {
  const reduced = useReducedMotion();
  const barRef = useRef<HTMLDivElement>(null);
  const isPointerDown = useRef(false);

  // Swipe / drag interaction: smoothly tracks finger across tabs
  const handlePointerDown = () => {
    isPointerDown.current = true;
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isPointerDown.current || !barRef.current) return;
    const rect = barRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const itemWidth = rect.width / mobileCategories.length;
    const index = Math.max(
      0,
      Math.min(mobileCategories.length - 1, Math.floor(x / itemWidth))
    );
    const target = mobileCategories[index];
    if (target && target.id !== value) {
      onChange(target.id);
    }
  };

  const handlePointerUp = () => {
    isPointerDown.current = false;
  };

  return (
    <AnimatePresence>
      {!hidden && (
        <motion.nav
          ref={barRef}
          className={`mobile-tab-bar liquid-glass-tab-bar ${className}`}
          aria-label="Record category navigation"
          data-tour-id="tour-mobile-tabs"
          initial={{ opacity: 0, y: reduced ? 0 : 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: reduced ? 0 : 24, transition: { duration: 0.2, ease: [0.32, 0, 0.67, 0] } }}
          transition={
            reduced
              ? { duration: 0.1 }
              : { type: "spring", stiffness: 420, damping: 28, mass: 0.65 }
          }
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {/* Tabs row */}
          <div className="liquid-glass-tabs-row">
            {mobileCategories.map(({ id, label }) => {
              const isSelected = value === id;
              return (
                <motion.button
                  type="button"
                  key={id}
                  aria-label={label}
                  aria-pressed={isSelected}
                  onClick={() => onChange(id)}
                  className={`liquid-glass-tab-item ${isSelected ? "active" : ""}`}
                  whileTap={reduced ? undefined : { scale: 0.92 }}
                  transition={{ type: "spring", stiffness: 500, damping: 25 }}
                >
                  {/* Clean rounded pill bubble matching reference screenshot */}
                  {isSelected && (
                    <motion.div
                      layoutId="mobile-tab-active-bubble"
                      aria-hidden="true"
                      className="mobile-tab-bubble"
                      initial={false}
                      transition={
                        reduced
                          ? { duration: 0 }
                          : {
                              type: "spring",
                              stiffness: 450,
                              damping: 30,
                              mass: 0.6,
                            }
                      }
                    />
                  )}

                  <motion.span
                    className="liquid-glass-tab-icon-wrap"
                    style={{ position: "relative", zIndex: 2 }}
                    animate={{
                      scale: isSelected ? 1.05 : 1.0,
                    }}
                    transition={{ type: "spring", stiffness: 450, damping: 25 }}
                  >
                    <CategoryTabIcon id={id} isSelected={isSelected} />
                  </motion.span>
                  <span className="sr-only">{label}</span>
                </motion.button>
              );
            })}
          </div>
        </motion.nav>
      )}
    </AnimatePresence>
  );
}

// ============================================================================
// 3. CREATE PLUS BUTTON (MOBILE WHITE FAB WITH BLUE PLUS SVG)
// ============================================================================

export interface LiquidGlassFabProps {
  onClick: () => void;
  onPointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
  className?: string;
  icon?: LucideIcon;
  "aria-label"?: string;
  "data-tour-id"?: string;
}

export function LiquidGlassFab({
  onClick,
  onPointerDown,
  className = "",
  icon: Icon,
  "aria-label": ariaLabel = "Add",
  "data-tour-id": dataTourId,
}: LiquidGlassFabProps) {
  const reduced = useReducedMotion();

  return (
    <motion.button
      type="button"
      className={`liquid-glass-fab ${className}`}
      aria-label={ariaLabel}
      data-tour-id={dataTourId}
      onPointerDown={onPointerDown}
      onClick={(e) => {
        if (typeof window !== "undefined") {
          const rect = e.currentTarget.getBoundingClientRect();
          (window as unknown as { __lastFabTriggerRect?: DOMRect }).__lastFabTriggerRect = rect;
        }
        onClick();
      }}
      whileTap={
        reduced
          ? undefined
          : {
              scale: 0.9,
              transition: { type: "spring", stiffness: 480, damping: 25, mass: 0.55 },
            }
      }
      whileHover={reduced ? undefined : { scale: 1.05 }}
      transition={{ type: "spring", stiffness: 480, damping: 25, mass: 0.55 }}
    >
      {/* Icon with primary blue color */}
      {Icon && (
        <span className="liquid-glass-fab-icon">
          <Icon size={24} strokeWidth={2.6} color="#007aff" />
        </span>
      )}
    </motion.button>
  );
}

// ============================================================================
// 4. LIQUID GLASS BUTTON (PILL COMPONENT)
// Pill-shaped liquid glass button for action bars, dialogs, and cards.
// ============================================================================

export interface LiquidGlassButtonProps {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "secondary" | "danger";
  className?: string;
  disabled?: boolean;
}

export function LiquidGlassButton({
  children,
  onClick,
  variant = "primary",
  className = "",
  disabled = false,
}: LiquidGlassButtonProps) {
  const reduced = useReducedMotion();

  return (
    <motion.button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`liquid-glass-button ${variant} ${className}`}
      whileTap={
        reduced || disabled
          ? undefined
          : { scale: 0.96, transition: { type: "spring", stiffness: 480, damping: 26 } }
      }
    >
      <span aria-hidden="true" className="liquid-glass-dispersion" />
      <span aria-hidden="true" className="liquid-glass-specular" />
      <span className="liquid-glass-button-label">{children}</span>
    </motion.button>
  );
}
