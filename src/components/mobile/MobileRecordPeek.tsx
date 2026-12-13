import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  animate,
  motion,
  useMotionValue,
  usePresence,
  useReducedMotion,
  useTransform,
} from "motion/react";
import type { RecordsViewProps } from "../desktop/RecordsView";
import { useModalScrollLock } from "../../hooks/useModalScrollLock";
import { useDialogFocus } from "../../hooks/useDialogFocus";
import { parseCalendarDate } from "../../utils/calendar";
import { formatRupeeDisplay, getPendingPaymentSummary } from "../../utils/pendingPayments";
import { appleCloseTransition, appleUnitSpring, clamp01, scheduleAfterColdFrame } from "../../utils/motion";

type RecordRow = RecordsViewProps["records"][number];
export type RecordPeek = { record: RecordRow; anchor: DOMRect };

/**
 * Speech-bubble record preview popover for the mobile layout.
 * Anchors above or below the tapped record row with a triangular pointer
 * and minimal drop shadow over a crisp, unblurred background.
 */
export default function MobileRecordPeek({
  record,
  anchor,
  onClose,
}: RecordPeek & { onClose: () => void; onEdit?: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const reduced = Boolean(useReducedMotion());
  const [present, safeToRemove] = usePresence();
  const safeRemoveRef = useRef(safeToRemove);
  safeRemoveRef.current = safeToRemove;
  const presentRef = useRef(present);
  presentRef.current = present;

  const progress = useMotionValue(0);
  const bubbleOpacity = useTransform(progress, (v) => clamp01(v));
  const bubbleScale = useTransform(progress, (v) => (reduced ? 1 : 0.88 + 0.12 * clamp01(v)));

  const [position, setPosition] = useState<{
    left: number;
    top: number;
    origin: string;
    placement: "top" | "bottom";
  }>();

  useModalScrollLock(true);
  useDialogFocus(Boolean(position), panel);

  useLayoutEffect(() => {
    const element = panel.current;
    if (!element) return;
    const viewport = window.visualViewport;
    const leftEdge = (viewport?.offsetLeft ?? 0) + 12;
    const topEdge = (viewport?.offsetTop ?? 0) + 12;
    const rightEdge = leftEdge + (viewport?.width ?? window.innerWidth) - 24;
    const bottomEdge = topEdge + (viewport?.height ?? window.innerHeight) - 24;

    const width = element.offsetWidth || 286;
    const height = element.offsetHeight || 190;

    // Check if the bubble fits comfortably above the record row
    const fitsAbove = anchor.top - height - 12 >= topEdge;
    const placement = fitsAbove ? "top" : "bottom";
    const top = fitsAbove
      ? anchor.top - height - 10
      : Math.min(bottomEdge - height, anchor.bottom + 10);

    // Align bubble toward the right where action buttons are
    const right = Math.min(rightEdge, anchor.right);
    const left = Math.max(leftEdge, right - width);

    // Transform origin springs from the beak's position
    const origin =
      placement === "top"
        ? `${width - 38}px ${height}px`
        : `${width - 38}px 0px`;

    setPosition({ left, top, origin, placement });
  }, [anchor]);

  useLayoutEffect(() => {
    if (!position && present) return;
    let cancelled = false;
    let control: ReturnType<typeof animate> | null = null;
    const cancelSchedule = scheduleAfterColdFrame(present && progress.get() < 0.02, () => {
      if (cancelled) return;
      control = animate(
        progress,
        present ? 1 : 0,
        reduced ? { duration: 0.08 } : present ? appleUnitSpring : appleCloseTransition,
      );
      control.then(
        () => {
          if (!cancelled && !presentRef.current) {
            safeRemoveRef.current?.();
          }
        },
        () => {
          /* Interrupted cleanly */
        },
      );
    });
    return () => {
      cancelled = true;
      cancelSchedule();
      control?.stop();
    };
  }, [present, position, reduced, progress]);

  useEffect(() => {
    const dismiss = (event?: Event) => {
      event?.preventDefault();
      close.current();
    };
    const openingWidth = window.innerWidth;
    const resize = () => {
      if (Math.abs(window.innerWidth - openingWidth) > 1) close.current();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        dismiss(event);
      }
    };
    window.addEventListener("mobile-dismiss-overlay", dismiss);
    window.addEventListener("resize", resize);
    document.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("mobile-dismiss-overlay", dismiss);
      window.removeEventListener("resize", resize);
      document.removeEventListener("keydown", key, true);
    };
  }, []);

  const date = parseCalendarDate(record.expiryDate);
  const formattedDate = date
    ? `${String(date.getDate()).padStart(2, "0")}/${String(
        date.getMonth() + 1
      ).padStart(2, "0")}/${date.getFullYear()}`
    : record.expiryDate || "—";

  return (
    <div className="m-peek-layer" data-mobile-overlay="true" data-state={present ? "open" : "closing"}>
      <div
        className="m-peek-scrim"
        aria-hidden="true"
        onClick={present ? onClose : undefined}
      />
      <motion.div
        ref={panel}
        role="tooltip"
        aria-label={`Preview ${record.vehicleNumber}`}
        tabIndex={-1}
        className="m-record-peek"
        data-mobile-peek="true"
        data-placement={position?.placement || "top"}
        onClick={present ? onClose : undefined}
        style={{
          left: position?.left ?? 12,
          top: position?.top ?? 12,
          transformOrigin: position?.origin ?? "bottom right",
          visibility: position ? "visible" : "hidden",
          pointerEvents: present ? "auto" : "none",
          opacity: bubbleOpacity,
          scale: bubbleScale,
        }}
      >
        <div className="peek-content">
          <div className="peek-row">
            <span className="peek-label">Vehicle No. :</span>
            <span className="peek-value">{record.vehicleNumber}</span>
          </div>

          <div className="peek-row">
            <span className="peek-label">Name :</span>
            <span className="peek-value">{record.clientName || "—"}</span>
          </div>

          <div className="peek-row">
            <span className="peek-label">Mobile No. :</span>
            <span className="peek-value">{record.phoneNumber || "—"}</span>
          </div>

          <div className="peek-row">
            <span className="peek-label">Vehicle detail :</span>
            <span className="peek-value">{record.vehicleDetails || "—"}</span>
          </div>

          {(record.insuranceCompany || record.type === "insurance") && (
            <div className="peek-row">
              <span className="peek-label">Insurance Co. :</span>
              <span className="peek-value">{record.insuranceCompany || "—"}</span>
            </div>
          )}

          {record.amount && (() => {
            const summary = getPendingPaymentSummary(record.pendingSection);
            return (
              <div className="peek-row">
                <span className="peek-label">Amount :</span>
                <span className="peek-value">
                  ₹{record.amount}
                  {summary.hasPartialHistory
                    ? ` (Paid ₹${formatRupeeDisplay(summary.paidTotal)} of ₹${formatRupeeDisplay(summary.originalTotal)})`
                    : ""}
                </span>
              </div>
            );
          })()}

          {record.notes && (
            <div className="peek-row">
              <span className="peek-label">Notes :</span>
              <span className="peek-value">{record.notes}</span>
            </div>
          )}

          <div className="peek-row peek-expiry-row">
            <span className="peek-label peek-expiry-label">
              {record.type === "pending" ? "Due Date" : "Expiry Date"} :
            </span>
            <span className="peek-value peek-expiry-value">{formattedDate}</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
