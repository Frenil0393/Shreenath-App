import SmoothAccordion from '../SmoothAccordion';
import Check from '../icons/Checkmark';
import IosSpinner from '../icons/IosSpinner';
import IosSelect from '../IosSelect';
import MessageTemplatesCustomizer, { type ConfirmActionOptions } from '../settings/MessageTemplatesCustomizer';
import { useState, useEffect, useRef, type ReactNode, type KeyboardEvent, type RefObject } from 'react';
import { Sun, Moon, Monitor, ChevronRight, ChevronDown, Download, Upload, FileText, BookOpen, Compass, Building2, FolderOpen, X, RefreshCw, Clock, RotateCcw, Trash2 } from 'lucide-react';
import {
  DEFAULT_TEMPLATES,
  type AutoBackupConfig,
  type BranchId,
  type BranchSignatureMap,
  type MessageTemplate,
  type RecordType,
  type Settings,
  type SidebarDefaultMode,
  type StartupPage,
  type TextScaleMode,
  type YearData,
} from '../../types';
import AppLogo from '../../../icon-pc.png';
import { PageHeading } from './Glass';
import {
  getIntakeFolderPath,
  setIntakeFolderPath,
  promptIntakeFolder,
  listUnscannedFolderPdfs,
  markFilesScanned,
} from '../../services/pdfFolderWatcher';

const LEAD_DAY_OPTIONS = [
  { value: 3, label: '3 days' },
  { value: 7, label: '7 days (1 wk)' },
  { value: 15, label: '15 days' },
  { value: 30, label: '30 days' },
];

const STARTUP_PAGE_OPTIONS: Array<{ value: StartupPage; label: string }> = [
  { value: 'dashboard', label: 'Dashboard' },
  { value: 'record', label: 'Client records' },
  { value: 'instant', label: 'Messages' },
  { value: 'pending', label: 'Pending policies' },
  { value: 'ledger', label: 'Branch ledger' },
  { value: 'notifications', label: 'Notifications' },
];

const CATEGORY_OPTIONS: Array<{ value: RecordType; label: string }> = [
  { value: 'insurance', label: 'Insurance (વીમો)' },
  { value: 'puc', label: 'PUC' },
  { value: 'fitness', label: 'Fitness (ફિટનેસ)' },
  { value: 'registration', label: 'Registration (રજીસ્ટ્રેશન)' },
  { value: 'pending', label: 'Pending Due (બાકી રકમ)' },
];

const RETENTION_DAY_OPTIONS = [3, 7, 14, 30];

const BACKUP_TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => {
  const hour = Math.floor(index / 2);
  const minute = index % 2 === 0 ? 0 : 30;
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  const label = `${displayHour}:${String(minute).padStart(2, '0')} ${period}`;
  return {
    value: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    label,
  };
});

function formatBackupTimeLabel(hour = 17, minute = 0): string {
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${String(minute).padStart(2, '0')} ${period}`;
}

interface Props {
  theme: Settings['theme'];
  onTheme: (value: Settings['theme']) => void;
  activeBranch?: BranchId;
  onBranchChange?: (branch: BranchId) => void;
  account: ReactNode;
  fileInput: ReactNode;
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
  openwaSafeDelay?: boolean;
  onToggleOpenwaSafeDelay?: (value: boolean) => void;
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
  desktopSidebarDefault?: SidebarDefaultMode;
  onChangeDesktopSidebarDefault?: (mode: SidebarDefaultMode) => void;
  textScale?: TextScaleMode;
  onChangeTextScale?: (scale: TextScaleMode) => void;
  autoBackup?: AutoBackupConfig;
  onChangeAutoBackup?: (partial: Partial<AutoBackupConfig>) => void;
  onSelectAutoBackupFolder?: () => void;
  onResetAutoBackupFolder?: () => void;
  version: string;
  checkingUpdates?: boolean;
  onCheckForUpdates?: () => void;
}
function SettingsSection({
  tourId,
  title,
  description,
  sectionRef,
  children,
}: {
  tourId?: string;
  title: string;
  description: string;
  sectionRef?: RefObject<HTMLElement>;
  children: ReactNode;
}) {
  return (
    <section ref={sectionRef} className="settings-section" data-tour-id={tourId}>
      <div className="settings-section-label">
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      <div className="settings-section-content">{children}</div>
    </section>
  );
}

export default function SettingsView(p: Props) {
  const branch = p.activeBranch || 'jamkandorna';
  const [showAllCompanies, setShowAllCompanies] = useState(false);
  const companiesSectionRef = useRef<HTMLElement>(null);
  const [isTemplatesExpanded, setIsTemplatesExpanded] = useState(false);
  const [isTemplatesDirty, setIsTemplatesDirty] = useState(false);
  const templatesSectionRef = useRef<HTMLElement>(null);
  const compactLimit = 4;
  const primaryCompanies = p.companies.slice(0, compactLimit);
  const overflowCompanies = p.companies.slice(compactLimit);
  const hasMoreCompanies = overflowCompanies.length > 0;
  const isCompaniesExpanded = showAllCompanies && hasMoreCompanies;

  const [desktopBgSettings, setDesktopBgSettings] = useState<{
    openAtLogin: boolean;
    runInBackground: boolean;
    isPackaged: boolean;
  } | null>(null);

  useEffect(() => {
    const bgApi = typeof window !== 'undefined' ? window.electronAPI?.background : undefined;
    if (!bgApi) return;
    let disposed = false;
    void bgApi.getSettings().then((res) => {
      if (!disposed) setDesktopBgSettings(res);
    }).catch(() => {});
    const unsubscribe = bgApi.onSettingsChanged?.((next) => {
      if (!disposed) setDesktopBgSettings(next);
    });
    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, []);

  const updateDesktopBgSetting = async (partial: { openAtLogin?: boolean; runInBackground?: boolean }) => {
    const bgApi = typeof window !== 'undefined' ? window.electronAPI?.background : undefined;
    if (!bgApi) return;
    try {
      const updated = await bgApi.setSettings(partial);
      setDesktopBgSettings(updated);
    } catch (err) {
      console.warn('[Settings] Failed to update background settings:', err);
    }
  };

  const [folderMap, setFolderMap] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    p.years.forEach((y) => {
      map[y.year] = getIntakeFolderPath(branch, y.year);
    });
    return map;
  });

  useEffect(() => {
    const map: Record<string, string> = {};
    p.years.forEach((y) => {
      map[y.year] = getIntakeFolderPath(branch, y.year);
    });
    setFolderMap(map);
  }, [branch, p.years]);

  const handleLinkFolder = async (year: string) => {
    const existing = folderMap[year] || '';
    const selected = await promptIntakeFolder(branch, year, existing);
    if (selected === null) return;

    const trimmedSelected = selected.trim();
    const { unscanned } = trimmedSelected
      ? await listUnscannedFolderPdfs(trimmedSelected, branch, year)
      : { unscanned: [] };

    setIntakeFolderPath(branch, year, trimmedSelected, { skipInitialCatchup: unscanned.length > 0 });
    setFolderMap((prev) => ({ ...prev, [year]: trimmedSelected }));

    if (unscanned.length > 0 && p.onRequestConfirm) {
      p.onRequestConfirm(
        'Existing PDFs Detected',
        `This folder already has ${unscanned.length} existing PDF${unscanned.length === 1 ? '' : 's'}. Skip existing files so Auto-Watch and 'Scan Now' only pick up NEW PDFs added later? (You can still attach existing PDFs in Client Records via 'Match PDFs'.)`,
        () => {
          markFilesScanned(branch, year, unscanned);
        },
        {
          confirmText: 'New PDFs Only',
          cancelText: 'Allow Scan Now',
        },
      );
    }
  };

  const handleClearFolder = (year: string) => {
    setIntakeFolderPath(branch, year, '');
    setFolderMap((prev) => ({ ...prev, [year]: '' }));
  };

  const backupHour = p.autoBackup?.hour ?? 17;
  const backupMinute = p.autoBackup?.minute ?? 0;
  const backupRetentionDays = p.autoBackup?.retentionDays ?? 7;
  const backupFolder = p.autoBackup?.folderPath?.trim() || '';
  const backupTimeValue = `${String(backupHour).padStart(2, '0')}:${String(backupMinute).padStart(2, '0')}`;
  const backupTimeLabel = formatBackupTimeLabel(backupHour, backupMinute);
  const hasElectronBackupPicker = typeof window !== 'undefined' && Boolean(window.electronAPI?.backup?.selectAutoFolder);

  return (
    <div className="glass-scroll-page settings-page">
      <PageHeading title="Settings" description="Manage your workspace and records." />
      <div className="settings-surface">
        <SettingsSection tourId="tour-settings-appearance" title="Appearance & display" description="Theme, text size, and sidebar layout.">
          <div className="settings-appearance" aria-label="Appearance">
            {(
              [
                { value: 'light', label: 'Light', Icon: Sun },
                { value: 'dark', label: 'Dark', Icon: Moon },
                { value: 'system', label: 'System', Icon: Monitor },
              ] as const
            ).map(({ value, label, Icon }) => (
              <button key={value} type="button" aria-pressed={p.theme === value} onClick={() => p.onTheme(value)}>
                <Icon size={20} />
                <span>{label}</span>
                <Check size={16} aria-hidden="true" style={{ opacity: p.theme === value ? 1 : 0 }} />
              </button>
            ))}
          </div>

          <div className="settings-subgrid">
            <div className="settings-subcard">
              <div className="settings-subcard-copy">
                <strong>Text size</strong>
                <small>Increase size for comfortable reading</small>
              </div>
              <div className="settings-pill-group" role="group" aria-label="Text size">
                {(
                  [
                    { value: 'default', label: 'Default' },
                    { value: 'large', label: 'Large' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={(p.textScale ?? 'default') === opt.value}
                    onClick={() => p.onChangeTextScale?.(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-subcard">
              <div className="settings-subcard-copy">
                <strong>Sidebar layout</strong>
                <small>Default state in Records &amp; Messages</small>
              </div>
              <div className="settings-pill-group" role="group" aria-label="Sidebar default">
                {(
                  [
                    { value: 'expanded', label: 'Expanded' },
                    { value: 'compact', label: 'Compact' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={(p.desktopSidebarDefault ?? 'expanded') === opt.value}
                    onClick={() => p.onChangeDesktopSidebarDefault?.(opt.value)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </SettingsSection>

        <SettingsSection
          tourId="tour-settings-startup"
          title="Startup & defaults"
          description="Choose which page and record category open automatically when the app starts."
        >
          <div className="settings-subgrid !mt-0">
            <div className="settings-subcard !flex-col !items-stretch gap-2">
              <div className="settings-subcard-copy">
                <strong>Open on startup</strong>
                <small>Initial workspace shown on launch</small>
              </div>
              <IosSelect
                title="Open on startup"
                aria-label="Open on startup"
                value={p.startupPage ?? 'record'}
                onChange={(val) => p.onChangeStartupPage?.(val as StartupPage)}
                options={STARTUP_PAGE_OPTIONS}
                className="settings-select-trigger"
              />
            </div>

            <div className="settings-subcard !flex-col !items-stretch gap-2">
              <div className="settings-subcard-copy">
                <strong>Default record category</strong>
                <small>Initial category selected on startup</small>
              </div>
              <IosSelect
                title="Default record category"
                aria-label="Default record category"
                value={p.defaultCategory ?? 'insurance'}
                onChange={(val) => p.onChangeDefaultCategory?.(val as RecordType)}
                options={CATEGORY_OPTIONS}
                className="settings-select-trigger"
              />
            </div>
          </div>
        </SettingsSection>

        <SettingsSection
          tourId="tour-settings-branch"
          title="Office branch"
          description="Select the active office to view and manage its separate database and reminders."
        >
          <div className="settings-branch-selector" role="group" aria-label="Office branch">
            {[
              { id: 'jamkandorna' as const, name: 'Jamkandorna', sub: 'Main Branch' },
              { id: 'dhoraji' as const, name: 'Dhoraji', sub: 'Branch Office' },
            ].map((branch) => {
              const isSelected = (p.activeBranch || 'jamkandorna') === branch.id;
              return (
                <button
                  key={branch.id}
                  type="button"
                  className={`settings-branch-card ${isSelected ? 'is-active' : ''}`}
                  onClick={() => p.onBranchChange?.(branch.id)}
                  aria-pressed={isSelected}
                >
                  <div className="settings-branch-card-info">
                    <Building2 size={20} className={isSelected ? 'text-[#007aff]' : 'text-gray-400'} />
                    <div className="text-left">
                      <strong>{branch.name}</strong>
                      <small>{branch.sub}</small>
                    </div>
                  </div>
                  {isSelected && <Check size={16} className="text-[#007aff]" />}
                </button>
              );
            })}
          </div>
        </SettingsSection>
        {p.account}
        <SettingsSection
          tourId="tour-settings-year"
          title="Working year"
          description="Select the year for new records."
        >
          <div className="settings-list">
            {p.years.length ? (
              p.years.map((year) => {
                const currentFolder = folderMap[year.year] || '';
                return (
                  <div className="settings-list-row flex-col items-stretch !h-auto gap-2 py-2" key={year.year}>
                    <div className="flex items-center justify-between w-full">
                      <button
                        className="settings-year"
                        onClick={() => p.onSelectYear(year.year)}
                        aria-pressed={year.year === p.activeYear}
                      >
                        <span>
                          <strong>{year.year}</strong>
                          <small>{year.records.length} records</small>
                        </span>
                        {year.year === p.activeYear && (
                          <span className="settings-selected">
                            <Check size={15} />
                            Selected
                          </span>
                        )}
                      </button>
                      <button
                        className="settings-remove"
                        onClick={() => p.onDeleteYear(year.year)}
                        aria-label={'Delete year ' + year.year}
                      >
                        Delete
                      </button>
                    </div>

                    {/* PDF Intake Folder row */}
                    <div className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-white/5 border border-black/5 dark:border-white/5 gap-2">
                      <div className="flex items-center gap-1.5 text-[#8e8e93] truncate">
                        <FolderOpen size={13} className="text-[#007aff] flex-none" />
                        <span className="truncate">
                          <strong>Folder:</strong> {currentFolder || <em className="opacity-60">No folder linked</em>}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 flex-none">
                        <button
                          type="button"
                          className="text-[11px] font-semibold text-[#007aff] hover:underline"
                          onClick={() => handleLinkFolder(year.year)}
                        >
                          {currentFolder ? 'Change' : 'Link Folder'}
                        </button>
                        {currentFolder && (
                          <button
                            type="button"
                            className="p-0.5 rounded text-[#8e8e93] hover:text-[#ff3b30]"
                            onClick={() => handleClearFolder(year.year)}
                            title="Unlink folder"
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="settings-empty">Add a working year to start saving records.</p>
            )}
          </div>
          <div className="settings-add-row">
            <label className="sr-only" htmlFor="settings-year-input">
              New working year
            </label>
            <input
              id="settings-year-input"
              inputMode="numeric"
              maxLength={4}
              value={p.yearInput}
              placeholder={'Year, e.g. ' + p.suggestedYear}
              onChange={(event) => p.onYearInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && p.canAddYear) p.onAddYear();
              }}
            />
            <button className="glass-button primary settings-add-btn" disabled={!p.canAddYear} onClick={p.onAddYear}>
              Add year
            </button>
          </div>
        </SettingsSection>

        <SettingsSection
          title="Policy intake & renewals"
          description="Automatic renewal detection and mobile number matching from previous years."
        >
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/10">
            <div className="pr-4">
              <strong className="text-sm font-semibold text-black dark:text-white block">
                Auto-approve renewals
              </strong>
              <small className="text-xs text-[#8e8e93] block mt-0.5">
                Automatically use previous year's mobile number for matching vehicles and add renewals directly to client records.
              </small>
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
        </SettingsSection>
        <SettingsSection
          tourId="tour-settings-notifications"
          title="Notifications & reminders"
          description="Control how many days before expiry due alerts and automatic reminders trigger."
        >
          <div className="settings-subcard">
            <div className="settings-subcard-copy">
              <strong>Upcoming reminder window</strong>
              <small>
                Show upcoming renewals &amp; trigger auto-reminders within {(p.notificationLeadDays ?? 7)} days of expiry.
              </small>
            </div>
            <div className="settings-pill-group" role="group" aria-label="Upcoming reminder window">
              {LEAD_DAY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={(p.notificationLeadDays ?? 7) === opt.value}
                  onClick={() => p.onChangeNotificationLeadDays?.(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </SettingsSection>

        {p.onSaveTemplates && (
          <SettingsSection
            tourId="tour-settings-templates"
            title="Message templates & signature"
            description="Customize WhatsApp & SMS messages per category, branch signatures, and preview live output."
            sectionRef={templatesSectionRef}
          >
            <div className="msg-summary-card">
              <div className="settings-subcard-copy">
                <strong className="msg-summary-title">
                  <span>WhatsApp &amp; SMS message templates</span>
                  {isTemplatesDirty && <span className="msg-unsaved-badge">Unsaved</span>}
                </strong>
                <small>
                  5 category templates · Jamkandorna &amp; Dhoraji signatures (requires Save confirmation before applying).
                </small>
              </div>
            </div>

            <SmoothAccordion
              isOpen={isTemplatesExpanded}
              className="settings-templates-overflow"
              scrollAnchorRef={templatesSectionRef}
            >
              <div className="pt-3">
                <MessageTemplatesCustomizer
                  activeBranch={branch}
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
              className="settings-companies-toggle"
              aria-expanded={isTemplatesExpanded}
              onClick={() => setIsTemplatesExpanded((prev) => !prev)}
            >
              <span>{isTemplatesExpanded ? 'Show Less' : 'Customize Templates'}</span>
              <span className="settings-companies-count-pill">
                {isTemplatesDirty ? 'Unsaved' : '5'}
              </span>
              <ChevronDown
                size={14}
                className={`companies-toggle-chevron ${isTemplatesExpanded ? 'is-expanded' : ''}`}
                aria-hidden="true"
              />
            </button>
          </SettingsSection>
        )}

        <SettingsSection
          title="WhatsApp & OpenWA"
          description="Protect your WhatsApp account with randomized delays between OpenWA sends."
        >
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/10">
            <div className="pr-4">
              <strong className="text-sm font-semibold text-black dark:text-white block">
                Anti-ban random delay
              </strong>
              <small className="text-xs text-[#8e8e93] block mt-0.5">
                Waits a random 5–10s pause between automated and notification OpenWA sends to protect your account (client record and instant message buttons always send immediately; disconnected OpenWA opens WhatsApp Web).
              </small>
            </div>
            <label className="relative inline-flex items-center cursor-pointer flex-none">
              <input
                type="checkbox"
                className="sr-only peer"
                checked={p.openwaSafeDelay ?? true}
                onChange={(e) => p.onToggleOpenwaSafeDelay?.(e.target.checked)}
              />
              <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#007aff]"></div>
            </label>
          </div>
        </SettingsSection>
        {desktopBgSettings && (
          <SettingsSection
            title="Windows startup & background"
            description={`Keep automatic WhatsApp reminders, PDF scanning, and daily ${backupTimeLabel} backups active even when the window is closed.`}
          >
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/10">
                <div className="pr-4">
                  <strong className="text-sm font-semibold text-black dark:text-white block">
                    Start automatically with Windows
                  </strong>
                  <small className="text-xs text-[#8e8e93] block mt-0.5">
                    Launches quietly into the Windows system tray on boot (Windows 7, 10, and 11).
                    {!desktopBgSettings.isPackaged ? ' Takes effect in installed desktop builds.' : ''}
                  </small>
                </div>
                <label className="relative inline-flex items-center cursor-pointer flex-none">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={desktopBgSettings.openAtLogin}
                    onChange={(e) => void updateDesktopBgSetting({ openAtLogin: e.target.checked })}
                  />
                  <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#007aff]"></div>
                </label>
              </div>
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/10">
                <div className="pr-4">
                  <strong className="text-sm font-semibold text-black dark:text-white block">
                    Keep running in background when closed
                  </strong>
                  <small className="text-xs text-[#8e8e93] block mt-0.5">
                    Closing the window minimizes Shreenath Auto to the system tray instead of exiting.
                  </small>
                </div>
                <label className="relative inline-flex items-center cursor-pointer flex-none">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={desktopBgSettings.runInBackground}
                    onChange={(e) => void updateDesktopBgSetting({ runInBackground: e.target.checked })}
                  />
                  <div className="w-11 h-6 bg-gray-300 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#007aff]"></div>
                </label>
              </div>
            </div>
          </SettingsSection>
        )}
        <SettingsSection
          tourId="tour-settings-companies"
          title="Insurance companies"
          description="Companies available in record forms."
          sectionRef={companiesSectionRef}
        >
          <div className={`settings-list settings-companies-list ${hasMoreCompanies ? 'has-overflow' : ''}`}>
            {p.companies.length ? (
              <>
                {primaryCompanies.map((company) => (
                  <div className="settings-list-row" key={company}>
                    <span>{company}</span>
                    <button
                      className="settings-remove"
                      onClick={() => p.onRemoveCompany(company)}
                      aria-label={'Remove ' + company}
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <SmoothAccordion
                  isOpen={isCompaniesExpanded}
                  className="settings-companies-overflow"
                  scrollAnchorRef={companiesSectionRef}
                >
                  {overflowCompanies.map((company) => (
                    <div className="settings-list-row" key={company}>
                      <span>{company}</span>
                      <button
                        className="settings-remove"
                        onClick={() => p.onRemoveCompany(company)}
                        aria-label={'Remove ' + company}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </SmoothAccordion>
              </>
            ) : (
              <p className="settings-empty">No saved companies.</p>
            )}
          </div>
          {hasMoreCompanies && (
            <button
              type="button"
              className="settings-companies-toggle"
              aria-expanded={isCompaniesExpanded}
              onClick={() => setShowAllCompanies((prev) => !prev)}
            >
              <span>{isCompaniesExpanded ? 'Show Less' : 'View All'}</span>
              <span className="settings-companies-count-pill">{p.companies.length}</span>
              <ChevronDown
                size={14}
                className={`companies-toggle-chevron ${isCompaniesExpanded ? 'is-expanded' : ''}`}
                aria-hidden="true"
              />
            </button>
          )}
          <div className="settings-add-row">
            <label className="sr-only" htmlFor="settings-company-input">
              Company name
            </label>
            <input
              id="settings-company-input"
              value={p.companyInput}
              onChange={(event) => p.onCompanyInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && p.companyInput.trim()) {
                  setShowAllCompanies(true);
                }
                p.onCompanyKey(event);
              }}
              placeholder="Company name"
              maxLength={64}
            />
            <button
              className="glass-button primary settings-add-btn"
              disabled={!p.companyInput.trim()}
              onClick={() => {
                setShowAllCompanies(true);
                p.onAddCompany();
              }}
            >
              Add company
            </button>
          </div>
        </SettingsSection>
        <SettingsSection
          tourId="tour-settings-data"
          title="Data & reports"
          description="Back up, schedule daily snapshots, restore or export your records and branch ledger."
        >
          <div className="settings-autobackup-card">
            <div className="settings-autobackup-row">
              <div className="settings-subcard-copy">
                <strong>Daily backup schedule</strong>
                <small>Runs automatically every day on desktop (catch-up on launch if missed).</small>
              </div>
              <div className="settings-autobackup-time">
                <Clock size={14} className="text-[#007aff]" />
                <IosSelect
                  title="Daily backup time"
                  aria-label="Daily backup time"
                  value={backupTimeValue}
                  onChange={(val) => {
                    const [hStr, mStr] = val.split(':');
                    p.onChangeAutoBackup?.({ hour: Number(hStr), minute: Number(mStr) });
                  }}
                  options={BACKUP_TIME_OPTIONS}
                  className="settings-select-trigger !min-w-[126px]"
                />
              </div>
            </div>

            <div className="settings-autobackup-row">
              <div className="settings-subcard-copy">
                <strong>Keep daily backups for</strong>
                <small>Older daily backup files are cleaned up automatically.</small>
              </div>
              <div className="settings-pill-group" role="group" aria-label="Backup retention days">
                {RETENTION_DAY_OPTIONS.map((days) => (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={backupRetentionDays === days}
                    onClick={() => p.onChangeAutoBackup?.({ retentionDays: days })}
                  >
                    {days}d
                  </button>
                ))}
              </div>
            </div>

            {hasElectronBackupPicker && (
              <div className="settings-autobackup-folder">
                <div className="flex items-center gap-1.5 text-xs text-[#8e8e93] min-w-0 flex-1">
                  <FolderOpen size={14} className="text-[#007aff] flex-none" />
                  <span className="truncate" title={backupFolder || 'Documents/Shreenath Auto'}>
                    <strong>Folder:</strong> {backupFolder || 'Documents/Shreenath Auto (default)'}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-none">
                  <button
                    type="button"
                    className="msg-reset-pill"
                    onClick={p.onSelectAutoBackupFolder}
                  >
                    Change folder
                  </button>
                  {backupFolder && (
                    <button
                      type="button"
                      className="msg-reset-pill"
                      onClick={p.onResetAutoBackupFolder}
                      title="Reset to Documents/Shreenath Auto"
                    >
                      <RotateCcw size={12} />
                      <span>Default</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="settings-action-list">
            <button onClick={p.onBackup}>
              <Download size={18} />
              <span>
                Back up records
                <small>
                  Choose location to save backup file (Auto-backups run daily at {backupTimeLabel} in{' '}
                  {backupFolder || 'Documents/Shreenath Auto'}; past {backupRetentionDays} days kept)
                </small>
              </span>
              <ChevronRight size={16} />
            </button>
            <button onClick={p.onRestore}>
              <Upload size={18} />
              <span>
                Restore from backup
                <small>Restore client records and settings from any backup file</small>
              </span>
              <ChevronRight size={16} />
            </button>
            <button onClick={p.onExport}>
              <FileText size={18} />
              <span>
                Export PDF report<small>{p.activeYear ? 'Working year: ' + p.activeYear : 'All working years'}</small>
              </span>
              <ChevronRight size={16} />
            </button>
            {p.onOpenTrash && (
              <button onClick={p.onOpenTrash}>
                <Trash2 size={18} />
                <span>
                  Recently deleted
                  <small>
                    {(p.trashCount ?? 0) > 0
                      ? `${p.trashCount} item${p.trashCount === 1 ? '' : 's'} · 30-day undo recovery`
                      : 'Empty · Deleted records stay recoverable for 30 days'}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            )}
            {p.onAddTestingRecords && (
              <button onClick={p.onAddTestingRecords} disabled={p.testingRecordsDisabled}>
                <FileText size={18} />
                <span>
                  Add test records<small>Save 120 records under Testing 2026. Existing records are kept.</small>
                </span>
                <ChevronRight size={16} />
              </button>
            )}
          </div>
          <div className="settings-history">
            <div>
              <strong>Dispatch history</strong>
              <p>Remove stored sent and failed reminder logs.</p>
            </div>
            <button className="settings-remove" onClick={p.onClearHistory}>
              Clear history
            </button>
          </div>
        </SettingsSection>
        <SettingsSection tourId="tour-settings-help" title="Help" description="Guidance in Gujarati.">
          <div className="settings-action-list">
            <button onClick={p.onTour} disabled={!p.onTour}>
              <Compass size={18} />
              <span>
                <span lang="gu">લાઇવ ટૂર શરૂ કરો</span>
                <small>Follow a guided walkthrough</small>
              </span>
              <ChevronRight size={16} />
            </button>
            <button onClick={p.onTutorial} disabled={!p.onTutorial}>
              <BookOpen size={18} />
              <span>
                <span lang="gu">વપરાશ માર્ગદર્શિકા</span>
                <small>Read the app guide</small>
              </span>
              <ChevronRight size={16} />
            </button>
          </div>
        </SettingsSection>
        <SettingsSection tourId="tour-settings-about" title="About" description="Shreenath Auto">
          <div className="settings-about-hero">
            <img src={AppLogo} alt="Shreenath Auto" className="settings-app-logo" />
            <div className="settings-app-meta">
              <strong>Shreenath Auto</strong>
              <span>Version {p.version}</span>
            </div>
          </div>
          <dl className="settings-about">
            <div>
              <dt>Version</dt>
              <dd className="flex items-center justify-between gap-3">
                <span>{p.version}</span>
                {p.onCheckForUpdates && (
                  <button
                    type="button"
                    onClick={p.onCheckForUpdates}
                    disabled={p.checkingUpdates}
                    className="inline-flex items-center gap-1.5 px-3 py-1 text-[13px] font-semibold rounded-lg bg-[#007aff]/10 hover:bg-[#007aff]/20 text-[#007aff] transition-all disabled:opacity-50"
                  >
                    {p.checkingUpdates ? (
                      <>
                        <IosSpinner size={14} />
                        <span>Checking...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw size={13} />
                        <span>Check for updates</span>
                      </>
                    )}
                  </button>
                )}
              </dd>
            </div>
            <div>
              <dt>Developer</dt>
              <dd>Shreenath Developers</dd>
            </div>
            <div>
              <dt>Support</dt>
              <dd>+91 98245 66262</dd>
            </div>
          </dl>
        </SettingsSection>
      </div>
      {p.fileInput}
    </div>
  );
}
