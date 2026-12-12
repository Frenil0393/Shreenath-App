import { memo, useMemo, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Shield,
  FileText,
  Activity,
  BadgeCheck,
  Clock,
  Phone,
  CheckCircle2,
  Check,
  MessageCircle,
  ChevronRight,
  Plus,
  MessageSquare,
  Clock3,
  AlertTriangle,
  Wallet,
  ArrowLeftRight,
  ArrowDownLeft,
  ArrowUpRight,
} from "lucide-react";
import {
  useDashboardMetrics,
  formatIndianAmount,
  RECORD_TYPE_LABELS,
} from "../../hooks/useDashboardMetrics";
import {
  computeBranchLedgerSummary,
  formatRupee,
  formatSignedRupee,
  getLedgerNetStatusCopy,
} from "../../utils/branchLedger";
import { reminderCallList, candidateKey } from "../../utils/reminderDispatch";
import { dismissReminderKeys } from "../../utils/reminderState";
import { notificationStatus, type ExpiryNotification } from "../../utils/notifications";
import type { BranchLedgerEntry, RecordType, YearData, SentReminderEntry, NotificationStatus } from "../../types";

interface Props {
  yearDataList: YearData[];
  onYearDataChange?: (value: YearData[]) => void;
  expiringNotifications: ExpiryNotification[];
  sentReminders?: SentReminderEntry[];
  onSetSentReminders?: (
    value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[])
  ) => void;
  branchLedgerEntries?: BranchLedgerEntry[];
  onOpenNotifications: () => void;
  onOpenBranchLedger?: () => void;
  onOpenRecords: (category: RecordType) => void;
  onOpenNewRecord?: () => void;
  onOpenInstant?: () => void;
  leadDays?: number;
}

// Categories and symbols strictly aligned with the bottom navigation tab switching bar
const categories = [
  { type: "insurance", icon: Shield, tone: "blue", labelGu: "વીમો" },
  { type: "puc", icon: FileText, tone: "green", labelGu: "પી.યુ.સી" },
  { type: "fitness", icon: Activity, tone: "purple", labelGu: "ફિટનેસ" },
  { type: "registration", icon: BadgeCheck, tone: "orange", labelGu: "પાસિંગ" },
  { type: "pending", icon: Clock, tone: "red", labelGu: "બાકી ફી" },
] as const;

const CATEGORY_LABELS_GUJARATI: Record<RecordType, string> = {
  insurance: "વીમો",
  puc: "પી.યુ.સી",
  fitness: "ફિટનેસ",
  registration: "પાસિંગ",
  pending: "બાકી ફી",
};

function MobileOverview({
  yearDataList,
  onYearDataChange,
  expiringNotifications,
  sentReminders = [],
  onSetSentReminders,
  branchLedgerEntries = [],
  onOpenNotifications,
  onOpenBranchLedger,
  onOpenRecords,
  onOpenNewRecord,
  onOpenInstant,
  leadDays = 7,
}: Props) {
  const metrics = useDashboardMetrics(yearDataList, expiringNotifications, leadDays);
  const ledgerSummary = useMemo(
    () => computeBranchLedgerSummary(branchLedgerEntries),
    [branchLedgerEntries],
  );
  const ledgerStatus = useMemo(
    () => getLedgerNetStatusCopy(ledgerSummary.netBalance, ledgerSummary.openEntriesCount),
    [ledgerSummary.netBalance, ledgerSummary.openEntriesCount],
  );
  const dueCount = metrics.soonExpiring + metrics.overdueExpiring;
  const [justCalledKeys, setJustCalledKeys] = useState<Set<string>>(new Set());

  // Calling List: strictly matching Desktop Dashboard logic (clients where WhatsApp messages could not be sent)
  const callList = useMemo(() => {
    const rawList = reminderCallList(yearDataList, sentReminders);
    return rawList.filter(
      (client) => !justCalledKeys.has(candidateKey(client.item.notification))
    );
  }, [yearDataList, sentReminders, justCalledKeys]);

  const handleMarkAsCalled = (item: { recordType: RecordType; notification: ExpiryNotification }) => {
    const key = candidateKey(item.notification);
    setJustCalledKeys((prev) => new Set([...prev, key]));

    if (onYearDataChange) {
      onYearDataChange(dismissReminderKeys(yearDataList, new Set([key])));
    }
    if (onSetSentReminders) {
      const status: NotificationStatus =
        notificationStatus(item.recordType, item.notification.daysUntilExpiry, leadDays) || "inweek";
      const newEntry: SentReminderEntry = {
        id: `${key}-${Date.now()}`,
        vehicleNumber: item.notification.record.vehicleNumber,
        clientName: item.notification.record.clientName || "",
        phoneNumber: item.notification.record.phoneNumber || "",
        documentType: RECORD_TYPE_LABELS[item.recordType] || item.recordType,
        recordType: item.recordType,
        status,
        sentAt: Date.now(),
        channel: "sms",
        expiryDateISO: item.notification.expiryDate || new Date().toISOString(),
        notes: "Direct phone call from Mobile Dashboard",
      };
      onSetSentReminders((prev) => [newEntry, ...prev]);
    }
  };

  return (
    <div className="glass-scroll-page mobile-overview">
      {/* Top Header - Date removed as requested */}
      <header className="m-dash-header">
        <div className="m-dash-header-title">
          <h1>Dashboard</h1>
          <p className="font-gu-rounded">શ્રીનાથ ઓટો લાઈવ ઝાંખી</p>
        </div>
      </header>

      {/* Main Metrics Card */}
      <section
        className="m-dash-card m-dash-summary"
        aria-label="Record summary"
        data-tour-id="tour-dashboard-metrics"
      >
        <div className="m-dash-total-section">
          <div className="m-dash-total-count">{metrics.totalRecords}</div>
          <div className="m-dash-total-info">
            <strong>Client Records</strong>
            <span>Active across all registered years</span>
          </div>
        </div>

        <div className="m-dash-stats-row">
          <div className="m-dash-stat-item is-amber">
            <span className="m-dash-stat-icon">
              <Clock3 size={17} />
            </span>
            <div className="m-dash-stat-body">
              <strong>{metrics.soonExpiring}</strong>
              <span>{leadDays === 7 ? "Due this week" : `Due in ${leadDays}d`}</span>
            </div>
          </div>

          <div className="m-dash-stat-item is-red">
            <span className="m-dash-stat-icon">
              <AlertTriangle size={17} />
            </span>
            <div className="m-dash-stat-body">
              <strong>{metrics.overdueExpiring}</strong>
              <span>Overdue</span>
            </div>
          </div>

          <div className="m-dash-stat-item is-green">
            <span className="m-dash-stat-icon">
              <Wallet size={17} />
            </span>
            <div className="m-dash-stat-body">
              <strong>₹{formatIndianAmount(metrics.pendingAmount)}</strong>
              <span>Pending fees</span>
            </div>
          </div>
        </div>
      </section>

      {/* Uploaded Image Section - Placed ABOVE Calling List as requested */}
      {/* 1. Attention / Reminders Banner */}
      <motion.button
        type="button"
        className="m-dash-attention-card"
        onClick={onOpenNotifications}
        whileTap={{ scale: 0.985 }}
        transition={{ type: "spring", stiffness: 450, damping: 28 }}
      >
        <span className="m-dash-symbol blue">
          <MessageCircle size={20} />
        </span>
        <div className="m-dash-attention-text">
          <strong>
            {dueCount ? `${dueCount} renewals need review` : "All reminders up to date"}
          </strong>
          <span className="font-gu-rounded">
            {dueCount
              ? "નવા રિન્યુઅલ અને સૂચનાઓ જોવા માટે ટૅપ કરો"
              : "કોઈ તાત્કાલિક રીમાઇન્ડર બાકી નથી"}
          </span>
        </div>
        <ChevronRight size={18} className="m-dash-chevron" />
      </motion.button>

      {/* Branch Ledger Net Hisab Summary Card */}
      <motion.button
        type="button"
        className="m-dash-card m-dash-ledger-card block w-full text-left"
        onClick={onOpenBranchLedger}
        disabled={!onOpenBranchLedger}
        whileTap={{ scale: 0.985 }}
        transition={{ type: "spring", stiffness: 450, damping: 28 }}
        aria-label="Open Branch Ledger"
      >
        <div className="m-dash-card-header">
          <div className="m-dash-card-title-wrap">
            <span className="m-dash-symbol orange">
              <ArrowLeftRight size={17} />
            </span>
            <div>
              <h2>Branch Ledger</h2>
              <span className="m-dash-card-sub font-gu-rounded">જામકંડોરણા ↔ ધોરાજી હિસાબ</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <span
              className={`m-dash-pill-badge ${
                ledgerSummary.openEntriesCount > 0 ? "active" : "done"
              }`}
            >
              {ledgerSummary.openEntriesCount > 0
                ? `${ledgerSummary.openEntriesCount} open`
                : "Settled"}
            </span>
            <ChevronRight size={16} className="m-dash-chevron" />
          </div>
        </div>

        <div className="flex flex-col gap-0.5">
          <div
            className={`text-[26px] font-bold tracking-tight tabular-nums leading-tight ${
              ledgerStatus.state === "settled"
                ? "text-[#15803d] dark:text-[#34d399]"
                : ledgerStatus.state === "jamkandorna_takes"
                ? "text-[#0066cc] dark:text-[#5ac8fa]"
                : "text-[#c2410c] dark:text-[#fb923c]"
            }`}
          >
            {formatSignedRupee(ledgerSummary.netBalance)}
          </div>
          <span className="text-[12.5px] font-semibold text-black dark:text-white">
            {ledgerStatus.headline}
          </span>
          <span lang="gu" className="text-[11.5px] text-[#6e6e73] dark:text-[#98989d] font-gu-rounded">
            {ledgerStatus.gujHeadline}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 mt-3">
          <div className="rounded-[12px] bg-black/[0.03] dark:bg-white/[0.05] px-3 py-2">
            <span className="text-[10.5px] font-semibold text-[#6e6e73] dark:text-[#98989d] flex items-center gap-1">
              <ArrowDownLeft size={12} className="text-[#16a34a]" />
              <span>JK (+) Total</span>
            </span>
            <strong className="block text-[14px] font-bold text-black dark:text-white tabular-nums mt-0.5">
              {formatRupee(ledgerSummary.jamkandornaReceivableEntriesTotal)}
            </strong>
          </div>
          <div className="rounded-[12px] bg-black/[0.03] dark:bg-white/[0.05] px-3 py-2">
            <span className="text-[10.5px] font-semibold text-[#6e6e73] dark:text-[#98989d] flex items-center gap-1">
              <ArrowUpRight size={12} className="text-[#ea580c]" />
              <span>DH (-) Total</span>
            </span>
            <strong className="block text-[14px] font-bold text-black dark:text-white tabular-nums mt-0.5">
              {formatRupee(ledgerSummary.dhorajiReceivableEntriesTotal)}
            </strong>
          </div>
        </div>
      </motion.button>

      {/* 2. Record Categories Grouped List (Flat rectangular highlight edge-to-edge) */}
      <section className="m-dash-section">
        <div className="m-dash-section-header">
          <h2>Records by Category</h2>
          <span className="font-gu-rounded">વિભાગવાર રેકોર્ડ્સ</span>
        </div>

        <div className="m-dash-grouped-list">
          {categories.map(({ type, icon: Icon, tone, labelGu }) => (
            <button
              type="button"
              key={type}
              className="m-dash-group-row"
              onClick={() => onOpenRecords(type)}
            >
              <span className={`m-dash-symbol ${tone}`}>
                <Icon size={19} />
              </span>
              <div className="m-dash-group-label-wrap">
                <span className="m-dash-group-title">{RECORD_TYPE_LABELS[type]}</span>
                <span className="m-dash-group-sub font-gu-rounded">{labelGu}</span>
              </div>
              <span className="m-dash-group-count">{metrics.typeBreakdown[type]}</span>
              <ChevronRight size={16} className="m-dash-chevron" />
            </button>
          ))}
        </div>
      </section>

      {/* 3. Quick Action Shortcuts */}
      <section className="m-dash-quick-actions">
        {onOpenNewRecord && (
          <motion.button
            type="button"
            className="m-dash-action-btn primary"
            onClick={onOpenNewRecord}
            whileTap={{ scale: 0.97 }}
          >
            <Plus size={18} />
            <span>Add Record</span>
          </motion.button>
        )}
        {onOpenInstant && (
          <motion.button
            type="button"
            className="m-dash-action-btn secondary"
            onClick={onOpenInstant}
            whileTap={{ scale: 0.97 }}
          >
            <MessageSquare size={18} />
            <span>Direct Message</span>
          </motion.button>
        )}
      </section>

      {/* Calling List - Placed BELOW the category & action section, with Desktop Dashboard logic */}
      <section className="m-dash-card m-dash-call-card" aria-label="Client Calling List">
        <div className="m-dash-card-header">
          <div className="m-dash-card-title-wrap">
            <span className="m-dash-title-icon green">
              <Phone size={17} />
            </span>
            <div>
              <h2>Calling List</h2>
              <span className="m-dash-card-sub font-gu-rounded">વોટ્સએપ વગરના ગ્રાહકોનું કોલ લિસ્ટ</span>
            </div>
          </div>
          <span className={`m-dash-pill-badge ${callList.length > 0 ? "active" : "done"}`}>
            {callList.length > 0 ? `${callList.length} follow-ups` : "All caught up"}
          </span>
        </div>

        {callList.length === 0 ? (
          <div className="m-caller-empty">
            <span className="m-caller-empty-icon">
              <CheckCircle2 size={32} />
            </span>
            <strong>All caught up!</strong>
            <p className="font-gu-rounded">બધા ગ્રાહકોને કૉલ થઈ ગયો છે. કોઈ પેન્ડિંગ નથી.</p>
          </div>
        ) : (
          <div className="m-caller-list">
            <AnimatePresence initial={false}>
              {callList.map((client, index) => {
                const key = `${candidateKey(client.item.notification)}-${index}`;
                return (
                  <motion.article
                    key={key}
                    className="m-caller-item"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, height: 0, marginTop: 0, marginBottom: 0, overflow: "hidden" }}
                    transition={{ duration: 0.18 }}
                  >
                    <div className="m-caller-info">
                      <div className="m-caller-header-row">
                        <span className={`m-caller-tag tone-${client.item.recordType}`}>
                          {CATEGORY_LABELS_GUJARATI[client.item.recordType] || client.item.recordType}
                        </span>
                        <strong className="m-caller-name">{client.name || "Client"}</strong>
                      </div>

                      <div className="m-caller-badges-row">
                        {client.vehicle && (
                          <span className="m-caller-vehicle">{client.vehicle}</span>
                        )}
                        <span className="m-caller-phone-text">{client.phone}</span>
                      </div>
                    </div>

                    <div className="m-caller-actions">
                      <motion.a
                        href={`tel:${client.phone.replace(/\D/g, "")}`}
                        className="m-caller-action-btn m-caller-dial-btn"
                        aria-label={`Call ${client.name}`}
                        whileTap={{ scale: 0.94 }}
                        transition={{ type: "spring", stiffness: 500, damping: 28 }}
                      >
                        <span className="m-caller-symbol">
                          <Phone size={14} strokeWidth={2.3} />
                        </span>
                      </motion.a>
                      <motion.button
                        type="button"
                        onClick={() => handleMarkAsCalled(client.item)}
                        className="m-caller-action-btn m-caller-done-btn"
                        aria-label={`Mark ${client.name} as called`}
                        whileTap={{ scale: 0.94 }}
                        transition={{ type: "spring", stiffness: 500, damping: 28 }}
                      >
                        <span className="m-caller-symbol">
                          <Check size={16} strokeWidth={2.4} />
                        </span>
                      </motion.button>
                    </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </section>
    </div>
  );
}

export default memo(MobileOverview);
