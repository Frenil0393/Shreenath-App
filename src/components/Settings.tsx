import { MobileNotificationPermission } from './mobile/MobileNotifications';
import AccountSync from './desktop/AccountSync';
import { checkForAppUpdate, type AppUpdateInfo } from '../services/appUpdateService';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import React, { lazy, memo, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import {
  DEFAULT_TEMPLATES,
  type AutoBackupConfig,
  type BranchId,
  type BranchSignatureMap,
  type MessageTemplate,
  type RecordType,
  type SentReminderEntry,
  type Settings as SettingsType,
  type SidebarDefaultMode,
  type StartupPage,
  type TextScaleMode,
  type TrashRecordItem,
  type YearData,
} from '../types';
import IOSDialog from './IosDialog';
import WorkspaceLoader from './WorkspaceLoader';
import { requestStoragePermission } from '../utils/permissions';
import { SHARED_BACKUP_SUBFOLDER, SHARED_DOWNLOAD_FOLDER_LABEL } from '../utils/exportPaths';
import { buildFullAppBackup, restoreFullAppBackup } from '../utils/backupPayload';
import { createTrashItemsForYear } from '../utils/trash';
import type { SyncStatus, YearAndTrashState } from '../hooks/useYearDataSync';
import type { SharedAuthStatus } from '../hooks/useSharedAuth';
import type { CloudStorageMode } from '../services/firestoreShards';

const SettingsView = lazy(() => import('./desktop/SettingsView'));
const MobileSettingsView = lazy(() => import('./mobile/MobileSettingsView'));
const ExportPdfModal = lazy(() => import('./ExportPdfModal'));
const UpdateModal = lazy(() => import('./UpdateModal'));

interface SettingsProps {
  settings: SettingsType;
  onUpdateSettings: (settings: SettingsType) => void;
  activeBranch?: BranchId;
  onBranchChange?: (branch: BranchId) => void;
  yearDataList: YearData[];
  onYearDataChange: (value: YearData[] | ((previous: YearData[]) => YearData[])) => void;
  trashItems?: TrashRecordItem[];
  onTrashChange?: (value: TrashRecordItem[] | ((previous: TrashRecordItem[]) => TrashRecordItem[])) => void;
  onCommitYearAndTrash?: (updater: (prev: YearAndTrashState) => YearAndTrashState) => void;
  onOpenTrash?: () => void;
  onShowTutorial?: () => void;
  onStartLiveTour?: () => void;
  remoteAccount: RemoteAccountDetails;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onManualSync: () => Promise<void>;
  onManualRefresh?: () => Promise<void>;
  onBack?: () => void;

  onSetSentReminders?: (value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[])) => void;
}

export interface RemoteAccountDetails {
  isConfigured: boolean;
  authStatus: SharedAuthStatus;
  authEmail?: string;
  authDisplayName?: string;
  authErrorMessage?: string | null;
  syncStatus: SyncStatus;
  syncStatusLabel: string;
  lastSyncedAt: Date | null;
  storageBytes?: number;
  totalRecords?: number;
  storageMode?: CloudStorageMode;
}






const Settings: React.FC<SettingsProps> = ({
  settings,
  onUpdateSettings,
  activeBranch = 'jamkandorna',
  onBranchChange,
  yearDataList,
  onYearDataChange,
  trashItems = [],
  onTrashChange,
  onCommitYearAndTrash,
  onOpenTrash,
  onShowTutorial,
  onStartLiveTour,
  remoteAccount,
  onSignIn,
  onSignOut,
  onManualSync,
  onManualRefresh,
  onSetSentReminders,
}) => {
  const isDesktop = useDesktopLayout();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const appVersion = __APP_VERSION__;
  const [yearInput, setYearInput] = useState('');
  const [insuranceCompanyInput, setInsuranceCompanyInput] = useState('');
  const [accountAction, setAccountAction] = useState<'idle' | 'sign-in' | 'sign-out' | 'refresh' | 'sync'>('idle');
  const accountActionInFlight = useRef(false);
  const [accountActionError, setAccountActionError] = useState<string | null>(null);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [hasOpenedExportModal, setHasOpenedExportModal] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [hasOpenedUpdateModal, setHasOpenedUpdateModal] = useState(false);

  useEffect(() => {
    if (isExportModalOpen && !hasOpenedExportModal) {
      setHasOpenedExportModal(true);
    }
  }, [isExportModalOpen, hasOpenedExportModal]);

  useEffect(() => {
    if (isUpdateModalOpen && !hasOpenedUpdateModal) {
      setHasOpenedUpdateModal(true);
    }
  }, [isUpdateModalOpen, hasOpenedUpdateModal]);

  const handleManualCheckUpdates = async () => {
    if (checkingUpdates) return;
    setCheckingUpdates(true);
    try {
      const res = await checkForAppUpdate({ force: true });
      if (res.hasUpdate) {
        setUpdateInfo(res);
        setIsUpdateModalOpen(true);
      } else if (res.error) {
        showAlert(
          'Check Failed',
          `Could not connect to GitHub releases (${res.error}). Please check your internet connection and try again.`
        );
      } else {
        showAlert(
          'Up to Date',
          `Shreenath Auto v${res.currentVersion} is the latest version available.`
        );
      }
    } catch (err: unknown) {
      console.warn('Manual update check failed:', err);
      showAlert(
        'Check Failed',
        'Could not connect to GitHub releases. Please check your internet connection.'
      );
    } finally {
      setCheckingUpdates(false);
    }
  };

  const [dialog, setDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: 'alert' | 'confirm';
    onConfirm?: () => void;
    confirmText?: string;
    cancelText?: string;
    destructive?: boolean;
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'alert',
  });

  const showAlert = (title: string, message: string) => {
    setDialog({
      isOpen: true,
      title,
      message,
      type: 'alert',
    });
  };

  const handleExportPDF = () => {
    setIsExportModalOpen(true);
  };

  const showConfirm = (
    title: string,
    message: string,
    onConfirm: () => void,
    options?: { confirmText?: string; cancelText?: string; destructive?: boolean },
  ) => {
    setDialog({
      isOpen: true,
      title,
      message,
      type: 'confirm',
      onConfirm,
      confirmText: options?.confirmText ?? 'Confirm',
      cancelText: options?.cancelText ?? 'Cancel',
      destructive: options?.destructive,
    });
  };

  const closeDialog = () => {
    setDialog((prev) => ({ ...prev, isOpen: false }));
  };

  const activeYear = settings.activeYear ?? '';
  const insuranceCompanies = useMemo(
    () => (settings.insuranceCompanies ?? []).map((company) => company.trim()).filter(Boolean),
    [settings.insuranceCompanies],
  );

  const sortedYears = useMemo(() => [...yearDataList].sort((a, b) => b.year.localeCompare(a.year)), [yearDataList]);

  const suggestedYear = new Date().getFullYear().toString();
  const canAddYear = yearInput.length === 4;

  const buildFullBackupPayload = () => {
    return buildFullAppBackup(activeBranch, settings, yearDataList, trashItems);
  };

  const downloadJson = (filename: string, data: unknown) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const isNativePlatform = Capacitor?.isNativePlatform?.() ?? false;

  const ensureExternalDirectory = async (path: string) => {
    try {
      await Filesystem.mkdir({
        directory: Directory.ExternalStorage,
        path,
        recursive: true,
      });
    } catch (error: unknown) {
      if (error instanceof Error) {
        const message = error.message?.toLowerCase?.() ?? '';
        if (message.includes('exist')) {
          return;
        }
      }
      throw error;
    }
  };

  const scanSharedFile = async (path: string, mimeType: string) => {
    const plugin = Filesystem as typeof Filesystem & {
      scanFile?: (options: { path?: string; directory?: Directory; uri?: string; mimeType?: string }) => Promise<void>;
    };

    if (typeof plugin.scanFile !== 'function') {
      return;
    }

    try {
      await plugin.scanFile({
        directory: Directory.ExternalStorage,
        path,
        mimeType,
      });
    } catch (error) {
      console.warn('Failed to trigger media scan', error);
    }
  };

  const saveBackupToNativeStorage = async (json: string): Promise<{ uri: string; fileName: string } | null> => {
    try {
      await ensureExternalDirectory(SHARED_BACKUP_SUBFOLDER);
      const fileName = `shreenath-auto-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      const relativePath = `${SHARED_BACKUP_SUBFOLDER}/${fileName}`;
      await Filesystem.writeFile({
        directory: Directory.ExternalStorage,
        path: relativePath,
        data: json,
        encoding: Encoding.UTF8,
        recursive: true,
      });

      let resolvedUri = `${Directory.ExternalStorage}:${relativePath}`;
      try {
        const result = await Filesystem.getUri({
          directory: Directory.ExternalStorage,
          path: relativePath,
        });
        if (result?.uri) {
          resolvedUri = result.uri;
        }
      } catch (resolveError) {
        console.warn('Failed to resolve backup file URI', resolveError);
      }

      await scanSharedFile(relativePath, 'application/json');
      return { uri: resolvedUri, fileName };
    } catch (error) {
      console.error('Failed to save backup to shared storage', error);
      return null;
    }
  };

  const saveBackupToFileSystem = async (json: string): Promise<'saved' | 'cancelled' | 'error'> => {
    if (!('showSaveFilePicker' in window)) {
      return 'error';
    }

    try {
      // @ts-ignore showSaveFilePicker is still experimental in TypeScript DOM lib
      const fileHandle = await window.showSaveFilePicker({
        suggestedName: `shreenath-auto-backup-${new Date().toISOString().slice(0, 10)}.json`,
        types: [
          {
            description: 'Shreenath Auto Backup',
            accept: {
              'application/json': ['.json'],
            },
          },
        ],
      });

      const writable = await fileHandle.createWritable();
      await writable.write(json);
      await writable.close();
      return 'saved';
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'cancelled';
      }
      return 'error';
    }
  };

  const backupData = async () => {
    const payload = buildFullBackupPayload();
    const json = JSON.stringify(payload, null, 2);

    // 1. Electron Desktop mode: Prompt user for location/folder every single time
    if (typeof window !== 'undefined' && window.electronAPI?.backup?.promptSaveManual) {
      try {
        const res = await window.electronAPI.backup.promptSaveManual(json);
        if (res.canceled) return;
        if (res.success) {
          showAlert('Backup Saved', `Backup saved successfully!\nFile: ${res.fileName}\nLocation: ${res.filePath}`);
          return;
        }
      } catch (err) {
        console.error('[Settings] Electron backup error:', err);
        showAlert('Error', 'Failed to save backup file.');
        return;
      }
    }

    // 2. Native Mobile (Capacitor): Save to shared storage / downloads
    if (isNativePlatform) {
      const granted = await requestStoragePermission();
      if (!granted) {
        showAlert('Permission Required', 'Allow storage access to save the backup in shared storage.');
        return;
      }

      const result = await saveBackupToNativeStorage(json);
      if (result) {
        const lines = [`Backup saved to ${SHARED_DOWNLOAD_FOLDER_LABEL}/Backup.`, `File: ${result.fileName}`];
        showAlert('Success', lines.join('\n'));
      } else {
        showAlert('Error', 'Failed to save backup to shared storage. Please try again.');
      }
      return;
    }

    // 3. Web browser: showSaveFilePicker (prompts user for location/folder)
    let status: 'saved' | 'cancelled' | 'error' = 'error';
    if ('showSaveFilePicker' in window) {
      status = await saveBackupToFileSystem(json);
      if (status === 'saved') {
        showAlert('Success', 'Backup completed successfully.');
        return;
      }
      if (status === 'cancelled') {
        return;
      }
    }

    const todayStr = new Date().toLocaleDateString('en-CA');
    downloadJson(`shreenath-auto-backup-${todayStr}.json`, payload);
    showAlert('Success', 'Backup completed successfully.');
  };

  const executeRestore = async (payload: unknown) => {
    try {
      const result = await restoreFullAppBackup(payload, {
        activeBranch,
        currentSettings: settings,
        onUpdateSettings,
        onYearDataChange,
        onTrashChange,
        onSetSentReminders,
      });
      showAlert('Data Restored', result.summary || 'Data restored successfully.');
    } catch (err: any) {
      console.error('[Settings] Restore error:', err);
      showAlert('Restore Error', err?.message || 'Failed to restore data. Please select a valid backup file.');
    }
  };

  const importFromFile = async (file: File) => {
    const text = await file.text();
    const payload = JSON.parse(text);
    await executeRestore(payload);
  };

  const restoreData = async () => {
    // 1. Electron Desktop mode: Prompt user with Open File dialog pointing to Documents/Shreenath Auto
    if (typeof window !== 'undefined' && window.electronAPI?.backup?.promptRestore) {
      try {
        const res = await window.electronAPI.backup.promptRestore();
        if (res.canceled || !res.json) return;
        const parsed = JSON.parse(res.json);
        await executeRestore(parsed);
        return;
      } catch (err: any) {
        console.error('[Settings] Desktop restore error:', err);
        showAlert('Restore Error', err?.message || 'Failed to restore data. Please select a valid backup file.');
        return;
      }
    }

    // 2. Web browser: showOpenFilePicker
    if ('showOpenFilePicker' in window) {
      try {
        // @ts-ignore showOpenFilePicker is experimental in TypeScript DOM lib
        const [handle] = await window.showOpenFilePicker({
          types: [
            {
              description: 'Shreenath Auto Backup',
              accept: {
                'application/json': ['.json'],
              },
            },
          ],
        });
        const file = await handle.getFile();
        await importFromFile(file);
        return;
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
      }
    }

    // 3. Fallback file input (mobile layout & standard file input)
    fileInputRef.current?.click();
  };

  const handleFileInputChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      await importFromFile(file);
    } catch (error) {
      showAlert('Error', 'Failed to restore data. Please select a valid backup file.');
    } finally {
      event.target.value = '';
    }
  };

  const handleThemeChange = (theme: SettingsType['theme']) => {
    if (theme === settings.theme) {
      return;
    }

    onUpdateSettings({
      ...settings,
      theme,
    });
  };

  const addTestingRecords = async () => {
    const { appendTestingRecords, TESTING_YEAR } = await import('../data/notificationFixtures');
    onYearDataChange((previous) => appendTestingRecords(previous));
    onUpdateSettings({ ...settings, activeYear: TESTING_YEAR });
    showAlert(
      'Test records saved',
      'Testing 2026 contains 24 test records per category. They use normal saving and sync. Existing records are kept, and importing again will not duplicate these records. Test records follow your automatic reminder settings.',
    );
  };

  const runAccountAction = async (action: 'sign-in' | 'sign-out' | 'refresh' | 'sync', task: () => Promise<void>) => {
    if (!remoteAccount.isConfigured || accountActionInFlight.current) {
      return;
    }
    accountActionInFlight.current = true;
    setAccountAction(action);
    setAccountActionError(null);
    const startedAt = Date.now();
    try {
      await task();
      if (action === 'refresh' || action === 'sync') {
        const remaining = 420 - (Date.now() - startedAt);
        if (remaining > 0) {
          await new Promise((resolve) => window.setTimeout(resolve, remaining));
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Something went wrong. Please try again.';
      setAccountActionError(message);
    } finally {
      accountActionInFlight.current = false;
      setAccountAction('idle');
    }
  };

  const handleAccountSignIn = () => runAccountAction('sign-in', onSignIn);
  const handleAccountSignOut = () => {
    showConfirm(
      'Sign out',
      'Are you sure you want to sign out from your account? Your records will remain saved on this device.',
      () => {
        runAccountAction('sign-out', onSignOut);
      },
      { confirmText: 'Sign out', cancelText: 'Cancel', destructive: true },
    );
  };
  const handleManualSync = () => runAccountAction('sync', onManualSync);
  const handleManualRefresh = () => runAccountAction('refresh', onManualRefresh ?? onManualSync);

  const accountErrorMessage = accountActionError ?? remoteAccount.authErrorMessage ?? null;


  const handleAddInsuranceCompany = () => {
    const trimmed = insuranceCompanyInput.trim();
    if (!trimmed) {
      showAlert('Invalid Input', 'Enter an insurance company name to add.');
      return;
    }

    const exists = insuranceCompanies.some((company) => company.toLowerCase() === trimmed.toLowerCase());

    if (exists) {
      showAlert('Duplicate Entry', 'This insurance company is already in your list.');
      return;
    }

    const nextCompanies = [...(settings.insuranceCompanies ?? []), trimmed];
    onUpdateSettings({
      ...settings,
      insuranceCompanies: nextCompanies,
    });
    setInsuranceCompanyInput('');
  };

  const handleRemoveInsuranceCompany = (company: string) => {
    showConfirm(
      'Remove Company',
      `Remove ${company} from your list?`,
      () => {
        const nextCompanies = (settings.insuranceCompanies ?? []).filter(
          (existing) => existing.toLowerCase() !== company.toLowerCase(),
        );
        onUpdateSettings({
          ...settings,
          insuranceCompanies: nextCompanies,
        });
      },
      { confirmText: 'Remove', cancelText: 'Cancel', destructive: true },
    );
  };

  const handleInsuranceCompanyInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleAddInsuranceCompany();
    }
  };

  const handleActiveYearChange = (year: string) => {
    if (settings.activeYear === year) {
      return;
    }

    onUpdateSettings({
      ...settings,
      activeYear: year,
    });
  };

  const handleYearInputChange = (value: string) => {
    const numericValue = value.replace(/\D/g, '').slice(0, 4);
    setYearInput(numericValue);
  };

  const handleAddYear = () => {
    const trimmedYear = yearInput.trim();
    if (trimmedYear.length !== 4) {
      showAlert('Invalid Year', 'Enter a 4-digit year to add.');
      return;
    }

    if (yearDataList.some((item) => item.year === trimmedYear)) {
      showAlert('Duplicate Year', 'That year already exists.');
      return;
    }

    let added = false;
    onYearDataChange((prev) => {
      if (prev.some((item) => item.year === trimmedYear)) {
        return prev;
      }
      added = true;
      return [...prev, { year: trimmedYear, records: [] }].sort((a, b) => b.year.localeCompare(a.year));
    });
    if (added) {
      onUpdateSettings({
        ...settings,
        activeYear: trimmedYear,
      });
    }
    setYearInput('');
  };

  const handleDeleteYear = (year: string) => {
    const targetYear = yearDataList.find((item) => item.year === year);
    if (!targetYear) {
      return;
    }

    const recordCount = targetYear.records.length;
    const confirmMessage =
      recordCount > 0
        ? `Delete ${year} and move its ${recordCount} record(s) to Recently Deleted (30-day undo)?`
        : `Delete ${year}?`;

    showConfirm(
      'Delete Year',
      confirmMessage,
      () => {
        const trashedFromYear = createTrashItemsForYear(targetYear);
        let nextFallback = '';

        if (onCommitYearAndTrash) {
          onCommitYearAndTrash((prev) => {
            const nextYears = prev.years.filter((item) => item.year !== year);
            nextFallback = nextYears[0]?.year ?? '';
            return {
              years: nextYears,
              trash: trashedFromYear.length > 0 ? [...trashedFromYear, ...prev.trash] : prev.trash,
            };
          });
        } else {
          onYearDataChange((prev) => {
            const nextList = prev.filter((item) => item.year !== year);
            nextFallback = nextList[0]?.year ?? '';
            return nextList;
          });
        }

        if ((settings.activeYear ?? '') === year) {
          onUpdateSettings({
            ...settings,
            activeYear: nextFallback,
          });
        }
      },
      { confirmText: 'Delete', cancelText: 'Cancel', destructive: true },
    );
  };

  const clearDispatchHistory = () =>
    showConfirm(
      'Clear History',
      "Are you sure you want to clear all WhatsApp sent/failed history logs? This will reset today's dashboard stats.",
      () => {
        if (onSetSentReminders) onSetSentReminders([]);
        else localStorage.setItem('sentReminderHistory', JSON.stringify([]));
        showAlert('Cleared', 'WhatsApp dispatch logs cleared successfully.');
      },
      { confirmText: 'Clear', cancelText: 'Cancel', destructive: true },
    );

  const handleToggleAutoApproveRenewals = (value: boolean) => {
    onUpdateSettings({
      ...settings,
      autoApproveRenewals: value,
    });
  };

  const handleToggleOpenwaSafeDelay = (value: boolean) => {
    onUpdateSettings({
      ...settings,
      openwaSafeDelay: value,
    });
  };

  const handleSaveTemplatesAndSignatures = (
    nextTemplates: MessageTemplate,
    nextBranchSignatures: BranchSignatureMap,
  ) => {
    onUpdateSettings({
      ...settings,
      messageTemplates: nextTemplates,
      branchSignatures: nextBranchSignatures,
    });
  };

  const handleChangeLeadDays = (days: number) => {
    onUpdateSettings({
      ...settings,
      notificationLeadDays: days,
    });
  };

  const handleChangeStartupPage = (page: StartupPage) => {
    onUpdateSettings({
      ...settings,
      startupPage: page,
    });
  };

  const handleChangeDefaultCategory = (category: RecordType) => {
    onUpdateSettings({
      ...settings,
      defaultCategory: category,
    });
  };

  const handleChangeSidebarDefault = (mode: SidebarDefaultMode) => {
    onUpdateSettings({
      ...settings,
      desktopSidebarDefault: mode,
    });
  };

  const handleChangeTextScale = (scale: TextScaleMode) => {
    onUpdateSettings({
      ...settings,
      textScale: scale,
    });
  };

  const handleChangeAutoBackup = (partial: Partial<AutoBackupConfig>) => {
    onUpdateSettings({
      ...settings,
      autoBackup: {
        folderPath: '',
        hour: 17,
        minute: 0,
        retentionDays: 7,
        ...settings.autoBackup,
        ...partial,
      },
    });
  };

  const handleSelectAutoBackupFolder = async () => {
    const selectFn = window.electronAPI?.backup?.selectAutoFolder;
    if (!selectFn) return;
    try {
      const result = await selectFn();
      if (!result?.canceled && result?.folderPath) {
        handleChangeAutoBackup({ folderPath: result.folderPath });
      }
    } catch (err) {
      console.warn('[Settings] Could not pick auto-backup folder:', err);
    }
  };

  const handleResetAutoBackupFolder = () => {
    handleChangeAutoBackup({ folderPath: '' });
  };

  return (
    <>
      <Suspense fallback={<WorkspaceLoader />}>
        {isDesktop ? (
          <SettingsView
          theme={settings.theme}
          onTheme={handleThemeChange}
          activeBranch={activeBranch}
          onBranchChange={onBranchChange}
          account={
            <>
              <AccountSync
                account={remoteAccount}
                action={accountAction}
                error={accountErrorMessage}
                onSignIn={handleAccountSignIn}
                onSignOut={handleAccountSignOut}
                onSync={handleManualSync}
                onRefresh={handleManualRefresh}
              />
              <MobileNotificationPermission inline />
            </>
          }
          fileInput={<input ref={fileInputRef} type="file" accept="application/json,.json" hidden onChange={handleFileInputChange} />}
          years={sortedYears}
          activeYear={activeYear}
          yearInput={yearInput}
          suggestedYear={suggestedYear}
          canAddYear={canAddYear}
          onYearInput={handleYearInputChange}
          onAddYear={handleAddYear}
          onSelectYear={handleActiveYearChange}
          onDeleteYear={handleDeleteYear}
          companies={insuranceCompanies}
          companyInput={insuranceCompanyInput}
          onCompanyInput={setInsuranceCompanyInput}
          onCompanyKey={handleInsuranceCompanyInputKeyDown}
          onAddCompany={handleAddInsuranceCompany}
          onRemoveCompany={handleRemoveInsuranceCompany}
          onTutorial={onShowTutorial}
          onTour={onStartLiveTour}
          onBackup={backupData}
          onRestore={restoreData}
          onExport={handleExportPDF}
          trashCount={trashItems.length}
          onOpenTrash={onOpenTrash}
          onClearHistory={clearDispatchHistory}
          onAddTestingRecords={import.meta.env.DEV ? addTestingRecords : undefined}
          testingRecordsDisabled={
            remoteAccount.isConfigured &&
            (remoteAccount.syncStatus === 'connecting' || remoteAccount.syncStatus === 'syncing')
          }
          autoApproveRenewals={settings.autoApproveRenewals ?? true}
          onToggleAutoApproveRenewals={handleToggleAutoApproveRenewals}
          openwaSafeDelay={settings.openwaSafeDelay ?? true}
          onToggleOpenwaSafeDelay={handleToggleOpenwaSafeDelay}
          messageTemplates={{ ...DEFAULT_TEMPLATES, ...settings.messageTemplates }}
          branchSignatures={settings.branchSignatures}
          onSaveTemplates={handleSaveTemplatesAndSignatures}
          onRequestConfirm={showConfirm}
          onShowAlert={showAlert}
          notificationLeadDays={settings.notificationLeadDays ?? 7}
          onChangeNotificationLeadDays={handleChangeLeadDays}
          startupPage={settings.startupPage ?? 'record'}
          onChangeStartupPage={handleChangeStartupPage}
          defaultCategory={settings.defaultCategory ?? 'insurance'}
          onChangeDefaultCategory={handleChangeDefaultCategory}
          desktopSidebarDefault={settings.desktopSidebarDefault ?? 'expanded'}
          onChangeDesktopSidebarDefault={handleChangeSidebarDefault}
          textScale={settings.textScale ?? 'default'}
          onChangeTextScale={handleChangeTextScale}
          autoBackup={settings.autoBackup}
          onChangeAutoBackup={handleChangeAutoBackup}
          onSelectAutoBackupFolder={handleSelectAutoBackupFolder}
          onResetAutoBackupFolder={handleResetAutoBackupFolder}
          version={appVersion}
          checkingUpdates={checkingUpdates}
          onCheckForUpdates={handleManualCheckUpdates}
        />
      ) : (
        <MobileSettingsView
          theme={settings.theme}
          onTheme={handleThemeChange}
          activeBranch={activeBranch}
          onBranchChange={onBranchChange}
          account={remoteAccount}
          accountAction={accountAction}
          accountError={accountErrorMessage}
          onSignIn={handleAccountSignIn}
          onSignOut={handleAccountSignOut}
          onSync={handleManualSync}
          onRefresh={handleManualRefresh}
          fileInput={<input ref={fileInputRef} type="file" accept="application/json,.json" hidden onChange={handleFileInputChange} />}
          years={sortedYears}
          activeYear={activeYear}
          yearInput={yearInput}
          suggestedYear={suggestedYear}
          canAddYear={canAddYear}
          onYearInput={handleYearInputChange}
          onAddYear={handleAddYear}
          onSelectYear={handleActiveYearChange}
          onDeleteYear={handleDeleteYear}
          companies={insuranceCompanies}
          companyInput={insuranceCompanyInput}
          onCompanyInput={setInsuranceCompanyInput}
          onCompanyKey={handleInsuranceCompanyInputKeyDown}
          onAddCompany={handleAddInsuranceCompany}
          onRemoveCompany={handleRemoveInsuranceCompany}
          onTutorial={onShowTutorial}
          onTour={onStartLiveTour}
          onBackup={backupData}
          onRestore={restoreData}
          onExport={handleExportPDF}
          trashCount={trashItems.length}
          onOpenTrash={onOpenTrash}
          onClearHistory={clearDispatchHistory}
          onAddTestingRecords={import.meta.env.DEV ? addTestingRecords : undefined}
          testingRecordsDisabled={
            remoteAccount.isConfigured &&
            (remoteAccount.syncStatus === 'connecting' || remoteAccount.syncStatus === 'syncing')
          }
          autoApproveRenewals={settings.autoApproveRenewals ?? true}
          onToggleAutoApproveRenewals={handleToggleAutoApproveRenewals}
          messageTemplates={{ ...DEFAULT_TEMPLATES, ...settings.messageTemplates }}
          branchSignatures={settings.branchSignatures}
          onSaveTemplates={handleSaveTemplatesAndSignatures}
          onRequestConfirm={showConfirm}
          onShowAlert={showAlert}
          notificationLeadDays={settings.notificationLeadDays ?? 7}
          onChangeNotificationLeadDays={handleChangeLeadDays}
          startupPage={settings.startupPage ?? 'record'}
          onChangeStartupPage={handleChangeStartupPage}
          defaultCategory={settings.defaultCategory ?? 'insurance'}
          onChangeDefaultCategory={handleChangeDefaultCategory}
          textScale={settings.textScale ?? 'default'}
          onChangeTextScale={handleChangeTextScale}
          version={appVersion}
          checkingUpdates={checkingUpdates}
          onCheckForUpdates={handleManualCheckUpdates}
        />
        )}
      </Suspense>

      <IOSDialog
        isOpen={dialog.isOpen}
        onClose={closeDialog}
        onConfirm={dialog.onConfirm}
        title={dialog.title}
        message={dialog.message}
        type={dialog.type}
        confirmText={dialog.confirmText}
        cancelText={dialog.cancelText}
        destructive={dialog.destructive}
      />

      {(hasOpenedExportModal || isExportModalOpen) && (
        <Suspense fallback={null}>
          <ExportPdfModal
            isOpen={isExportModalOpen}
            onClose={() => setIsExportModalOpen(false)}
            yearDataList={yearDataList}
            activeYear={settings.activeYear}
            activeBranch={activeBranch}
            onSuccessMessage={(msg) => showAlert('Export Complete', msg)}
          />
        </Suspense>
      )}

      {(hasOpenedUpdateModal || isUpdateModalOpen) && (
        <Suspense fallback={null}>
          <UpdateModal
            isOpen={isUpdateModalOpen}
            updateInfo={updateInfo}
            onClose={() => setIsUpdateModalOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
};

export default memo(Settings);
