import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  motion,
} from "motion/react";
import {
  Bell,
  ChevronLeft,
  LayoutDashboard,
  NotebookPen,
  MessageCircle,
  Settings,
  Menu,
  X,
  ChevronRight,
  Building2,
  Clock,
  ArrowLeftRight,
  type LucideIcon,
} from "lucide-react";
import type { RecordType } from "../../types";
import { useModalScrollLock } from "../../hooks/useModalScrollLock";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { useDraggableSheetPresence } from "../../hooks/useSyncedOverlay";
import { SmallAppIcon } from "../SmallAppIcon";

export type MobileDestination =
  | "dashboard"
  | "record"
  | "instant"
  | "pending"
  | "ledger"
  | "settings"
  | "notifications";
const pages = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "record", label: "Client records", icon: NotebookPen },
  { id: "instant", label: "Messages", icon: MessageCircle },
  { id: "pending", label: "Pending details", icon: Clock },
  { id: "ledger", label: "Branch ledger", icon: ArrowLeftRight },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "settings", label: "Settings", icon: Settings },
] as const;
import { LiquidGlassTabBar, mobileCategories } from "./LiquidGlass";
export { mobileCategories };

function DrawerNavItem({
  id,
  label,
  icon: Icon,
  isActive,
  badge,
  onChoose,
  index,
}: {
  id: string;
  label: string;
  icon: LucideIcon;
  isActive: boolean;
  badge?: number;
  onChoose: () => void;
  index: number;
}) {
  const [pressed, setPressed] = useState(false);
  const pressedRef = useRef(false);

  const startPress = () => {
    pressedRef.current = true;
    setPressed(true);
  };

  const endPress = () => {
    if (pressedRef.current) {
      pressedRef.current = false;
      setPressed(false);
    }
  };

  const checkBounds = (clientX: number, clientY: number, target: HTMLElement) => {
    if (!pressedRef.current) return;
    const rect = target.getBoundingClientRect();
    const isInside =
      clientX >= rect.left - 8 &&
      clientX <= rect.right + 8 &&
      clientY >= rect.top - 8 &&
      clientY <= rect.bottom + 8;
    if (!isInside && pressedRef.current) {
      pressedRef.current = false;
      setPressed(false);
    } else if (isInside && !pressedRef.current) {
      pressedRef.current = true;
      setPressed(true);
    }
  };

  useEffect(() => {
    if (!pressed) return;
    const handleGlobalRelease = () => {
      if (pressedRef.current) {
        pressedRef.current = false;
        setPressed(false);
      }
    };
    window.addEventListener("pointerup", handleGlobalRelease, { passive: true });
    window.addEventListener("pointercancel", handleGlobalRelease, { passive: true });
    window.addEventListener("touchend", handleGlobalRelease, { passive: true });
    window.addEventListener("touchcancel", handleGlobalRelease, { passive: true });
    return () => {
      window.removeEventListener("pointerup", handleGlobalRelease);
      window.removeEventListener("pointercancel", handleGlobalRelease);
      window.removeEventListener("touchend", handleGlobalRelease);
      window.removeEventListener("touchcancel", handleGlobalRelease);
    };
  }, [pressed]);

  return (
    <motion.button
      initial={{ opacity: 0, x: 14 }}
      animate={{ opacity: 1, x: 0, scale: pressed ? 0.965 : 1 }}
      transition={{
        opacity: { duration: 0.18, delay: 0.02 + index * 0.022, ease: [0.32, 0.72, 0, 1] },
        x: { type: "spring", damping: 32, stiffness: 420, delay: 0.02 + index * 0.022 },
        scale: { type: "spring", stiffness: 500, damping: 28 },
      }}
      aria-current={isActive ? "page" : undefined}
      className={pressed ? "is-pressed" : undefined}
      onClick={onChoose}
      onPointerDown={(e) => {
        if (e.button === 0) startPress();
      }}
      onPointerMove={(e) => {
        checkBounds(e.clientX, e.clientY, e.currentTarget);
      }}
      onPointerUp={endPress}
      onPointerCancel={endPress}
      onPointerLeave={endPress}
      onTouchStart={() => startPress()}
      onTouchMove={(e) => {
        const touch = e.touches[0];
        if (touch) {
          checkBounds(touch.clientX, touch.clientY, e.currentTarget);
        }
      }}
      onTouchEnd={endPress}
      onTouchCancel={endPress}
      onBlur={endPress}
    >
      <span className={"m-menu-icon " + id}>
        <Icon size={20} />
      </span>
      <span className="flex-1 text-left">{label}</span>
      {badge !== undefined && badge > 0 && (
        <span className="mr-1.5 px-2 py-0.5 text-[11px] font-bold rounded-full bg-[#007aff] text-white">
          {badge}
        </span>
      )}
      <ChevronRight size={16} />
    </motion.button>
  );
}

function Drawer({
  active,
  status,
  activeBranch = 'jamkandorna',
  pendingCount = 0,
  onChoose,
  onClose,
}: {
  active: MobileDestination;
  status: string;
  activeBranch?: string;
  pendingCount?: number;
  onChoose: (page: MobileDestination) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const {
    present,
    reduced,
    offset: x,
    opacity,
    scrimStyle,
    handleDragStart,
    handleDragEnd,
  } = useDraggableSheetPresence({
    axis: "x",
    onClose: () => close.current(),
    dismissible: true,
    dismissRange: 260,
    distanceThreshold: 60,
    velocityThreshold: 240,
    projectionThreshold: 105,
    enterOffset: 320,
    exitOffset: 332,
    enterScale: 1,
    exitScale: 1,
  });
  useModalScrollLock(present);
  useDialogFocus(present, panel);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        close.current();
      }
    };
    const back = (event: Event) => {
      event.preventDefault();
      close.current();
    };
    document.addEventListener("keydown", key, true);
    window.addEventListener("mobile-dismiss-overlay", back);
    return () => {
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("mobile-dismiss-overlay", back);
    };
  }, []);

  return (
    <div
      className="m-drawer-layer"
      data-mobile-overlay="true"
      data-state={present ? "open" : "closing"}
      style={{ pointerEvents: present ? "auto" : "none" }}
    >
      <motion.div
        className="m-drawer-scrim"
        aria-hidden="true"
        style={{ ...scrimStyle, pointerEvents: present ? "auto" : "none" }}
        onClick={present ? onClose : undefined}
      />
      <motion.aside
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Navigation"
        className="m-drawer"
        style={{
          x,
          opacity,
          pointerEvents: present ? "auto" : "none",
          boxShadow:
            "inset 0 1px 0 var(--m-rim), inset 0 -1px 0 var(--m-inner-rim), 0 20px 56px rgba(10, 16, 36, 0.24), 0 4px 16px rgba(0, 0, 0, 0.08)",
        }}
        drag={reduced ? false : "x"}
        dragDirectionLock
        dragMomentum={false}
        dragConstraints={{ left: 0, right: 480 }}
        dragElastic={{ left: 0.02, right: 0.08 }}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <header>
          <SmallAppIcon />
          <div>
            <strong>Shreenath Auto</strong>
            <small>{status}</small>
          </div>
          <button
            type="button"
            className="m-drawer-close-btn"
            onClick={onClose}
            aria-label="Close menu"
          >
            <X size={19} />
          </button>
        </header>
        <nav aria-label="Main navigation">
          {pages.map(({ id, label, icon: Icon }, index) => (
            <DrawerNavItem
              key={id}
              id={id}
              label={label}
              icon={Icon}
              isActive={active === id}
              badge={id === 'pending' ? pendingCount : undefined}
              onChoose={() => onChoose(id)}
              index={index}
            />
          ))}
        </nav>
        <footer className="m-drawer-footer">
          <div className="m-drawer-branch-badge">
            <Building2 size={16} className="text-[#007aff] flex-none" />
            <div className="flex flex-col min-w-0">
              <span className="text-[10px] uppercase font-bold tracking-wider text-[#8e8e93]">
                Active Branch
              </span>
              <strong className="text-[13px] font-bold text-black dark:text-white truncate">
                {activeBranch === 'dhoraji' ? 'Dhoraji' : 'Jamkandorna'}
              </strong>
            </div>
          </div>
        </footer>
      </motion.aside>
    </div>
  );
}

export function MobileHeader({
  title,
  active,
  status,
  count,
  pendingCount = 0,
  activeBranch = 'jamkandorna',
  onNavigate,
  onNotifications,
  onBack,
}: {
  title: string;
  active: MobileDestination;
  status: string;
  count: number;
  pendingCount?: number;
  activeBranch?: string;
  onNavigate: (page: MobileDestination) => void;
  onNotifications: () => void;
  onBack?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <>
      <header className="m-header" data-tour-id="tour-header">
        {onBack && (
          <button
            type="button"
            className="m-header-button m-header-back"
            onClick={onBack}
            aria-label="Back"
          >
            <ChevronLeft size={22} />
          </button>
        )}
        <div className="m-header-brand">
          <SmallAppIcon />
          <div>
            <h1>Shreenath Auto</h1>
            <span className="sr-only">
              {title}. {status}
            </span>
          </div>
        </div>
        <div className="m-header-controls">
          <button
            type="button"
            className="m-header-button"
            onClick={onNotifications}
            aria-label={
              count ? `Notifications, ${count} reminders` : "Notifications"
            }
            data-tour-id="tour-mobile-notifications"
          >
            <Bell size={19} />
            {count > 0 && (
              <span className="m-count">{count > 99 ? "99+" : count}</span>
            )}
          </button>
          <button
            type="button"
            className="m-header-button"
            onClick={() => setMenuOpen(true)}
            aria-label="Open navigation menu"
            data-tour-id="tour-mobile-navigation"
          >
            <Menu size={20} />
          </button>
        </div>
      </header>
      {createPortal(
        <AnimatePresence>
          {menuOpen && (
            <Drawer
              active={active}
              status={status}
              activeBranch={activeBranch}
              pendingCount={pendingCount}
              onClose={() => setMenuOpen(false)}
              onChoose={(page) => {
                setMenuOpen(false);
                onNavigate(page);
              }}
            />
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}

export function MobileCategoryBar({
  value,
  onChange,
  hidden,
}: {
  value: RecordType;
  onChange: (value: RecordType) => void;
  hidden: boolean;
}) {
  return <LiquidGlassTabBar value={value} onChange={onChange} hidden={hidden} />;
}
