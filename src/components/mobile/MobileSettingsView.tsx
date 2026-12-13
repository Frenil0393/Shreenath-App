import { useState, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import SmoothAccordion from "../SmoothAccordion";
import {
  Sun,
  Moon,
  Monitor,
  UserRound,
  Cloud,
  UploadCloud,
  RefreshCw,
  LogOut,
  CalendarDays,
  Check,
  Trash2,
  Building2,
  Download,
  Upload,
  FileText,
  Compass,
  BookOpen,
  ChevronRight,
  ChevronDown,
  Info,
  Phone,
  HardDrive,
  Sparkles,
  MessageSquare,
  type LucideIcon,
} from "lucide-react";
import {
  BRANCHES,
  DEFAULT_BRANCH_ID,
  DEFAULT_TEMPLATES,
  type BranchId,
  type BranchSignatureMap,
  type MessageTemplate,
  type RecordType,
  type Settings as SettingsType,
  type StartupPage,
  type TextScaleMode,
  type YearData,
} from "../../types";
import type { RemoteAccountDetails } from "../Settings";
import { MobileNotificationPermission } from "./MobileNotifications";
import { CollapsibleProgress } from "../ProgressBar";
import IosSpinner from "../icons/IosSpinner";
import IosSelect from "../IosSelect";
import MessageTemplatesCustomizer, { type ConfirmActionOptions } from "../settings/MessageTemplatesCustomizer";
import AppLogo from "../../../icon-mobile.png";
import { getIntakeFolderPath } from "../../services/pdfFolderWatcher";
import {
  FIRESTORE_FREE_TIER_BYTES,
  formatStorageBytes,
} from "../../services/firestoreShards";

const MOBILE_LEAD_DAY_OPTIONS = [
  { value: 3, label: "3d" },
  { value: 7, label: "7d" },
  { value: 15, label: "15d" },
  { value: 30, label: "30d" },
];

const MOBILE_STARTUP_OPTIONS: Array<{ value: StartupPage; label: string }> = [
  { value: "dashboard", label: "Dashboard" },
  { value: "record", label: "Client records" },
  { value: "instant", label: "Messages" },
  { value: "pending", label: "Pending policies" },
  { value: "ledger", label: "Branch ledger" },
  { value: "notifications", label: "Notifications" },
];

const MOBILE_CATEGORY_OPTIONS: Array<{ value: RecordType; label: string }> = [
  { value: "insurance", label: "Insurance" },
  { value: "puc", label: "PUC" },
  { value: "fitness", label: "Fitness" },
  { value: "registration", label: "Registration" },
  { value: "pending", label: "Pending ₹" },
];

export interface MobileSettingsViewProps {
  theme: SettingsType["theme"];
  onTheme: (value: SettingsType["theme"]) => void;
  activeBranch?: BranchId;
  onBranchChange?: (branch: BranchId) => void;
  account: RemoteAccountDetails;
  accountAction: "idle" | "sign-in" | "sign-out" | "refresh" | "sync";
  accountError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onSync: () => void;
  onRefresh: () => void;
  years: YearData[];
  activeYear: string;
  yearInput: string;
  suggestedYear: string;
  canAddYear: boolean;
  onYearInput: (value: string) => void;
  onAddYear: () => void;
  onSelectYear: (value: string) => void;
  onDeleteYear: (value: string) => void;
  companies: string[];
  companyInput: string;
  onCompanyInput: (value: string) => void;
  onCompanyKey: (event: KeyboardEvent<HTMLInputElement>) => void;
  onAddCompany: () => void;
  onRemoveCompany: (value: string) => void;
  onTutorial?: () => void;
  onTour?: () => void;
  onBackup: () => void;
  onRestore: () => void;
  onExport: () => void;
  trashCount?: number;
  onOpenTrash?: () => void;
  onClearHistory: () => void;
  onAddTestingRecords?: () => void;
  testingRecordsDisabled?: boolean;
  autoApproveRenewals?: boolean;
  onToggleAutoApproveRenewals?: (value: boolean) => void;
  messageTemplates?: MessageTemplate;
  branchSignatures?: BranchSignatureMap;
  onSaveTemplates?: (nextTemplates: MessageTemplate, nextBranchSignatures: BranchSignatureMap) => void;
  onRequestConfirm?: (
    title: string,
    message: string,
    onConfirm: () => void,
    options?: ConfirmActionOptions,
  ) => void;
  onShowAlert?: (title: string, message: string) => void;
  notificationLeadDays?: number;
  onChangeNotificationLeadDays?: (days: number) => void;
  startupPage?: StartupPage;
  onChangeStartupPage?: (page: StartupPage) => void;
  defaultCategory?: RecordType;
  onChangeDefaultCategory?: (category: RecordType) => void;
  textScale?: TextScaleMode;
  onChangeTextScale?: (scale: TextScaleMode) => void;
  version: string;
  checkingUpdates?: boolean;
  onCheckForUpdates?: () => void;
  fileInput?: ReactNode;
}

/** Section wrapper with inset grouped card styling */
function IOSSection({
  title,
  footer,
  children,
  className = "",
  tourId,
  sectionRef,
}: {
  title?: string;
  footer?: string;
  children: ReactNode;
  className?: string;
  tourId?: string;
  sectionRef?: RefObject<HTMLDivElement>;
}) {
  return (
    <div ref={sectionRef} className={`m-settings-group-wrap ${className}`} data-tour-id={tourId}>
      {title && <div className="m-settings-group-header">{title}</div>}
      <div className="m-settings-group-card">{children}</div>
      {footer && <div className="m-settings-group-footer">{footer}</div>}
    </div>
  );
}

/** Inset row with left icon squircle, label, and trailing control */
function IOSRow({
  icon: Icon,
  iconBg,
  iconColor = "#ffffff",
  title,
  subtitle,
  trailing,
  onClick,
  destructive = false,
  isLast = false,
}: {
  icon?: LucideIcon;
  iconBg?: string;
  iconColor?: string;
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  onClick?: () => void;
  destructive?: boolean;
  isLast?: boolean;
}) {
  const isGujarati = /[\u0A80-\u0AFF]/.test(title);
  const content = (
    <div className={`m-settings-row ${isLast ? "is-last" : ""}`}>
      {Icon && iconBg && (
        <span
          className="m-settings-icon-squircle"
          style={{ backgroundColor: iconBg, color: iconColor }}
        >
          <Icon size={18} />
        </span>
      )}
      <div className="m-settings-row-text">
        <span
          className={`m-settings-row-title ${destructive ? "is-destructive" : ""} ${isGujarati ? "is-gujarati" : ""
            }`}
        >
          {title}
        </span>
        {subtitle && <span className="m-settings-row-sub">{subtitle}</span>}
      </div>
      {trailing && <div className="m-settings-row-trailing">{trailing}</div>}
    </div>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className="m-settings-row-btn"
        onClick={onClick}
        aria-label={title}
      >
        {content}
      </button>
    );
  }

  return content;
}

export default function MobileSettingsView(p: MobileSettingsViewProps) {
  const a = p.account;
  const signedIn = a.authStatus === "signed-in";
  const busy = p.accountAction !== "idle" || a.authStatus === "loading";
  const syncing = a.syncStatus === "syncing" || a.syncStatus === "connecting";
  const accountName = "Shreenath Auto";
  const [showAllCompanies, setShowAllCompanies] = useState(false);
  const companiesSectionRef = useRef<HTMLDivElement>(null);
  const compactLimit = 4;
  const primaryCompanies = p.companies.slice(0, compactLimit);
  const overflowCompanies = p.companies.slice(compactLimit);
  const hasMoreCompanies = overflowCompanies.length > 0;
  const isCompaniesExpanded = showAllCompanies && hasMoreCompanies;
  const [isTemplatesExpanded, setIsTemplatesExpanded] = useState(false);
  const [isTemplatesDirty, setIsTemplatesDirty] = useState(false);
  const templatesSectionRef = useRef<HTMLDivElement>(null);

  const leadDays = p.notificationLeadDays ?? 7;
  const leadIndex = Math.max(
    0,
    MOBILE_LEAD_DAY_OPTIONS.findIndex((o) => o.value === leadDays),
  );
  const textScale = p.textScale ?? "default";

  return (
    <div className="m-settings-container">
      {/* 1. Account & Database Sync (profile card) */}
      <IOSSection
        tourId="tour-settings-account"
        title="ACCOUNT & SYNC"
        footer={
          !a.isConfigured
            ? "Cloud sync is not configured. Records remain stored on this device."
            : signedIn
              ? "Your records automatically sync to the secure Firestore database across all your devices."
              : "Sign in with your Google account to enable real-time cloud synchronization."
        }
      >
        <div className="m-settings-profile-card">
          <div className="m-settings-avatar-wrap">
            <span className="m-settings-avatar-icon">
              {a.isConfigured ? <UserRound size={26} /> : <HardDrive size={26} />}
            </span>
            <div className="m-settings-avatar-info">
              <strong className="m-settings-avatar-name">
                {a.isConfigured ? accountName : "On this device"}
              </strong>
              <small className="m-settings-avatar-sub">
                {!a.isConfigured
                  ? "Local storage only"
                  : signedIn
                    ? a.authEmail || "Signed in"
                    : "Sign in to sync records"}
              </small>
            </div>
            <span
              className={`m-settings-pill-badge ${!a.isConfigured
                ? "is-gray"
                : signedIn
                  ? "is-green"
                  : a.authStatus === "loading"
                    ? "is-amber"
                    : "is-blue"
                }`}
            >
              {!a.isConfigured
                ? "Local"
                : signedIn
                  ? "Active"
                  : a.authStatus === "loading"
                    ? "Connecting"
                    : "Signed out"}
            </span>
          </div>

          {/* Sync status detail row */}
          <div className="m-settings-sync-status-row">
            <Cloud size={16} className="text-[#007aff]" />
            <div className="flex-1 min-w-0">
              <span className="m-settings-sync-status-label">
                {a.isConfigured ? a.syncStatusLabel : "Cloud sync inactive"}
              </span>
              <span className="m-settings-sync-status-date">
                {a.lastSyncedAt
                  ? "Last synced " +
                  a.lastSyncedAt.toLocaleString("en-IN", {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })
                  : "No cloud sync yet."}
              </span>
              {a.isConfigured && typeof a.storageBytes === "number" && (
                <span className="m-settings-sync-status-date block">
                  {formatStorageBytes(a.storageBytes)} / 1 GB (
                  {((a.storageBytes / FIRESTORE_FREE_TIER_BYTES) * 100).toFixed(3)}%)
                  {typeof a.totalRecords === "number" ? ` · ${a.totalRecords} records (Both)` : ""}
                  {a.storageMode === "sharded"
                    ? " · Sharded"
                    : a.storageMode === "single-doc"
                      ? " · Update rules for sharding"
                      : ""}
                </span>
              )}
            </div>
          </div>

          {/* Smooth progress bar when syncing or refreshing */}
          <CollapsibleProgress
            show={a.isConfigured && (busy || syncing)}
            className="m-settings-account-progress"
            marginTop={12}
            label={
              p.accountAction === "refresh"
                ? "Refreshing from server…"
                : p.accountAction === "sync"
                  ? "Syncing to cloud…"
                  : syncing
                    ? "Syncing records…"
                    : "Connecting…"
            }
          />

          {/* Account action buttons */}
          {a.isConfigured ? (
            <div className="m-settings-account-actions">
              {signedIn ? (
                <>
                  <button
                    type="button"
                    className="m-form-cancel-btn w-full !text-[#007aff]"
                    disabled={busy}
                    onClick={p.onRefresh}
                  >
                    {p.accountAction === "refresh" ? (
                      <IosSpinner size={16} />
                    ) : (
                      <RefreshCw size={17} />
                    )}
                    <span>{p.accountAction === "refresh" ? "Refreshing…" : "Refresh"}</span>
                  </button>
                  <button
                    type="button"
                    className="m-form-save-btn w-full"
                    disabled={busy}
                    onClick={p.onSync}
                  >
                    {p.accountAction === "sync" ? (
                      <IosSpinner size={16} color="#ffffff" />
                    ) : (
                      <UploadCloud size={17} />
                    )}
                    <span>{p.accountAction === "sync" ? "Syncing…" : "Sync"}</span>
                  </button>
                  <button
                    type="button"
                    className="m-form-destructive-btn w-full"
                    disabled={busy}
                    onClick={p.onSignOut}
                  >
                    {p.accountAction === "sign-out" ? (
                      <IosSpinner size={16} color="#ffffff" />
                    ) : (
                      <LogOut size={17} />
                    )}
                    <span>{p.accountAction === "sign-out" ? "Signing out…" : "Sign out"}</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="m-form-save-btn w-full"
                  disabled={busy}
                  onClick={p.onSignIn}
                >
                  {p.accountAction === "sign-in" ? (
                    <IosSpinner size={16} color="#ffffff" className="mr-2" />
                  ) : (
                    <UserRound size={17} className="mr-2" />
                  )}
                  {p.accountAction === "sign-in"
                    ? "Connecting…"
                    : "Sign in with Google"}
                </button>
              )}
            </div>
          ) : null}

          {p.accountError && (
            <p className="m-settings-error-note" role="alert">
              {p.accountError}
            </p>
          )}
        </div>
      </IOSSection>

      {/* 2. Office Branch Selection (List selection with checkmarks) */}
      <IOSSection
        tourId="tour-settings-branch"
        title="OFFICE BRANCH"
        footer="Switch office branch to manage its separate client records, working years, and notifications."
      >
        {BRANCHES.map((b, idx) => {
          const isSelected = (p.activeBranch || DEFAULT_BRANCH_ID) === b.id;
          return (
            <IOSRow
              key={b.id}
              icon={Building2}
              iconBg={b.id === 'jamkandorna' ? '#007aff' : '#5856d6'}
              title={b.name}
              subtitle={b.id === 'jamkandorna' ? `Main Office · ${b.gujName}` : `Branch Office · ${b.gujName}`}
              trailing={
                isSelected ? (
                  <span className="m-settings-active-tag">
                    <Check size={14} strokeWidth={2.5} className="text-[#007aff]" />
                    <span>Active</span>
                  </span>
                ) : null
              }
              onClick={() => p.onBranchChange?.(b.id)}
              isLast={idx === BRANCHES.length - 1}
            />
          );
        })}
      </IOSSection>

      {/* 3. System Notifications & Reminder Lead Window */}
      <IOSSection
        tourId="tour-settings-notifications"
        title="NOTIFICATIONS"
        footer={`Show upcoming renewals and local expiry alerts within ${leadDays} days of expiry.`}
      >
        <MobileNotificationPermission inline />
        <div className="m-settings-subblock">
          <div className="m-settings-subblock-head">
            <span>Reminder lead window</span>
            <small>{leadDays} days</small>
          </div>
          <div
            className="m-settings-segmented-track is-4col"
            role="group"
            aria-label="Reminder lead window"
          >
            <div
              className="m-settings-segment-pill is-4col"
              style={{ transform: `translateX(${leadIndex * 100}%)` }}
            />
            {MOBILE_LEAD_DAY_OPTIONS.map((opt) => {
              const active = leadDays === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`m-settings-segment-btn ${active ? "is-active" : ""}`}
                  onClick={() => p.onChangeNotificationLeadDays?.(opt.value)}
                  aria-pressed={active}
                >
                  <span className="m-settings-segment-content">
                    <span>{opt.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </IOSSection>

      {/* 3. Appearance & Text Size */}
      <IOSSection
        tourId="tour-settings-appearance"
        title="APPEARANCE"
        footer="Customize theme and text size for comfortable reading."
      >
        <div className="m-settings-subblock">
          <div className="m-settings-subblock-head">
            <span>Theme</span>
            <small>{p.theme === "light" ? "Light" : p.theme === "dark" ? "Dark" : "System"}</small>
          </div>
          <div className="m-settings-segmented-track" role="group" aria-label="Theme selection">
            <div
              className="m-settings-segment-pill"
              style={{
                transform: `translateX(${p.theme === "dark" ? "100%" : p.theme === "system" ? "200%" : "0%"
                  })`,
              }}
            />
            {(
              [
                { value: "light", label: "Light", Icon: Sun },
                { value: "dark", label: "Dark", Icon: Moon },
                { value: "system", label: "System", Icon: Monitor },
              ] as const
            ).map(({ value, label, Icon }) => {
              const isActive = p.theme === value;
              return (
                <button
                  key={value}
                  type="button"
                  className={`m-settings-segment-btn ${isActive ? "is-active" : ""}`}
                  onClick={() => p.onTheme(value)}
                  aria-pressed={isActive}
                >
                  <span className="m-settings-segment-content">
                    <Icon size={16} />
                    <span>{label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="m-settings-subblock">
          <div className="m-settings-subblock-head">
            <span>Text size</span>
            <small>{textScale === "large" ? "Large" : "Default"}</small>
          </div>
          <div className="m-settings-segmented-track is-2col" role="group" aria-label="Text size">
            <div
              className="m-settings-segment-pill is-2col"
              style={{ transform: `translateX(${textScale === "large" ? "100%" : "0%"})` }}
            />
            {(
              [
                { value: "default", label: "Default" },
                { value: "large", label: "Large" },
              ] as const
            ).map((opt) => {
              const active = textScale === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  className={`m-settings-segment-btn ${active ? "is-active" : ""}`}
                  onClick={() => p.onChangeTextScale?.(opt.value)}
                  aria-pressed={active}
                >
                  <span className="m-settings-segment-content">
                    <span>{opt.label}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </IOSSection>

      {/* Startup Defaults */}
      <IOSSection
        tourId="tour-settings-startup"
        title="STARTUP DEFAULTS"
        footer="Choose initial startup screen and default record category."
      >
        <div className="m-settings-row justify-between gap-3">
          <div className="flex flex-col min-w-0">
            <span className="font-semibold text-[14px] text-black dark:text-white">Startup screen</span>
            <small className="text-[11.5px] text-[#8e8e93]">First view shown on app open</small>
          </div>
          <IosSelect
            title="Startup screen"
            aria-label="Startup screen"
            value={p.startupPage ?? "record"}
            onChange={(val) => p.onChangeStartupPage?.(val as StartupPage)}
            options={MOBILE_STARTUP_OPTIONS}
            className="m-settings-select-btn"
          />
        </div>
        <div className="m-settings-row is-last justify-between gap-3">
          <div className="flex flex-col min-w-0">
            <span className="font-semibold text-[14px] text-black dark:text-white">Default category</span>
            <small className="text-[11.5px] text-[#8e8e93]">Initial tab for records</small>
          </div>
          <IosSelect
            title="Default category"
            aria-label="Default category"
            value={p.defaultCategory ?? "insurance"}
            onChange={(val) => p.onChangeDefaultCategory?.(val as RecordType)}
            options={MOBILE_CATEGORY_OPTIONS}
            className="m-settings-select-btn"
          />
        </div>
      </IOSSection>

      {/* Message Templates & Signature (Smooth Accordion Expand / Shrink) */}
      {p.onSaveTemplates && (
        <IOSSection
          tourId="tour-settings-templates"
          title="MESSAGE TEMPLATES & SIGNATURE"
          footer="Customize WhatsApp & SMS messages per category. Edits stay in draft until verified and saved."
          sectionRef={templatesSectionRef}
        >
          <div className="m-settings-row">
            <span
              className="m-settings-icon-squircle"
              style={{ backgroundColor: "#34c759", color: "#ffffff" }}
            >
              <MessageSquare size={18} />
            </span>
            <div className="m-settings-row-text">
              <span className="m-settings-row-title flex items-center gap-2">
                <span>Templates &amp; branch signatures</span>
                {isTemplatesDirty && <span className="msg-unsaved-badge">Unsaved</span>}
              </span>
              <span className="m-settings-row-sub">
                5 categories · Live WhatsApp preview
              </span>
            </div>
          </div>

          <SmoothAccordion
            isOpen={isTemplatesExpanded}
            className="m-settings-companies-overflow"
            scrollAnchorRef={templatesSectionRef}
          >
            <div className="m-msg-customizer-wrap">
              <MessageTemplatesCustomizer
                compact
                activeBranch={p.activeBranch || DEFAULT_BRANCH_ID}
                messageTemplates={p.messageTemplates ?? DEFAULT_TEMPLATES}
                branchSignatures={p.branchSignatures}
                onSaveAll={p.onSaveTemplates}
                onRequestConfirm={p.onRequestConfirm}
                onShowAlert={p.onShowAlert}
                onDirtyChange={setIsTemplatesDirty}
              />
            </div>
          </SmoothAccordion>

          <button
            type="button"
            className="m-settings-companies-toggle"
            aria-expanded={isTemplatesExpanded}
            onClick={() => setIsTemplatesExpanded((prev) => !prev)}
          >
            <span>{isTemplatesExpanded ? "Show Less" : "Customize Templates"}</span>
            <span className="m-settings-companies-count-pill">
              {isTemplatesDirty ? "Unsaved" : "5"}
            </span>
            <ChevronDown
              size={15}
              className={`companies-toggle-chevron ${isTemplatesExpanded ? "is-expanded" : ""}`}
              aria-hidden="true"
            />
          </button>
        </IOSSection>
      )}

      {/* 4. Working Year (Partitioning) */}
      <IOSSection
        tourId="tour-settings-year"
        title="WORKING YEAR"
        footer="Select the active working year for client records. New records and renewal searches default to this year."
      >
        <div className="m-settings-years-list">
          {p.years.length ? (
            p.years.map((year, idx) => {
              const isSelected = year.year === p.activeYear;
              const folder = getIntakeFolderPath(p.activeBranch || "jamkandorna", year.year);
              const folderName = folder ? folder.split(/[\\/]/).filter(Boolean).pop() : null;
              return (
                <div
                  key={year.year}
                  className={`m-settings-row ${idx === p.years.length - 1 ? "is-last" : ""}`}
                >
                  <span
                    className="m-settings-icon-squircle"
                    style={{ backgroundColor: "#ff9500", color: "#ffffff" }}
                  >
                    <CalendarDays size={18} />
                  </span>
                  <button
                    type="button"
                    className="m-settings-year-hit"
                    onClick={() => p.onSelectYear(year.year)}
                    aria-pressed={isSelected}
                  >
                    <strong className="m-settings-year-title">{year.year}</strong>
                    <small className="m-settings-year-count">
                      {year.records.length} {year.records.length === 1 ? "record" : "records"}
                      {folderName && ` · 📁 ${folderName}`}
                    </small>
                  </button>

                  <div className="flex items-center gap-2">
                    {isSelected && (
                      <span className="m-settings-active-tag">
                        <Check size={14} className="text-[#007aff]" />
                        <span>Active</span>
                      </span>
                    )}
                    <button
                      type="button"
                      className="m-settings-trash-btn"
                      onClick={() => p.onDeleteYear(year.year)}
                      aria-label={"Delete year " + year.year}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <p className="m-settings-empty-notice">Add a working year to start saving records.</p>
          )}
        </div>

        {/* Add Year Input Row */}
        <div className="m-settings-add-input-bar">
          <input
            id="m-settings-year-input"
            type="text"
            inputMode="numeric"
            maxLength={9}
            value={p.yearInput}
            placeholder={"Year, e.g. " + p.suggestedYear}
            className="m-settings-text-input"
            onChange={(e) => p.onYearInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && p.canAddYear) p.onAddYear();
            }}
          />
          <button
            type="button"
            className="m-form-save-btn m-settings-add-btn"
            disabled={!p.canAddYear}
            onClick={p.onAddYear}
          >
            Add year
          </button>
        </div>
      </IOSSection>

      {/* 5. Policy Intake & Renewals */}
      <IOSSection
        title="POLICY INTAKE & RENEWALS"
        footer="When enabled, scanned renewals with matching vehicle and client name will automatically adopt previous year's mobile number and add to records."
      >
        <div className="m-settings-row is-last justify-between items-center">
          <div className="flex items-center gap-3">
            <span
              className="m-settings-icon-squircle flex-none"
              style={{ backgroundColor: "#34c759", color: "#ffffff" }}
            >
              <RefreshCw size={18} />
            </span>
            <div className="flex flex-col">
              <span className="font-semibold text-[15px] text-black dark:text-white">Auto-approve renewals</span>
              <small className="text-[12px] text-[#8e8e93]">Auto-adopt previous mobile number</small>
            </div>
          </div>
          <label className="relative inline-flex items-center cursor-pointer flex-none">
            <input
              type="checkbox"
              className="sr-only peer"
              checked={p.autoApproveRenewals ?? true}
              onChange={(e) => p.onToggleAutoApproveRenewals?.(e.target.checked)}
            />
            <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#007aff]"></div>
          </label>
        </div>
      </IOSSection>

      {/* 5. Insurance Companies */}
      <IOSSection
        title="INSURANCE COMPANIES"
        footer="Registered insurance companies available in the client record creation popup."
        sectionRef={companiesSectionRef}
      >
        <div className="m-settings-companies-list">
          {p.companies.length ? (
            <>
              {primaryCompanies.map((company, idx) => (
                <div
                  key={company}
                  className={`m-settings-row ${!hasMoreCompanies && idx === primaryCompanies.length - 1 ? "is-last" : ""}`}
                >
                  <span
                    className="m-settings-icon-squircle"
                    style={{ backgroundColor: "#34c759", color: "#ffffff" }}
                  >
                    <Building2 size={18} />
                  </span>
                  <span className="m-settings-company-name">{company}</span>
                  <button
                    type="button"
                    className="m-settings-trash-btn"
                    onClick={() => p.onRemoveCompany(company)}
                    aria-label={"Remove " + company}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
              {hasMoreCompanies && (
                <>
                  <SmoothAccordion
                    isOpen={isCompaniesExpanded}
                    className="m-settings-companies-overflow"
                    scrollAnchorRef={companiesSectionRef}
                  >
                    {overflowCompanies.map((company) => (
                      <div key={company} className="m-settings-row">
                        <span
                          className="m-settings-icon-squircle"
                          style={{ backgroundColor: "#34c759", color: "#ffffff" }}
                        >
                          <Building2 size={18} />
                        </span>
                        <span className="m-settings-company-name">{company}</span>
                        <button
                          type="button"
                          className="m-settings-trash-btn"
                          onClick={() => p.onRemoveCompany(company)}
                          aria-label={"Remove " + company}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    ))}
                  </SmoothAccordion>
                  <button
                    type="button"
                    className="m-settings-companies-toggle"
                    aria-expanded={isCompaniesExpanded}
                    onClick={() => setShowAllCompanies((prev) => !prev)}
                  >
                    <span>{isCompaniesExpanded ? "Show Less" : "View All"}</span>
                    <span className="m-settings-companies-count-pill">{p.companies.length}</span>
                    <ChevronDown
                      size={15}
                      className={`companies-toggle-chevron ${isCompaniesExpanded ? "is-expanded" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                </>
              )}
            </>
          ) : (
            <p className="m-settings-empty-notice">No insurance companies added yet.</p>
          )}
        </div>

        {/* Add Company Input Row */}
        <div className="m-settings-add-input-bar">
          <input
            id="m-settings-company-input"
            type="text"
            value={p.companyInput}
            placeholder="New company name"
            className="m-settings-text-input"
            maxLength={64}
            onChange={(e) => p.onCompanyInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && p.companyInput.trim()) {
                setShowAllCompanies(true);
              }
              p.onCompanyKey(e);
            }}
          />
          <button
            type="button"
            className="m-form-save-btn m-settings-add-btn"
            disabled={!p.companyInput.trim()}
            onClick={() => {
              setShowAllCompanies(true);
              p.onAddCompany();
            }}
          >
            Add company
          </button>
        </div>
      </IOSSection>

      {/* 6. Data & Backups */}
      <IOSSection
        tourId="tour-settings-data"
        title="DATA & BACKUPS"
        footer="Download complete JSON database backups or export PDF document summaries for your clients."
      >
        <IOSRow
          icon={Download}
          iconBg="#007aff"
          title="Download backup"
          subtitle="Save a complete JSON snapshot to your device"
          trailing={<ChevronRight size={17} className="text-[#c7c7cc]" />}
          onClick={p.onBackup}
        />
        <IOSRow
          icon={Upload}
          iconBg="#af52de"
          title="Restore from backup"
          subtitle="Import records and years from a JSON backup file"
          trailing={<ChevronRight size={17} className="text-[#c7c7cc]" />}
          onClick={p.onRestore}
        />
        <IOSRow
          icon={FileText}
          iconBg="#ff2d55"
          title="Export PDF report"
          subtitle={p.activeYear ? "Active year: " + p.activeYear : "All records"}
          trailing={<ChevronRight size={17} className="text-[#c7c7cc]" />}
          onClick={p.onExport}
        />
        {p.onAddTestingRecords && (
          <IOSRow
            icon={Sparkles}
            iconBg="#30b0c7"
            title="Add test records"
            subtitle="Add 120 sample records under Testing 2026"
            trailing={<ChevronRight size={17} className="text-[#c7c7cc]" />}
            onClick={p.onAddTestingRecords}
          />
        )}
        {p.onOpenTrash && (
          <IOSRow
            icon={Trash2}
            iconBg="#ff9500"
            title="Recently deleted"
            subtitle={
              (p.trashCount ?? 0) > 0
                ? `${p.trashCount} item${p.trashCount === 1 ? "" : "s"} · 30-day undo`
                : "Empty · 30-day undo recovery"
            }
            trailing={<ChevronRight size={17} className="text-[#c7c7cc]" />}
            onClick={p.onOpenTrash}
          />
        )}
        <IOSRow
          icon={Trash2}
          iconBg="#ff3b30"
          title="Clear dispatch history"
          subtitle="Remove stored WhatsApp/SMS reminder logs"
          trailing={<ChevronRight size={17} className="text-[#c7c7cc]" />}
          onClick={p.onClearHistory}
          destructive
          isLast
        />
      </IOSSection>

      {/* 7. Help & Live Tour */}
      <IOSSection
        tourId="tour-settings-help"
        title="HELP & GUIDANCE"
        footer="Learn how to make the most of Shreenath Auto in Gujarati."
      >
        <IOSRow
          icon={Compass}
          iconBg="#007aff"
          title="લાઇવ ટૂર શરૂ કરો"
          subtitle="Interactive guided feature walkthrough"
          trailing={<ChevronRight size={17} className="text-[#c7c7cc]" />}
          onClick={p.onTour}
        />
        <IOSRow
          icon={BookOpen}
          iconBg="#34c759"
          title="વપરાશ માર્ગદર્શિકા"
          subtitle="Comprehensive step-by-step user guide"
          trailing={<ChevronRight size={17} className="text-[#c7c7cc]" />}
          onClick={p.onTutorial}
          isLast
        />
      </IOSSection>

      {/* 8. About & Support */}
      <IOSSection tourId="tour-settings-about" title="ABOUT">
        <div className="m-settings-about-hero">
          <img src={AppLogo} alt="Shreenath Auto" className="m-settings-app-logo" />
          <div className="m-settings-app-meta">
            <h3 className="m-settings-app-name">Shreenath Auto</h3>
            <span className="m-settings-app-badge">Version {p.version}</span>
          </div>
        </div>

        {p.onCheckForUpdates && (
          <IOSRow
            icon={RefreshCw}
            iconBg="#007aff"
            title="Check for updates"
            subtitle={p.checkingUpdates ? "Checking GitHub releases..." : "Current version v" + p.version}
            trailing={
              p.checkingUpdates ? (
                <IosSpinner size={18} />
              ) : (
                <ChevronRight size={17} className="text-[#c7c7cc]" />
              )
            }
            onClick={p.onCheckForUpdates}
          />
        )}

        <IOSRow
          icon={Info}
          iconBg="#8e8e93"
          title="Developer"
          trailing={<span className="text-[14px] text-[#8e8e93]">Shreenath Developers</span>}
        />
        <IOSRow
          icon={Phone}
          iconBg="#34c759"
          title="Support Contact"
          trailing={
            <a
              href="tel:+919824566262"
              className="text-[14px] font-semibold text-[#007aff]"
            >
              +91 98245 66262
            </a>
          }
          isLast
        />
      </IOSSection>

      {/* Hidden file input for restore */}
      {p.fileInput}
    </div>
  );
}
