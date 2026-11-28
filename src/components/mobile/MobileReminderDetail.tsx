import { useEffect, useId, useRef, type ComponentProps } from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import {
  X,
  Calendar,
  Phone,
  User,
  Trash2,
} from "lucide-react";
import { WhatsAppIcon, SmsIcon } from "../icons/MessagingIcons";
import { CategoryTabIcon } from "./LiquidGlass";
import MobileDialog from "./MobileDialog";
import type ReminderDetail from "../desktop/ReminderDetail";

const gujCategoryLabels: Record<string, string> = {
  insurance: "વીમો",
  puc: "પી.યુ.સી.",
  fitness: "ફિટનેસ",
  registration: "આર.સી.",
  pending: "બાકી ફી",
};

const gujCategoryColors: Record<string, { bg: string; text: string; iconBg: string }> = {
  insurance: { bg: "rgba(0, 122, 255, 0.12)", text: "#007aff", iconBg: "#007aff" },
  puc: { bg: "rgba(52, 199, 89, 0.14)", text: "#34c759", iconBg: "#34c759" },
  fitness: { bg: "rgba(255, 149, 0, 0.14)", text: "#ff9500", iconBg: "#ff9500" },
  registration: { bg: "rgba(175, 82, 222, 0.14)", text: "#af52de", iconBg: "#af52de" },
  pending: { bg: "rgba(255, 59, 48, 0.12)", text: "#ff3b30", iconBg: "#ff3b30" },
};

const urgencyBadge = (status: string, daysUntilExpiry: number) => {
  switch (status) {
    case "expired":
      return {
        label: "મુદત પૂરી",
        bg: "rgba(255, 59, 48, 0.12)",
        text: "#ff3b30",
      };
    case "today":
      return {
        label: "આજે",
        bg: "rgba(255, 149, 0, 0.14)",
        text: "#ff9500",
      };
    case "tomorrow":
      return {
        label: "આવતીકાલે",
        bg: "rgba(255, 159, 10, 0.14)",
        text: "#ff9f0a",
      };
    case "in2days":
      return {
        label: "૨ દિવસમાં",
        bg: "rgba(0, 122, 255, 0.12)",
        text: "#007aff",
      };
    case "inweek":
    default:
      return {
        label: `${daysUntilExpiry} દિવસમાં`,
        bg: "rgba(142, 142, 147, 0.12)",
        text: "#8e8e93",
      };
  }
};

export default function MobileReminderDetail(
  p: ComponentProps<typeof ReminderDetail>
) {
  const n = p.notification;
  const titleId = useId();
  const signal = useRef(p.closeSignal);
  const closeRef = useRef(p.onClose);
  closeRef.current = p.onClose;

  useEffect(() => {
    if (signal.current !== p.closeSignal) {
      signal.current = p.closeSignal;
      closeRef.current();
    }
  }, [p.closeSignal]);

  const catStyle = gujCategoryColors[n.recordType] || {
    bg: "rgba(0, 122, 255, 0.12)",
    text: "#007aff",
    iconBg: "#007aff",
  };
  const catLabel = gujCategoryLabels[n.recordType] || n.documentType;
  const urg = urgencyBadge(n.status, n.daysUntilExpiry);

  return createPortal(
    <MobileDialog
      label={n.vehicleNumber}
      labelledBy={titleId}
      onClose={p.onClose}
      className="m-notif-detail-dialog"
      origin="center"
    >
      <div className="m-notif-detail-card-body">
        {/* Header (supports swipe-down drag on non-button region) */}
        <header className="m-notif-detail-header" data-drag-handle="true">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <span
              className="w-11 h-11 rounded-[14px] flex items-center justify-center text-white flex-none shadow-sm"
              style={{ backgroundColor: catStyle.iconBg }}
            >
              <CategoryTabIcon id={n.recordType} isSelected={false} size={22} />
            </span>
            <div className="flex flex-col min-w-0">
              <h2
                id={titleId}
                className="text-[19px] font-extrabold tracking-tight text-black dark:text-white truncate"
              >
                {n.vehicleNumber}
              </h2>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span
                  className="m-notif-badge"
                  style={{ backgroundColor: catStyle.bg, color: catStyle.text }}
                >
                  <CategoryTabIcon id={n.recordType} isSelected={false} size={12} />
                  <span>{catLabel}</span>
                </span>
              </div>
            </div>
          </div>

          <motion.button
            type="button"
            aria-label="Close reminder"
            onClick={p.onClose}
            className="m-dialog-close-btn"
            whileTap={{ scale: 0.9 }}
            transition={{ type: "spring", stiffness: 480, damping: 26 }}
          >
            <X size={18} />
          </motion.button>
        </header>

        {/* Structured Inset Detail Card */}
        <div className="m-detail-card">
          {/* Client row */}
          <div className="m-detail-row">
            <div className="flex items-center gap-2.5 text-[#8e8e93]">
              <User size={16} />
              <span className="text-[13px] font-medium">Client</span>
            </div>
            <strong className="text-[14px] font-semibold text-black dark:text-white text-right truncate max-w-[180px]">
              {n.clientName || "Unnamed client"}
            </strong>
          </div>

          {/* Phone row with direct call action */}
          {n.phoneNumber && (
            <div className="m-detail-row">
              <div className="flex items-center gap-2.5 text-[#8e8e93]">
                <Phone size={16} />
                <span className="text-[13px] font-medium">Phone</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[13.5px] font-semibold text-black dark:text-white">
                  {n.phoneNumber}
                </span>
                <a
                  href={"tel:" + n.phoneNumber.replace(/\D/g, "")}
                  className="w-7 h-7 rounded-full bg-[#34c759]/15 text-[#34c759] flex items-center justify-center active:scale-90 transition-transform"
                  title="Call client"
                >
                  <Phone size={13} />
                </a>
              </div>
            </div>
          )}

          {/* Expiry Date row */}
          <div className="m-detail-row">
            <div className="flex items-center gap-2.5 text-[#8e8e93]">
              <Calendar size={16} />
              <span className="text-[13px] font-medium">Due Date</span>
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className="text-[13.5px] font-semibold text-black dark:text-white">
                {n.expiryDate.toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </span>
              <span
                className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full"
                style={{ backgroundColor: urg.bg, color: urg.text }}
              >
                {urg.label}
              </span>
            </div>
          </div>

          {/* Amount if pending fees */}
          {n.amount && (
            <div className="m-detail-row">
              <div className="flex items-center gap-2.5 text-[#ff3b30]">
                <span className="text-[15px] font-bold">₹</span>
                <span className="text-[13px] font-semibold text-[#ff3b30]">Amount</span>
              </div>
              <strong className="text-[16px] font-bold text-[#ff3b30]">
                ₹{n.amount}
              </strong>
            </div>
          )}

          {/* Notes row if present */}
          {n.notes && (
            <div className="m-detail-row flex-col items-start gap-1">
              <span className="text-[12px] font-semibold text-[#8e8e93]">Notes</span>
              <p className="text-[13px] text-black/80 dark:text-white/80 whitespace-pre-wrap leading-relaxed">
                {n.notes}
              </p>
            </div>
          )}
        </div>

        {/* Action Buttons */}
        <footer className="m-reminder-actions">
          {/* Primary Channel Buttons */}
          <div className="m-channel-row">
            {/* WhatsApp Button */}
            <motion.button
              type="button"
              className="m-reminder-wa-btn"
              disabled={!n.phoneNumber}
              onClick={() => {
                p.onWhatsApp(n);
                p.onClose();
              }}
              whileTap={{ scale: 0.96 }}
              transition={{ type: "spring", stiffness: 480, damping: 26 }}
            >
              <WhatsAppIcon className="h-5 w-5" />
              <span>WhatsApp</span>
            </motion.button>

            {/* Message / SMS Button */}
            <motion.button
              type="button"
              className="m-reminder-sms-btn"
              disabled={!n.phoneNumber}
              onClick={() => {
                p.onMessage(n);
                p.onClose();
              }}
              whileTap={{ scale: 0.96 }}
              transition={{ type: "spring", stiffness: 480, damping: 26 }}
            >
              <SmsIcon className="h-5 w-5" />
              <span>Message</span>
            </motion.button>
          </div>

          {/* Secondary: Dismiss Reminder Button */}
          <motion.button
            type="button"
            className="m-reminder-dismiss-btn"
            onClick={() => {
              p.onRemove(n);
              p.onClose();
            }}
            whileTap={{ scale: 0.97 }}
            transition={{ type: "spring", stiffness: 480, damping: 26 }}
          >
            <Trash2 size={16} />
            <span>Dismiss Reminder</span>
          </motion.button>
        </footer>
      </div>
    </MobileDialog>,
    document.body
  );
}
