import { useEffect, useRef, useState } from "react";
import type {
  CSSProperties,
  TouchEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { MessageCircle, Trash2, X } from "lucide-react";
import { NotificationStatus } from "../types";
import { NotificationListItem } from "./NotificationItem";

interface NotificationDetailProps {
  notification: NotificationListItem;
  onClose: () => void;
  onRemove: (notification: NotificationListItem) => void;
  onWhatsApp: (notification: NotificationListItem) => void;
  onMessage: (notification: NotificationListItem) => void;
  closeSignal?: number;
}

const STATUS_COLOR_MAP: Record<
  NotificationStatus,
  { light: string; dark: string }
> = {
  expired: { light: "#FF3B30", dark: "#FF453A" },
  today: { light: "#FF9500", dark: "#FF9F0A" },
  tomorrow: { light: "#FFCC00", dark: "#FFD60A" },
  in2days: { light: "#007AFF", dark: "#0A84FF" },
  inweek: { light: "#34C759", dark: "#32D74B" },
};

const DEFAULT_STATUS_COLOR = { light: "#8E8E93", dark: "#98989D" };

const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);

const formatDate = (date: Date) =>
  date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

const describeExpiry = (daysUntilExpiry: number) => {
  if (daysUntilExpiry < 0) {
    const daysAgo = Math.abs(daysUntilExpiry);
    return `Expired ${daysAgo} ${daysAgo === 1 ? "day" : "days"} ago`;
  }
  if (daysUntilExpiry === 0) return "Expiring Today";
  if (daysUntilExpiry === 1) return "Expiring Tomorrow";
  if (daysUntilExpiry === 2) return "Expiring in 2 Days";
  if (daysUntilExpiry <= 7) return "Expiring in a Week";
  return `Expiring in ${daysUntilExpiry} days`;
};

const CLOSE_DURATION_MS = 500;
const CLOSE_DURATION_S = CLOSE_DURATION_MS / 1000;
const OPEN_DURATION_S = 0.32;
const BACKDROP_OPEN_DURATION_S = 0.24;
const SHEET_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const BACKDROP_EASING = "cubic-bezier(0.32, 0.72, 0, 1)";
const VELOCITY_CLOSE_THRESHOLD = 1400;

export function NotificationDetail({
  notification,
  onClose,
  onRemove,
  onWhatsApp,
  onMessage,
  closeSignal,
}: NotificationDetailProps) {
  const [isClosing, setIsClosing] = useState(false);
  const [portalElement, setPortalElement] = useState<HTMLElement | null>(null);
  const [sheetOffset, setSheetOffset] = useState(() =>
    typeof window !== "undefined" ? window.innerHeight : 0
  );
  const sheetOffsetRef = useRef(sheetOffset);
  const setSheetOffsetImmediate = (value: number) => {
    sheetOffsetRef.current = value;
    setSheetOffset(value);
  };
  useEffect(() => {
    sheetOffsetRef.current = sheetOffset;
  }, [sheetOffset]);
  const [isDragging, setIsDragging] = useState(false);
  const startY = useRef(0);
  const initialOffsetRef = useRef(0);
  const closeTimeoutRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastExternalCloseSignalRef = useRef<number | undefined>(undefined);
  const handleCloseRef = useRef<() => void>(() => {});
  const lastYRef = useRef(0);
  const lastTimeRef = useRef(0);
  const velocityRef = useRef(0);
  const dragActiveRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const isDark =
    typeof window !== "undefined"
      ? document.documentElement.classList.contains("dark")
      : false;
  const palette =
    STATUS_COLOR_MAP[notification.status] ?? DEFAULT_STATUS_COLOR;
  const statusColor = isDark ? palette.dark : palette.light;
  const overlayBackground = (opacity: number) =>
    isDark
      ? `rgba(4, 4, 10, ${0.45 + 0.35 * opacity})`
      : `rgba(255, 255, 255, ${0.25 + 0.45 * opacity})`;

  const cancelCloseTimeout = () => {
    if (closeTimeoutRef.current) {
      window.clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
  };

  const cancelAnimationFrameTick = () => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const beginDrag = (clientY: number) => {
    if (isClosing) {
      return;
    }
    cancelCloseTimeout();
    cancelAnimationFrameTick();
    startY.current = clientY;
    initialOffsetRef.current = sheetOffsetRef.current;
    lastYRef.current = clientY;
    lastTimeRef.current = performance.now();
    velocityRef.current = 0;
    dragActiveRef.current = true;
    setIsDragging(true);
  };

  const updateDragPosition = (clientY: number) => {
    if (!dragActiveRef.current || isClosing) {
      return 0;
    }
    const delta = clientY - startY.current;
    const nextOffset = Math.max(0, initialOffsetRef.current + delta);
    setSheetOffsetImmediate(nextOffset);

    const now = performance.now();
    const elapsed = Math.max(16, now - lastTimeRef.current || 16);
    velocityRef.current = (clientY - lastYRef.current) / (elapsed / 1000);
    lastYRef.current = clientY;
    lastTimeRef.current = now;
    return delta;
  };

  const finishDrag = (options?: { cancelled?: boolean }) => {
    if (!dragActiveRef.current) {
      return;
    }

    dragActiveRef.current = false;
    activePointerIdRef.current = null;
    setIsDragging(false);

    if (options?.cancelled) {
      velocityRef.current = 0;
      setSheetOffsetImmediate(0);
      return;
    }

    const viewport = typeof window !== "undefined" ? window.innerHeight : 0;
    const closeThreshold = Math.max(160, viewport * 0.32);
    const releaseVelocity = velocityRef.current;
    velocityRef.current = 0;

    if (
      sheetOffsetRef.current > closeThreshold ||
      releaseVelocity > VELOCITY_CLOSE_THRESHOLD
    ) {
      handleCloseRef.current();
      return;
    }

    setSheetOffsetImmediate(0);
  };

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    const element = document.createElement("div");
    element.className = "notification-detail-portal";
    document.body.appendChild(element);
    setPortalElement(element);
    return () => {
      document.body.removeChild(element);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "unset";
    };
  }, []);

  useEffect(() => {
    if (!portalElement || typeof window === "undefined") {
      return;
    }
    const viewport = window.innerHeight;
    setSheetOffsetImmediate(viewport);
    cancelAnimationFrameTick();
    rafRef.current = window.requestAnimationFrame(() => {
      setSheetOffsetImmediate(0);
    });

    return () => {
      cancelAnimationFrameTick();
    };
  }, [portalElement]);

  const handleClose = () => {
    if (isClosing) {
      return;
    }
    cancelCloseTimeout();
    cancelAnimationFrameTick();
    dragActiveRef.current = false;
    activePointerIdRef.current = null;
    setIsDragging(false);
    setIsClosing(true);
    closeTimeoutRef.current = window.setTimeout(onClose, CLOSE_DURATION_MS);
  };

  handleCloseRef.current = handleClose;

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    if (isClosing) {
      return;
    }
    const touchPoint = event.touches[0];
    if (!touchPoint) {
      return;
    }
    beginDrag(touchPoint.clientY);
  };

  const handleTouchMove = (event: TouchEvent<HTMLDivElement>) => {
    if (!dragActiveRef.current || isClosing) {
      return;
    }

    const touchPoint = event.touches[0];
    if (!touchPoint) {
      return;
    }

    const delta = updateDragPosition(touchPoint.clientY);
    if (delta > 2) {
      event.preventDefault();
    }
  };

  const handleTouchEnd = () => {
    finishDrag();
  };

  const handleTouchCancel = () => {
    finishDrag({ cancelled: true });
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0 || isClosing) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointerIdRef.current = event.pointerId;
    beginDrag(event.clientY);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") {
      return;
    }
    if (activePointerIdRef.current !== event.pointerId) {
      return;
    }
    event.preventDefault();
    updateDragPosition(event.clientY);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") {
      return;
    }
    if (activePointerIdRef.current !== event.pointerId) {
      return;
    }
    event.currentTarget.releasePointerCapture(event.pointerId);
    finishDrag();
  };

  const handlePointerCancel = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse") {
      return;
    }
    if (activePointerIdRef.current !== event.pointerId) {
      return;
    }
    event.currentTarget.releasePointerCapture(event.pointerId);
    finishDrag({ cancelled: true });
  };

  useEffect(() => {
    return () => {
      cancelCloseTimeout();
    };
  }, []);

  useEffect(() => {
    if (closeSignal === undefined) {
      return;
    }
    if (lastExternalCloseSignalRef.current === closeSignal) {
      return;
    }
    lastExternalCloseSignalRef.current = closeSignal;
    handleCloseRef.current();
  }, [closeSignal]);

  const bannerStyles: CSSProperties = {
    backgroundColor: `${statusColor}10`,
    border: `1px solid ${statusColor}30`,
  };

  const viewportHeight =
    typeof window !== "undefined" ? window.innerHeight : 0;
  const opacityBaseline = Math.max(viewportHeight, 480);
  const overlayOpacity = 1 - Math.min(1, sheetOffset / opacityBaseline);
  const closeDurationVar = `${CLOSE_DURATION_S}s`;

  const overlayClassName = `absolute inset-0 backdrop-blur-2xl saturate-150 transition-opacity detail-backdrop${
    isClosing ? " closing" : ""
  }`;
  const overlayStyle: CSSProperties & Record<string, string | number> = {
    opacity: overlayOpacity,
    transition: `opacity ${BACKDROP_OPEN_DURATION_S}s ${BACKDROP_EASING}`,
    "--detail-close-duration": closeDurationVar,
    "--detail-backdrop-opacity": overlayOpacity,
    backgroundColor: overlayBackground(overlayOpacity),
  };
  if (isClosing || isDragging) {
    overlayStyle.transition = "none";
  }

  const sheetClassName = `flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-[20px] bg-white shadow-2xl dark:bg-[#1c1c1e] detail-sheet lg:max-h-[72vh] lg:rounded-[32px] lg:border lg:border-white/10 lg:bg-white/95 lg:shadow-[0_25px_80px_rgba(15,15,15,0.45)] xl:max-h-[64vh] 2xl:max-h-[56vh] dark:lg:border-white/5 dark:lg:bg-[#1c1c1e]/95${
    isClosing ? " closing" : ""
  }`;
  const sheetStyle: CSSProperties & Record<string, string | number> = {
    transform: `translateY(${sheetOffset}px)`,
    transition: `transform ${OPEN_DURATION_S}s ${SHEET_EASING}`,
    boxShadow: "0 -4px 24px rgba(0,0,0,0.12), 0 -2px 6px rgba(0,0,0,0.08)",
    "--detail-close-duration": closeDurationVar,
    "--detail-current-offset": `${sheetOffset}px`,
  };
  if (isDragging || isClosing) {
    sheetStyle.transition = "none";
  }

  if (!portalElement) {
    return null;
  }

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center px-0 pt-6 pb-0 sm:px-6 sm:py-6 lg:items-center lg:px-12 lg:py-10">
      <div
        className={overlayClassName}
        onClick={handleClose}
        onTouchStart={handleClose}
        style={overlayStyle}
      />

      <div className="relative z-[81] flex w-full max-w-md sm:max-w-lg lg:max-w-[440px] xl:max-w-[480px] 2xl:max-w-[520px]">
        <div
          className={sheetClassName}
          style={sheetStyle}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchCancel}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
        >
          <div
            className="flex cursor-pointer justify-center pt-2 pb-1"
            onClick={handleClose}
          >
            <div
              className="h-1 rounded-full transition-all duration-200"
              style={{
                width: isDragging ? "50px" : "36px",
                backgroundColor:
                  sheetOffset > 100
                    ? isDark
                      ? "#32D74B"
                      : "#34C759"
                    : isDark
                    ? "#48484A"
                    : "#D1D1D6",
              }}
            />
          </div>

          <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3 dark:border-gray-800">
            <h2
              className="text-[17px] text-gray-900 dark:text-white"
              style={{ fontWeight: 600, letterSpacing: "-0.4px" }}
            >
              Document Details
            </h2>
            <button
              onClick={handleClose}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-100 transition-all duration-150 ease-out active:scale-90 dark:bg-gray-800"
            >
              <X
                className="h-4 w-4 text-gray-600 dark:text-gray-400"
                strokeWidth={2.5}
              />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4">
            <div className="mb-4 rounded-[14px] p-4" style={bannerStyles}>
              <div
                className="mb-1 text-[24px]"
                style={{
                  fontWeight: 700,
                  color: statusColor,
                  letterSpacing: "-0.5px",
                }}
              >
                {describeExpiry(notification.daysUntilExpiry)}
              </div>
              <div
                className="text-[13px]"
                style={{ fontWeight: 500, color: statusColor }}
              >
                {formatDate(notification.expiryDate)}
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  className="mb-1 block text-[11px] tracking-wide text-gray-500 dark:text-gray-400"
                  style={{ fontWeight: 600 }}
                >
                  Vehicle Number
                </label>
                <div
                  className="rounded-[10px] bg-[#f5f5f5] px-3 py-2.5 text-[17px] uppercase text-gray-900 dark:bg-[#2c2c2e] dark:text-white"
                  style={{ fontWeight: 600, letterSpacing: "0.5px" }}
                >
                  {notification.vehicleNumber}
                </div>
              </div>

              <div>
                <label
                  className="mb-1 block text-[11px] tracking-wide text-gray-500 dark:text-gray-400"
                  style={{ fontWeight: 600 }}
                >
                  Client Name
                </label>
                <div
                  className="rounded-[10px] bg-[#f5f5f5] px-3 py-2.5 text-[17px] text-gray-900 dark:bg-[#2c2c2e] dark:text-white"
                  style={{ fontWeight: 500 }}
                >
                  {notification.clientName}
                </div>
              </div>

              <div>
                <label
                  className="mb-1 block text-[11px] tracking-wide text-gray-500 dark:text-gray-400"
                  style={{ fontWeight: 600 }}
                >
                  Document Type
                </label>
                <div
                  className="rounded-[10px] bg-[#f5f5f5] px-3 py-2.5 text-[17px] text-gray-900 dark:bg-[#2c2c2e] dark:text-white"
                  style={{ fontWeight: 500 }}
                >
                  {notification.documentType}
                </div>
              </div>

              <div>
                <label
                  className="mb-1 block text-[11px] tracking-wide text-gray-500 dark:text-gray-400"
                  style={{ fontWeight: 600 }}
                >
                  Phone Number
                </label>
                <div
                  className="rounded-[10px] bg-[#f5f5f5] px-3 py-2.5 text-[17px] text-gray-900 dark:bg-[#2c2c2e] dark:text-white"
                  style={{ fontWeight: 500 }}
                >
                  {notification.phoneNumber || "Not Provided"}
                </div>
              </div>

              {notification.notes && (
                <div>
                  <label
                    className="mb-1 block text-[11px] tracking-wide text-gray-500 dark:text-gray-400"
                    style={{ fontWeight: 600 }}
                  >
                    Client Note
                  </label>
                  <div
                    className="rounded-[10px] bg-[#f5f5f5] px-3 py-2.5 text-[15px] text-gray-900 whitespace-pre-wrap dark:bg-[#2c2c2e] dark:text-white"
                    style={{ fontWeight: 500, lineHeight: "1.5" }}
                  >
                    {notification.notes}
                  </div>
                </div>
              )}

              {notification.amount && (
                <div>
                  <label
                    className="mb-1 block text-[11px] tracking-wide text-gray-500 dark:text-gray-400"
                    style={{ fontWeight: 600 }}
                  >
                    Pending Amount
                  </label>
                  <div
                    className="rounded-[10px] bg-[#f5f5f5] px-3 py-2.5 text-[17px] text-[#FF3B30] dark:bg-[#2c2c2e] dark:text-[#FF453A]"
                    style={{ fontWeight: 600 }}
                  >
                    ₹{notification.amount}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="border-t border-gray-100 bg-gray-50/50 px-4 py-3 dark:border-gray-800 dark:bg-[#1c1c1e]">
            <div className="mb-2 flex gap-2">
              <button
                onClick={() => {
                  onWhatsApp(notification);
                  handleClose();
                }}
                className="flex flex-1 items-center justify-center gap-2 rounded-[14px] py-3 text-[15px] text-white transition-all duration-150 ease-out active:scale-[0.97]"
                style={{
                  fontWeight: 600,
                  backgroundColor: "var(--messaging-whatsapp)",
                }}
              >
                <WhatsAppIcon />
                Send WhatsApp
              </button>
              <button
                onClick={() => {
                  onMessage(notification);
                  handleClose();
                }}
                className="flex flex-1 items-center justify-center gap-2 rounded-[14px] py-3 text-[15px] text-white transition-all duration-150 ease-out active:scale-[0.97]"
                style={{
                  fontWeight: 600,
                  backgroundColor: "var(--messaging-sms)",
                }}
              >
                <MessageCircle className="h-5 w-5" strokeWidth={2.5} />
                Send Message
              </button>
            </div>
            <button
              onClick={() => onRemove(notification)}
              className="flex w-full items-center justify-center gap-2 rounded-[14px] border border-[#FF3B30]/30 bg-[#FF3B30] py-3 text-[15px] text-white transition-all duration-150 ease-out active:scale-[0.97] dark:border-[#FF453A]/30 dark:bg-[#FF453A]"
              style={{ fontWeight: 600 }}
            >
              <Trash2 className="h-4 w-4" strokeWidth={2.5} />
              Remove Notification
            </button>
          </div>

        </div>
      </div>

      <style>{`
        @keyframes notification-detail-sheet-close {
          from {
            transform: translateY(var(--detail-current-offset, 0px));
          }
          to {
            transform: translateY(110%);
          }
        }

        @keyframes notification-detail-backdrop-close {
          from {
            opacity: var(--detail-backdrop-opacity, 1);
          }
          to {
            opacity: 0;
          }
        }

        .detail-sheet.closing {
          animation: notification-detail-sheet-close var(--detail-close-duration, 0.5s) cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }

        .detail-backdrop.closing {
          animation: notification-detail-backdrop-close var(--detail-close-duration, 0.5s) cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
      `}</style>
    </div>,
    portalElement
  );
}
