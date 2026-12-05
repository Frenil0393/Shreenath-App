import Check from '../icons/Checkmark';
import IosSpinner from '../icons/IosSpinner';
import { useState, useEffect, type ReactNode, type KeyboardEvent } from 'react';
import { Sun, Moon, Monitor, ChevronRight, Download, Upload, FileText, BookOpen, Compass, Building2, FolderOpen, X, RefreshCw } from 'lucide-react';
import type { Settings, YearData, BranchId } from '../../types';
import AppLogo from '../../../icon-pc.png';
import { PageHeading } from './Glass';
import { getIntakeFolderPath, setIntakeFolderPath, promptIntakeFolder } from '../../services/pdfFolderWatcher';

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
  onClearHistory: () => void;
  onAddTestingRecords?: () => void;
  testingRecordsDisabled?: boolean;
  autoApproveRenewals?: boolean;
  onToggleAutoApproveRenewals?: (value: boolean) => void;
  openwaSafeDelay?: boolean;
  onToggleOpenwaSafeDelay?: (value: boolean) => void;
  version: string;
  checkingUpdates?: boolean;
  onCheckForUpdates?: () => void;
}
function SettingsSection({
  tourId,
  title,
  description,
  children,
}: {
  tourId?: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="settings-section" data-tour-id={tourId}>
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
    if (selected !== null) {
      setIntakeFolderPath(branch, year, selected);
      setFolderMap((prev) => ({ ...prev, [year]: selected }));
    }
  };

  const handleClearFolder = (year: string) => {
    setIntakeFolderPath(branch, year, '');
    setFolderMap((prev) => ({ ...prev, [year]: '' }));
  };

  return (
    <div className="glass-scroll-page settings-page">
      <PageHeading title="Settings" description="Manage your workspace and records." />
      <div className="settings-surface">
        <SettingsSection tourId="tour-settings-appearance" title="Appearance" description="Choose how the app looks.">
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
            description="Keep automatic WhatsApp reminders, PDF scanning, and daily 5:00 PM backups active even when the window is closed."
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
        >
          <div className="settings-list">
            {p.companies.length ? (
              p.companies.map((company) => (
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
              ))
            ) : (
              <p className="settings-empty">No saved companies.</p>
            )}
          </div>
          <div className="settings-add-row">
            <label className="sr-only" htmlFor="settings-company-input">
              Company name
            </label>
            <input
              id="settings-company-input"
              value={p.companyInput}
              onChange={(event) => p.onCompanyInput(event.target.value)}
              onKeyDown={p.onCompanyKey}
              placeholder="Company name"
              maxLength={64}
            />
            <button className="glass-button primary settings-add-btn" disabled={!p.companyInput.trim()} onClick={p.onAddCompany}>
              Add company
            </button>
          </div>
        </SettingsSection>
        <SettingsSection
          tourId="tour-settings-data"
          title="Data & reports"
          description="Back up, restore or export your records."
        >
          <div className="settings-action-list">
            <button onClick={p.onBackup}>
              <Download size={18} />
              <span>
                Back up records
                <small>Choose location to save backup file (Auto-backups saved daily at 5:00 PM in Documents/Shreenath Auto; past 7 days kept &amp; older deleted automatically)</small>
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
