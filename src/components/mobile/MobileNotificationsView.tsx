import { memo, useDeferredValue, useMemo, useRef, useState, useEffect, useLayoutEffect } from "react";
import { animate, AnimatePresence, motion, useMotionValue, usePresence, useReducedMotion } from "motion/react";
import {
  ArrowUpDown,
  Trash2,
  Calendar,
  AlertCircle,
  Phone,
  Check,
  ChevronDown,
  ExternalLink,
  RotateCcw,
} from "lucide-react";
import { WhatsAppIcon, SmsIcon } from "../icons/MessagingIcons";
import { CheckmarkCircle } from "../icons/Checkmark";
import { LiquidGlassFab, CategoryTabIcon } from "./LiquidGlass";
import SearchField from "../desktop/SearchField";
import MobileNotificationTabs from "./MobileNotificationTabs";
import ScrollToTopButton from "../ScrollToTopButton";
import {
  appleCloseTransition,
  appleUnitSpring,
  mobileDialogSpring,
  mobileExitEase,
  mobileIosEase,
  scheduleAfterColdFrame,
} from "../../utils/motion";
import { useSyncedScrim } from "../../hooks/useSyncedOverlay";
import type { NotificationListItem } from "../NotificationItem";
import type { SentReminderEntry } from "../../types";
import { useScrollHideToolbar } from "../../hooks/useScrollHideToolbar";

export interface MobileNotificationsViewProps {
  total: number;
  buckets: { key: string; label: string; items: NotificationListItem[]; onClear: () => void }[];
  groups: { dateKey: string; label: string; items: SentReminderEntry[] }[];
  hasHistory: boolean;
  viewMode: "active" | "sent";
  onViewMode: (value: "active" | "sent") => void;
  onOpen: (item: NotificationListItem) => void;
  onWhatsApp: (item: NotificationListItem) => void;
  onSms: (item: NotificationListItem) => void;
  onRemove: (item: NotificationListItem) => void;
  onClearAll: () => void;
  onClearSent: () => void;
  onClearDay: (day: string) => void;
  formatTime: (value: number) => string;
}

const gujCategoryLabels: Record<string, string> = {
  insurance: "વીમો",
  puc: "પી.યુ.સી.",
  fitness: "ફિટનેસ",
  registration: "આર.સી.",
  pending: "બાકી ફી",
};

const gujCategoryColors: Record<string, { bg: string; text: string }> = {
  insurance: { bg: "rgba(0, 122, 255, 0.12)", text: "#007aff" },
  puc: { bg: "rgba(52, 199, 89, 0.14)", text: "#34c759" },
  fitness: { bg: "rgba(255, 149, 0, 0.14)", text: "#ff9500" },
  registration: { bg: "rgba(175, 82, 222, 0.14)", text: "#af52de" },
  pending: { bg: "rgba(255, 59, 48, 0.12)", text: "#ff3b30" },
};

const urgencyBadge = (status: string, daysUntilExpiry: number) => {
  switch (status) {
    case "expired":
      return {
        guj: "મુદત પૂરી",
        en: `Expired (${Math.abs(daysUntilExpiry)}d)`,
        bg: "rgba(255, 59, 48, 0.12)",
        text: "#ff3b30",
      };
    case "today":
      return {
        guj: "આજે",
        en: "Due today",
        bg: "rgba(255, 149, 0, 0.14)",
        text: "#ff9500",
      };
    case "tomorrow":
      return {
        guj: "આવતીકાલે",
        en: "Tomorrow",
        bg: "rgba(255, 159, 10, 0.14)",
        text: "#ff9f0a",
      };
    case "in2days":
      return {
        guj: "૨ દિવસ",
        en: "In 2 days",
        bg: "rgba(0, 122, 255, 0.12)",
        text: "#007aff",
      };
    case "inweek":
    default:
      return {
        guj: `${daysUntilExpiry} દિવસ`,
        en: `In ${daysUntilExpiry}d`,
        bg: "rgba(142, 142, 147, 0.12)",
        text: "#8e8e93",
      };
  }
};

const dateLabel = (date: Date) =>
  date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

const matches = (query: string, fields: (string | undefined)[]) =>
  fields.join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());

const accordionMotion = {
  initial: { height: 0, opacity: 0 },
  animate: {
    height: "auto",
    opacity: 1,
    transition: {
      height: { duration: 0.28, ease: mobileIosEase },
      opacity: { duration: 0.24, ease: mobileIosEase },
    },
  },
  exit: {
    height: 0,
    opacity: 0,
    transition: {
      height: { duration: 0.22, ease: mobileExitEase },
      opacity: { duration: 0.16, ease: "easeIn" as const },
    },
  },
};

function SortBackdrop({ onClose }: { onClose: () => void }) {
  const [present, safeToRemove] = usePresence();
  const safeRemoveRef = useRef(safeToRemove);
  safeRemoveRef.current = safeToRemove;
  const presentRef = useRef(present);
  presentRef.current = present;
  const reduced = Boolean(useReducedMotion());
  const progress = useMotionValue(0);
  const { scrimStyle } = useSyncedScrim(progress);

  useLayoutEffect(() => {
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
          if (!cancelled && !presentRef.current) safeRemoveRef.current?.();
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
  }, [present, reduced, progress]);

  return (
    <motion.div
      className="m-sort-backdrop fixed inset-0 z-30"
      aria-hidden="true"
      style={scrimStyle}
      onPointerDown={(e) => {
        e.preventDefault();
      }}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
    />
  );
}

function MobileNotificationsView(p: MobileNotificationsViewProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [activeSort, setActiveSort] = useState<string>("earliest");
  const [sentSort, setSentSort] = useState<string>("newest");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedChannel, setSelectedChannel] = useState<string>("all");
  const [isSortOpen, setIsSortOpen] = useState(false);

  // Collapsible buckets state (shrink/expand like previous layout)
  const [collapsedBuckets, setCollapsedBuckets] = useState<Record<string, boolean>>({});
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggleBucket = (key: string) => {
    setCollapsedBuckets((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const searchInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);
  const { onScroll, forceShow, reset } = useScrollHideToolbar(toolbarRef);

  // Close sorting dropdown on page/mode switch
  useEffect(() => {
    setIsSortOpen(false);
    reset(); // reset scroll-hide state when tab switches
  }, [p.viewMode, reset]);

  // Clean up body classes on unmount
  useEffect(() => {
    return () => {
      document.body.classList.remove("search-focused");
      window.dispatchEvent(new CustomEvent("mobile-search-focus", { detail: false }));
    };
  }, []);

  // Filter & sort for Due reminders
  const filteredBuckets = useMemo(() => {
    return p.buckets
      .map((bucket) => ({
        ...bucket,
        items: bucket.items
          .filter(
            (item) =>
              (selectedCategory === "all" || item.recordType === selectedCategory) &&
              matches(deferredSearchQuery, [
                item.vehicleNumber,
                item.clientName,
                item.phoneNumber,
                item.documentType,
                item.notes,
                item.amount,
              ])
          )
          .sort((a, b) => {
            if (activeSort === "name_asc") return a.clientName.localeCompare(b.clientName);
            if (activeSort === "name_desc") return b.clientName.localeCompare(a.clientName);
            if (activeSort === "vehicle") return a.vehicleNumber.localeCompare(b.vehicleNumber);
            if (activeSort === "latest") return b.daysUntilExpiry - a.daysUntilExpiry;
            return a.daysUntilExpiry - b.daysUntilExpiry; // earliest
          }),
      }))
      .filter((bucket) => bucket.items.length > 0);
  }, [p.buckets, selectedCategory, deferredSearchQuery, activeSort]);

  // Filter & sort for Sent history
  const filteredGroups = useMemo(() => {
    return p.groups
      .map((group) => ({
        ...group,
        items: group.items
          .filter(
            (item) =>
              (selectedCategory === "all" || item.recordType === selectedCategory) &&
              (selectedChannel === "all" || item.channel === selectedChannel) &&
              matches(deferredSearchQuery, [
                item.vehicleNumber,
                item.clientName,
                item.phoneNumber,
                item.documentType,
                item.notes,
                item.amount,
              ])
          )
          .sort((a, b) => {
            if (sentSort === "name_asc") return a.clientName.localeCompare(b.clientName);
            if (sentSort === "vehicle") return a.vehicleNumber.localeCompare(b.vehicleNumber);
            if (sentSort === "oldest") return a.sentAt - b.sentAt;
            return b.sentAt - a.sentAt; // newest
          }),
      }))
      .filter((group) => group.items.length > 0)
      .sort((a, b) => (Date.parse(a.dateKey) - Date.parse(b.dateKey)) * (sentSort === "oldest" ? 1 : -1));
  }, [p.groups, selectedCategory, selectedChannel, deferredSearchQuery, sentSort]);

  const dueTotalCount = filteredBuckets.reduce((sum, b) => sum + b.items.length, 0);
  const sentTotalCount = filteredGroups.reduce((sum, g) => sum + g.items.length, 0);

  // Sorting options (Only English labels as requested)
  const dueSortOptions = [
    { id: "earliest", label: "Earliest due date" },
    { id: "latest", label: "Latest due date" },
    { id: "name_asc", label: "Client name (A → Z)" },
    { id: "vehicle", label: "Vehicle number" },
  ];

  const sentSortOptions = [
    { id: "newest", label: "Newest sent first" },
    { id: "oldest", label: "Oldest sent first" },
    { id: "name_asc", label: "Client name (A → Z)" },
    { id: "vehicle", label: "Vehicle number" },
  ];

  // Category filter options (Keep Gujarati explanation)
  const categoryOptions = [
    { id: "all", label: "All Categories", guj: "બધી" },
    { id: "insurance", label: "Insurance", guj: "વીમો" },
    { id: "puc", label: "PUC", guj: "પી.યુ.સી." },
    { id: "fitness", label: "Fitness", guj: "ફિટનેસ" },
    { id: "registration", label: "Registration", guj: "આર.સી." },
    { id: "pending", label: "Pending Fees", guj: "બાકી ફી" },
  ];

  // Channel filter options (Only English labels)
  const channelOptions = [
    { id: "all", label: "All Channels" },
    { id: "whatsapp", label: "WhatsApp only" },
    { id: "sms", label: "SMS only" },
  ];

  const hasActiveFilters =
    (p.viewMode === "active" && (activeSort !== "earliest" || selectedCategory !== "all")) ||
    (p.viewMode === "sent" && (sentSort !== "newest" || selectedCategory !== "all" || selectedChannel !== "all"));

  const resetAllFilters = () => {
    if (p.viewMode === "active") setActiveSort("earliest");
    else setSentSort("newest");
    setSelectedCategory("all");
    setSelectedChannel("all");
  };

  const formatSentDateTime = (timestamp: number) => {
    const d = new Date(timestamp);
    const day = d.getDate();
    const month = d.toLocaleDateString("en-IN", { month: "short" });
    const year = d.getFullYear();
    const time = d.toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).toLowerCase();
    return `${day} ${month} ${year}, ${time}`;
  };

  return (
    <div className="m-notifications-container">
      {/* Full-screen backdrop to dismiss sort/filter popover on tap anywhere */}
      <AnimatePresence>
        {isSortOpen && (
          <SortBackdrop key="m-sort-backdrop" onClose={() => setIsSortOpen(false)} />
        )}
      </AnimatePresence>

      {/* 1. Header Segmented Control */}
      <div className="m-notifications-header" data-tour-id="tour-notifications-list">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[20px] font-bold tracking-tight text-black dark:text-white">
              Notifications
            </h1>
            <span className="text-[12px] font-semibold text-[#8e8e93] px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10">
              {p.viewMode === "active" ? `${dueTotalCount} due` : `${sentTotalCount} sent`}
            </span>
          </div>
          {p.viewMode === "active" && p.total > 0 && (
            <button
              type="button"
              className="text-[12px] font-semibold text-[#ff3b30] hover:opacity-80 active:opacity-60 flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ff3b30]/10"
              onClick={p.onClearAll}
            >
              <Trash2 size={12} />
              <span>Clear all</span>
            </button>
          )}
          {p.viewMode === "sent" && p.hasHistory && (
            <button
              type="button"
              className="text-[12px] font-semibold text-[#ff3b30] hover:opacity-80 active:opacity-60 flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ff3b30]/10"
              onClick={p.onClearSent}
            >
              <Trash2 size={12} />
              <span>Clear sent</span>
            </button>
          )}
        </div>

        {/* Tab switch control */}
        <MobileNotificationTabs
          value={p.viewMode}
          onChange={p.onViewMode}
        />
      </div>

      {/* 2. Scrollable Cards List */}
      <div ref={scrollRef} className="m-notification-scroll" onScroll={onScroll}>
        {p.viewMode === "active" ? (
          /* --- DUE REMINDERS LIST --- */
          filteredBuckets.length ? (
            filteredBuckets.map((bucket) => {
              const isCollapsed = !!collapsedBuckets[bucket.key];
              return (
                <div key={bucket.key} className="m-notif-section">
                  {/* Collapsible Section Header */}
                  <div className="m-notif-section-header">
                    <motion.button
                      type="button"
                      className="m-notif-section-toggle"
                      onClick={() => toggleBucket(bucket.key)}
                      aria-expanded={!isCollapsed}
                      whileTap={{ scale: 0.98 }}
                      transition={{ type: "spring", stiffness: 500, damping: 30 }}
                    >
                      <ChevronDown
                        size={15}
                        className={`text-[#8e8e93] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
                          isCollapsed ? "-rotate-90" : "rotate-0"
                        }`}
                      />
                      <span className="text-[12px] font-bold uppercase tracking-wider text-[#6e6e73] dark:text-[#8e8e93]">
                        {bucket.label}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-[#8e8e93]">
                        {bucket.items.length}
                      </span>
                    </motion.button>
                    <button
                      type="button"
                      className="text-[11px] font-semibold text-[#ff3b30] active:opacity-60"
                      onClick={bucket.onClear}
                    >
                      Clear section
                    </button>
                  </div>

                  {/* Collapsible Section Body with Smooth Dropdown & Collapse Animation */}
                  <AnimatePresence initial={false}>
                    {!isCollapsed && (
                      <motion.div
                        key={`body-${bucket.key}`}
                        initial={accordionMotion.initial}
                        animate={accordionMotion.animate}
                        exit={accordionMotion.exit}
                        style={{ overflow: "hidden", willChange: "height, opacity", transform: "translateZ(0)" }}
                        className="flex flex-col gap-2.5 pt-1"
                      >
                        {bucket.items.map((item) => {
                          const urg = urgencyBadge(item.status, item.daysUntilExpiry);
                          const catColors =
                            gujCategoryColors[item.recordType] || {
                              bg: "rgba(0, 122, 255, 0.12)",
                              text: "#007aff",
                            };
                          const gujCat = gujCategoryLabels[item.recordType] || item.documentType;

                          return (
                            <motion.div
                              key={item.id}
                              className="m-notif-card"
                              whileTap={{ scale: 0.98 }}
                              transition={{ type: "spring", stiffness: 450, damping: 28 }}
                              onClick={() => p.onOpen(item)}
                            >
                              {/* Line 1: Gujarati Category + Vehicle Number + Urgency Tag */}
                              <div className="m-notif-card-line1">
                                <div className="flex items-center gap-2 min-w-0">
                                  {/* Gujarati category badge */}
                                  <span
                                    className="m-notif-badge"
                                    style={{ backgroundColor: catColors.bg, color: catColors.text }}
                                  >
                                    <CategoryTabIcon id={item.recordType} isSelected={false} size={12} />
                                    <span>{gujCat}</span>
                                  </span>
                                  {/* Vehicle number pill */}
                                  <span className="m-notif-vehicle-pill">{item.vehicleNumber}</span>
                                </div>

                                {/* Urgency countdown tag */}
                                <span
                                  className="m-notif-urgency-tag"
                                  style={{ backgroundColor: urg.bg, color: urg.text }}
                                >
                                  <span className="font-semibold">{urg.guj}</span>
                                </span>
                              </div>

                              {/* Line 2: Client Name & Amount */}
                              <div className="m-notif-card-line2">
                                <span className="m-notif-card-client">{item.clientName || "Unnamed"}</span>
                                {item.amount && (
                                  <span className="m-notif-amount-tag">₹{item.amount}</span>
                                )}
                              </div>

                              {/* Line 3: Expiry Date, Phone number & Quick Action Buttons */}
                              <div className="m-notif-card-line3">
                                <div className="flex items-center gap-2 text-[12px] text-[#8e8e93] min-w-0 flex-1">
                                  <span className="flex items-center gap-1 font-medium whitespace-nowrap">
                                    <Calendar size={13} className="text-[#8e8e93]" />
                                    {dateLabel(item.expiryDate)}
                                  </span>
                                  {item.phoneNumber && (
                                    <span className="truncate opacity-80">· {item.phoneNumber}</span>
                                  )}
                                </div>

                                {/* Quick Action Buttons */}
                                <div
                                  className="flex items-center gap-2 flex-none"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {/* WhatsApp Action */}
                                  <motion.button
                                    type="button"
                                    className="m-notif-action-btn m-notif-whatsapp-btn"
                                    disabled={!item.phoneNumber}
                                    onClick={() => p.onWhatsApp(item)}
                                    whileTap={{ scale: 0.9 }}
                                    aria-label={"WhatsApp " + item.clientName}
                                  >
                                    <WhatsAppIcon className="h-4 w-4" />
                                  </motion.button>

                                  {/* SMS Action */}
                                  <motion.button
                                    type="button"
                                    className="m-notif-action-btn m-notif-sms-btn"
                                    disabled={!item.phoneNumber}
                                    onClick={() => p.onSms(item)}
                                    whileTap={{ scale: 0.9 }}
                                    aria-label={"SMS " + item.clientName}
                                  >
                                    <SmsIcon className="h-4 w-4" />
                                  </motion.button>

                                  {/* Dismiss/Remove Action */}
                                  <motion.button
                                    type="button"
                                    className="m-notif-action-btn m-notif-trash-btn"
                                    onClick={() => p.onRemove(item)}
                                    whileTap={{ scale: 0.9 }}
                                    aria-label={"Dismiss " + item.vehicleNumber}
                                  >
                                    <Trash2 size={15} />
                                  </motion.button>
                                </div>
                              </div>
                            </motion.div>
                          );
                        })}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })
          ) : (
            <div className="m-notif-empty">
              <CheckmarkCircle size={32} />
              <strong>{searchQuery ? "No matching reminders" : "All caught up"}</strong>
              <p>
                {searchQuery
                  ? "Try changing your search terms or filters."
                  : "Due document reminders will appear here automatically."}
              </p>
            </div>
          )
        ) : (
          /* --- SENT REMINDERS LIST --- */
          filteredGroups.length ? (
            filteredGroups.map((group) => {
              const isCollapsed = !!collapsedGroups[group.dateKey];
              return (
                <div key={group.dateKey} className="m-notif-section">
                  {/* Collapsible Date Header */}
                  <div className="m-notif-section-header">
                    <motion.button
                      type="button"
                      className="m-notif-section-toggle"
                      onClick={() => toggleGroup(group.dateKey)}
                      aria-expanded={!isCollapsed}
                      whileTap={{ scale: 0.98 }}
                      transition={{ type: "spring", stiffness: 500, damping: 30 }}
                    >
                      <ChevronDown
                        size={15}
                        className={`text-[#8e8e93] transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform ${
                          isCollapsed ? "-rotate-90" : "rotate-0"
                        }`}
                      />
                      <span className="text-[12px] font-bold uppercase tracking-wider text-[#6e6e73] dark:text-[#8e8e93]">
                        {group.label}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-[#8e8e93]">
                        {group.items.length}
                      </span>
                    </motion.button>
                    <button
                      type="button"
                      className="text-[11px] font-semibold text-[#ff3b30] active:opacity-60"
                      onClick={() => p.onClearDay(group.dateKey)}
                    >
                      Clear day
                    </button>
                  </div>

                  {/* Collapsible Date Body with Smooth Dropdown & Collapse Animation */}
                  <AnimatePresence initial={false}>
                    {!isCollapsed && (
                      <motion.div
                        key={`body-${group.dateKey}`}
                        initial={accordionMotion.initial}
                        animate={accordionMotion.animate}
                        exit={accordionMotion.exit}
                        style={{ overflow: "hidden", willChange: "height, opacity", transform: "translateZ(0)" }}
                        className="flex flex-col gap-2.5 pt-1"
                      >
                        {group.items.map((item) => {
                          const failed = item.deliveryStatus === "failed_error";
                          const callNeeded = item.deliveryStatus === "failed_no_whatsapp";
                          const opened = !item.deliveryStatus || item.deliveryStatus === "opened";
                          const catColors =
                            gujCategoryColors[item.recordType] || {
                              bg: "rgba(0, 122, 255, 0.12)",
                              text: "#007aff",
                            };
                          const gujCat = gujCategoryLabels[item.recordType] || item.documentType;

                          return (
                            <div key={item.id} className="m-notif-card">
                              {/* Line 1: Gujarati Category, Vehicle Pill & Channel ONLY (No date here!) */}
                              <div className="m-notif-card-line1">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span
                                    className="m-notif-badge"
                                    style={{ backgroundColor: catColors.bg, color: catColors.text }}
                                  >
                                    <CategoryTabIcon id={item.recordType} isSelected={false} size={12} />
                                    <span>{gujCat}</span>
                                  </span>
                                  <span className="m-notif-vehicle-pill">{item.vehicleNumber}</span>
                                  <span
                                    className={`m-notif-channel-tag ${
                                      item.channel === "whatsapp" ? "is-whatsapp" : "is-sms"
                                    }`}
                                  >
                                    {item.channel === "whatsapp" ? "WhatsApp" : "SMS"}
                                  </span>
                                </div>
                              </div>

                              {/* Line 2: Client Name & Pending Amount ONLY (No expiry date here!) */}
                              <div className="m-notif-card-line2">
                                <span className="m-notif-card-client">{item.clientName || "Unnamed"}</span>
                                {item.amount && (
                                  <span className="m-notif-amount-tag">₹{item.amount}</span>
                                )}
                              </div>

                              {/* Line 3: Delivery Status on LEFT & Sent Date/Time on RIGHT */}
                              <div className="m-notif-card-line3">
                                {/* Left: Delivery status icon + message */}
                                <div className="flex items-center gap-2 min-w-0 flex-1">
                                  <span
                                    className={`m-notif-outcome-icon ${
                                      failed
                                        ? "is-failed"
                                        : callNeeded
                                        ? "is-call"
                                        : opened
                                        ? "is-opened"
                                        : "is-success"
                                    }`}
                                  >
                                    {callNeeded ? (
                                      <Phone size={14} />
                                    ) : failed ? (
                                      <AlertCircle size={14} />
                                    ) : opened ? (
                                      <ExternalLink size={14} />
                                    ) : (
                                      <Check size={14} strokeWidth={3} />
                                    )}
                                  </span>
                                  <span
                                    className={`text-[12px] font-semibold truncate ${
                                      failed
                                        ? "text-[#ff3b30]"
                                        : callNeeded
                                        ? "text-[#ff9500]"
                                        : opened
                                        ? "text-[#007aff]"
                                        : "text-[#34c759]"
                                    }`}
                                  >
                                    {callNeeded
                                      ? "Call needed · No WhatsApp"
                                      : failed
                                      ? item.deliveryUncertain
                                        ? "Check delivery in WhatsApp"
                                        : "Send failed"
                                      : opened
                                      ? "Opened in app"
                                      : "Sent successfully"}
                                  </span>

                                  {callNeeded && item.phoneNumber && (
                                    <a
                                      href={"tel:" + item.phoneNumber.replace(/\D/g, "")}
                                      className="m-notif-call-link"
                                    >
                                      <Phone size={13} />
                                      <span>Call</span>
                                    </a>
                                  )}
                                </div>

                                {/* Right: Sent date and time */}
                                <span className="text-[11px] font-medium text-[#8e8e93] whitespace-nowrap flex-none">
                                  {formatSentDateTime(item.sentAt)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })
          ) : (
            <div className="m-notif-empty">
              <CheckmarkCircle size={32} />
              <strong>{searchQuery ? "No matching messages" : "No sent messages yet"}</strong>
              <p>Sent reminders and notification history will appear here.</p>
            </div>
          )
        )}
      </div>

      {/* 3. Bottom Gradient Shader */}
      <div
        className="m-notif-bottom-shader"
        aria-hidden="true"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
        }}
        onTouchStart={(e) => {
          touchStartY.current = e.touches[0].clientY;
        }}
        onTouchMove={(e) => {
          if (touchStartY.current !== null && scrollRef.current) {
            const deltaY = touchStartY.current - e.touches[0].clientY;
            scrollRef.current.scrollTop += deltaY;
            touchStartY.current = e.touches[0].clientY;
          }
        }}
        onTouchEnd={() => {
          touchStartY.current = null;
        }}
        onTouchCancel={() => {
          touchStartY.current = null;
        }}
      />

      {/* 4. Bottom Floating Toolbar with Search & Sorting Button */}
      <div ref={toolbarRef} className="m-notification-toolbar">
        {/* Animated Custom Glass Dropdown Popover */}
        <AnimatePresence>
          {isSortOpen && (
            <motion.div
              className="m-sort-popover"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10, transition: appleCloseTransition }}
              transition={mobileDialogSpring}
            >
              {/* Header with Clear All Button */}
              <div className="flex items-center justify-between px-2 pt-1 pb-2 border-b border-black/5 dark:border-white/10 mb-2">
                <span className="text-[12px] font-bold text-black dark:text-white uppercase tracking-wider">
                  Filters & Sort
                </span>
                <button
                  type="button"
                  className="text-[12px] font-semibold text-[#007aff] hover:underline active:opacity-60 flex items-center gap-1"
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={resetAllFilters}
                >
                  <RotateCcw size={11} />
                  <span>Clear all</span>
                </button>
              </div>

              {/* SECTION: SORTING */}
              <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-[#8e8e93]">
                SORT BY
              </div>
              <div className="flex flex-col gap-1 mb-2.5">
                {(p.viewMode === "active" ? dueSortOptions : sentSortOptions).map((opt) => {
                  const isSelected =
                    p.viewMode === "active" ? activeSort === opt.id : sentSort === opt.id;
                  return (
                    <motion.button
                      key={opt.id}
                      type="button"
                      className={`m-sort-capsule ${isSelected ? "is-active" : ""}`}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (p.viewMode === "active") setActiveSort(opt.id);
                        else setSentSort(opt.id);
                        setIsSortOpen(false);
                      }}
                      whileTap={{ scale: 0.96 }}
                      transition={{ type: "spring", stiffness: 500, damping: 28 }}
                    >
                      <span className="font-semibold text-[13px]">{opt.label}</span>
                      {isSelected && <Check size={16} strokeWidth={2.5} className="flex-none" />}
                    </motion.button>
                  );
                })}
              </div>

              {/* SECTION: CATEGORIES */}
              <div className="px-2 pt-2 pb-1 border-t border-black/5 dark:border-white/10 text-[11px] font-bold uppercase tracking-wider text-[#8e8e93]">
                CATEGORY
              </div>
              <div className="flex flex-col gap-1 mb-2">
                {categoryOptions.map((cat) => {
                  const isSelected = selectedCategory === cat.id;
                  return (
                    <motion.button
                      key={cat.id}
                      type="button"
                      className={`m-sort-capsule ${isSelected ? "is-active" : ""}`}
                      onPointerDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setSelectedCategory(cat.id);
                        setIsSortOpen(false);
                      }}
                      whileTap={{ scale: 0.96 }}
                      transition={{ type: "spring", stiffness: 500, damping: 28 }}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-[13px]">{cat.guj}</span>
                      </div>
                      {isSelected && <Check size={16} strokeWidth={2.5} className="flex-none" />}
                    </motion.button>
                  );
                })}
              </div>

              {/* SECTION: CHANNEL (for Sent tab only) */}
              {p.viewMode === "sent" && (
                <>
                  <div className="px-2 pt-2 pb-1 border-t border-black/5 dark:border-white/10 text-[11px] font-bold uppercase tracking-wider text-[#8e8e93]">
                    CHANNEL
                  </div>
                  <div className="flex flex-col gap-1">
                    {channelOptions.map((ch) => {
                      const isSelected = selectedChannel === ch.id;
                      return (
                        <motion.button
                          key={ch.id}
                          type="button"
                          className={`m-sort-capsule ${isSelected ? "is-active" : ""}`}
                          onPointerDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setSelectedChannel(ch.id);
                            setIsSortOpen(false);
                          }}
                          whileTap={{ scale: 0.96 }}
                          transition={{ type: "spring", stiffness: 500, damping: 28 }}
                        >
                          <span className="font-semibold text-[13px]">{ch.label}</span>
                          {isSelected && <Check size={16} strokeWidth={2.5} className="flex-none" />}
                        </motion.button>
                      );
                    })}
                  </div>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* 4a. Capsule Glass Search Field */}
        <SearchField
          inputRef={searchInputRef}
          value={searchQuery}
          onChange={setSearchQuery}
          label="Search reminders"
          placeholder="Search"
          onFocus={() => {
            forceShow();
            document.body.classList.add("search-focused");
            window.dispatchEvent(new CustomEvent("mobile-search-focus", { detail: true }));
          }}
          onBlur={() => {
            document.body.classList.remove("search-focused");
            window.dispatchEvent(new CustomEvent("mobile-search-focus", { detail: false }));
          }}
        />

        {/* 4b. Liquid Glass Sorting Button (replaces the '+' button) */}
        <div className="relative flex-none">
          <LiquidGlassFab
            className={`m-sort-fab ${hasActiveFilters ? "has-filter" : ""}`}
            onPointerDown={(e) => {
              // Prevent losing input focus so keyboard stays open!
              e.preventDefault();
            }}
            onClick={() => {
              setIsSortOpen((prev) => !prev);
            }}
            icon={ArrowUpDown}
            aria-label="Sort and filter notifications"
          />
          {hasActiveFilters && (
            <span
              className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-[#007aff] border-2 border-white dark:border-[#1c1c1e] pointer-events-none"
              aria-hidden="true"
            />
          )}
        </div>
      </div>

      {/* Floating Centered Scroll to Top Button */}
      <ScrollToTopButton
        containerRef={scrollRef}
        bottomOffset="calc(max(16px, calc(var(--m-safe-bottom) + 8px)) + 52px)"
        watchDep={p.viewMode}
      />
    </div>
  );
}

export default memo(MobileNotificationsView);
