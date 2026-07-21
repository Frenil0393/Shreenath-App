import React, { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, Sparkles } from "lucide-react";
import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Settings as SettingsType, YearData, SentReminderEntry } from "../types";
import IOSDialog from "./IosDialog";
import { requestStoragePermission } from "../utils/permissions";
import {
  SHARED_BACKUP_SUBFOLDER,
  SHARED_DOWNLOAD_FOLDER_LABEL,
  exportClientRecords,
} from "../utils/exportRecords";
import type { SyncStatus } from "../hooks/useYearDataSync";
import type { SharedAuthStatus } from "../hooks/useSharedAuth";


interface SettingsProps {
  settings: SettingsType;
  onUpdateSettings: (settings: SettingsType) => void;
  yearDataList: YearData[];
  onYearDataChange: (value: YearData[]) => void;
  onShowTutorial?: () => void;
  onStartLiveTour?: () => void;
  remoteAccount: RemoteAccountDetails;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onManualSync: () => Promise<void>;
  onManualRefresh?: () => Promise<void>;
  onBack?: () => void;

  onSetSentReminders?: (
    value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[]),
  ) => void;
}

interface RemoteAccountDetails {
  isConfigured: boolean;
  authStatus: SharedAuthStatus;
  authEmail?: string;
  authDisplayName?: string;
  authErrorMessage?: string | null;
  syncStatus: SyncStatus;
  syncStatusLabel: string;
  lastSyncedAt: Date | null;
}

const SunIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="5" />
    <line x1="12" y1="1" x2="12" y2="3" />
    <line x1="12" y1="21" x2="12" y2="23" />
    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
    <line x1="1" y1="12" x2="3" y2="12" />
    <line x1="21" y1="12" x2="23" y2="12" />
    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
  </svg>
);

const SyncStatusIcon: React.FC<{ status: SyncStatus }> = ({ status }) => {
  let dotClass = "bg-ios-gray-400 dark:bg-white/50";

  if (status === "online") {
    dotClass = "bg-ios-blue";
  } else if (status === "syncing" || status === "connecting") {
    dotClass = "bg-ios-blue/70";
  } else if (status === "error") {
    dotClass = "bg-ios-red";
  }

  return (
    <span className={`inline-flex h-2.5 w-2.5 rounded-full ${dotClass}`} />
  );
};

const AccountIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M5.121 17.804A9 9 0 1118.9 6.197 9 9 0 015.12 17.804z"
    />
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M15.232 18.021A6 6 0 009 18.021M12 12a3 3 0 100-6 3 3 0 000 6z"
    />
  </svg>
);

const MoonIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  </svg>
);

const MonitorIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
    <line x1="8" y1="21" x2="16" y2="21" />
    <line x1="12" y1="17" x2="12" y2="21" />
  </svg>
);

const CheckIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="3"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const Settings: React.FC<SettingsProps> = ({
  settings,
  onUpdateSettings,
  yearDataList,
  onYearDataChange,
  onShowTutorial,
  onStartLiveTour,
  remoteAccount,
  onSignIn,
  onSignOut,
  onManualSync,
  onManualRefresh,
  onBack,
  onSetSentReminders,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const appVersion = (import.meta as any)?.env?.VITE_APP_VERSION ?? "4.0.0";
  const [yearInput, setYearInput] = useState("");
  const [insuranceCompanyInput, setInsuranceCompanyInput] = useState("");
  const [accountAction, setAccountAction] = useState<
    "idle" | "sign-in" | "sign-out" | "refresh" | "sync"
  >("idle");
  const [accountActionError, setAccountActionError] = useState<string | null>(
    null
  );

  const [dialog, setDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type: "alert" | "confirm";
    onConfirm?: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    type: "alert",
  });

  const showAlert = (title: string, message: string) => {
    setDialog({
      isOpen: true,
      title,
      message,
      type: "alert",
    });
  };

  const triggerBlobDownload = (blobUrl: string, fileName: string) => {
    if (typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => {
      URL.revokeObjectURL(blobUrl);
    }, 4000);
  };

  const handleExportPDF = async () => {
    try {
      const activeYear = settings.activeYear || (yearDataList[0]?.year) || "All";
      const yearData = yearDataList.find(yd => yd.year === activeYear);
      const recordsToExport = yearData ? yearData.records : yearDataList.flatMap(yd => yd.records);

      if (!recordsToExport.length) {
        showAlert("No Records", `No records found to export for year ${activeYear}.`);
        return;
      }

      const exportResult = await exportClientRecords({
        records: recordsToExport,
        tabs: ['insurance', 'puc', 'fitness', 'registration', 'pending'],
        yearLabel: activeYear,
        includeJsonBackup: false,
      });

      if (!exportResult) {
        showAlert("Export Failed", "There was an error exporting your records.");
        return;
      }

      if (exportResult.pdfBlobUrl) {
        triggerBlobDownload(exportResult.pdfBlobUrl, exportResult.pdfFileName);
        showAlert("Success", `PDF report exported successfully for year ${activeYear}.`);
      }
    } catch (error) {
      console.error('PDF Export failed:', error);
      showAlert("Export Failed", "There was an error exporting your records.");
    }
  };

  const showConfirm = (
    title: string,
    message: string,
    onConfirm: () => void
  ) => {
    setDialog({ isOpen: true, title, message, type: "confirm", onConfirm });
  };

  const closeDialog = () => {
    setDialog((prev) => ({ ...prev, isOpen: false }));
  };



  const activeYear = settings.activeYear ?? "";
  const insuranceCompanies = useMemo(
    () =>
      (settings.insuranceCompanies ?? [])
        .map((company) => company.trim())
        .filter(Boolean),
    [settings.insuranceCompanies]
  );
  const canAddInsuranceCompany = insuranceCompanyInput.trim().length > 0;

  const sortedYears = useMemo(
    () => [...yearDataList].sort((a, b) => b.year.localeCompare(a.year)),
    [yearDataList]
  );

  const suggestedYear = new Date().getFullYear().toString();
  const canAddYear = yearInput.length === 4;

  const buildBackupPayload = () => ({
    version: "shreenath-plus-backup-v1",
    exportedAt: new Date().toISOString(),
    settings,
    clientYearData: yearDataList,
  });

  // include additional persisted app state (ledger, sent reminders, pending removals)
  const buildFullBackupPayload = () => {
    const base = buildBackupPayload();
    let sentReminderHistory: SentReminderEntry[] | null = null;
    let pendingNotificationRemovals: unknown = null;

    try {
      if (typeof window !== 'undefined') {
        const rawReminders = window.localStorage.getItem('sentReminderHistory');
        if (rawReminders) sentReminderHistory = JSON.parse(rawReminders);

        const rawPending = window.localStorage.getItem('pendingNotificationRemovals');
        if (rawPending) pendingNotificationRemovals = JSON.parse(rawPending);
      }
    } catch (e) {
      console.warn('Failed to read additional backup items from localStorage', e);
    }

    return {
      ...base,
      sentReminderHistory,
      pendingNotificationRemovals,
    };
  };

  const persistJsonToLocalStorage = (key: string, value: unknown) => {
    if (typeof window === 'undefined') {
      console.warn(`Cannot persist ${key}; window is undefined.`);
      return;
    }
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.warn(`Failed to persist ${key} to localStorage`, err);
    }
  };



  const downloadJson = (filename: string, data: unknown) => {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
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
        const message = error.message?.toLowerCase?.() ?? "";
        if (message.includes("exist")) {
          return;
        }
      }
      throw error;
    }
  };

  const scanSharedFile = async (path: string, mimeType: string) => {
    const plugin = Filesystem as typeof Filesystem & {
      scanFile?: (options: {
        path?: string;
        directory?: Directory;
        uri?: string;
        mimeType?: string;
      }) => Promise<void>;
    };

    if (typeof plugin.scanFile !== "function") {
      return;
    }

    try {
      await plugin.scanFile({
        directory: Directory.ExternalStorage,
        path,
        mimeType,
      });
    } catch (error) {
      console.warn("Failed to trigger media scan", error);
    }
  };

  const saveBackupToNativeStorage = async (
    json: string
  ): Promise<{ uri: string; fileName: string } | null> => {
    try {
      await ensureExternalDirectory(SHARED_BACKUP_SUBFOLDER);
      const fileName = `shreenath-plus-backup-${new Date()
        .toISOString()
        .replace(/[:.]/g, "-")}.json`;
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
        console.warn("Failed to resolve backup file URI", resolveError);
      }

      await scanSharedFile(relativePath, "application/json");
      return { uri: resolvedUri, fileName };
    } catch (error) {
      console.error("Failed to save backup to shared storage", error);
      return null;
    }
  };

  const saveBackupToFileSystem = async (
    json: string
  ): Promise<"saved" | "cancelled" | "error"> => {
    if (!("showSaveFilePicker" in window)) {
      return "error";
    }

    try {
      // @ts-ignore showSaveFilePicker is still experimental in TypeScript DOM lib
      const fileHandle = await window.showSaveFilePicker({
        suggestedName: `shreenath-plus-backup-${new Date()
          .toISOString()
          .slice(0, 10)}.json`,
        types: [
          {
            description: "Shreenath+ Backup",
            accept: {
              "application/json": [".json"],
            },
          },
        ],
      });

      const writable = await fileHandle.createWritable();
      await writable.write(json);
      await writable.close();
      return "saved";
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return "cancelled";
      }
      return "error";
    }
  };

  const backupData = async () => {
    const payload = buildFullBackupPayload();
    const json = JSON.stringify(payload, null, 2);

    if (isNativePlatform) {
      const granted = await requestStoragePermission();
      if (!granted) {
        showAlert(
          "Permission Required",
          "Allow storage access to save the backup in shared storage."
        );
        return;
      }

      const result = await saveBackupToNativeStorage(json);
      if (result) {
        const lines = [
          `Backup saved to ${SHARED_DOWNLOAD_FOLDER_LABEL}/Backup.`,
          `File: ${result.fileName}`,
        ];
        showAlert("Success", lines.join("\n"));
      } else {
        showAlert(
          "Error",
          "Failed to save backup to shared storage. Please try again."
        );
      }
      return;
    }

    let status: "saved" | "cancelled" | "error" = "error";
    if ("showSaveFilePicker" in window) {
      status = await saveBackupToFileSystem(json);
      if (status === "saved") {
        showAlert("Success", "Backup completed successfully.");
        return;
      }
      if (status === "cancelled") {
        return;
      }
    }

    downloadJson(`shreenath-plus-backup-${Date.now()}.json`, payload);
    showAlert("Success", "Backup completed successfully.");
  };

  const applyBackupPayload = (payload: unknown) => {
    if (!payload || typeof payload !== "object") {
      throw new Error("Invalid backup file");
    }

    const data = payload as {
      settings?: Partial<SettingsType>;
      messageTemplates?: SettingsType["messageTemplates"];
      clientYearData?: YearData[];
      sentReminderHistory?: SentReminderEntry[] | null;
      pendingNotificationRemovals?: unknown;
    };

    const mergedSettings: SettingsType = {
      ...settings,
      ...(data.settings ?? {}),
    };

    if (data.messageTemplates) {
      mergedSettings.messageTemplates = data.messageTemplates;
    }

    onUpdateSettings(mergedSettings);

    if (data.clientYearData) {
      onYearDataChange(data.clientYearData);
    }


    // restore sent reminders if present
    if (data.sentReminderHistory) {
      if (onSetSentReminders) {
        try {
          onSetSentReminders(data.sentReminderHistory);
        } catch (e) {
          console.warn('Failed to apply sent reminders via callback', e);
          persistJsonToLocalStorage('sentReminderHistory', data.sentReminderHistory);
        }
      } else {
        persistJsonToLocalStorage('sentReminderHistory', data.sentReminderHistory);
      }
    }

    // restore pending notification removals (best-effort)
    if (data.pendingNotificationRemovals) {
      persistJsonToLocalStorage('pendingNotificationRemovals', data.pendingNotificationRemovals);
    }
  };

  const importFromFile = async (file: File) => {
    const text = await file.text();
    const payload = JSON.parse(text);
    applyBackupPayload(payload);
    showAlert("Success", "Data restored successfully.");
  };

  const restoreData = async () => {
    if ("showOpenFilePicker" in window) {
      try {
        // @ts-ignore showOpenFilePicker is still experimental in TypeScript DOM lib
        const [handle] = await window.showOpenFilePicker({
          types: [
            {
              description: "Shreenath+ Backup",
              accept: {
                "application/json": [".json"],
              },
            },
          ],
        });
        const file = await handle.getFile();
        await importFromFile(file);
        return;
      } catch (error: unknown) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
      }
    }

    fileInputRef.current?.click();
  };

  const handleFileInputChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      await importFromFile(file);
    } catch (error) {
      showAlert(
        "Error",
        "Failed to restore data. Please select a valid backup file."
      );
    } finally {
      event.target.value = "";
    }
  };

  const handleThemeChange = (theme: SettingsType["theme"]) => {
    if (theme === settings.theme) {
      return;
    }

    onUpdateSettings({
      ...settings,
      theme,
    });
  };

  const runAccountAction = async (
    action: "sign-in" | "sign-out" | "refresh" | "sync",
    task: () => Promise<void>
  ) => {
    if (!remoteAccount.isConfigured || accountAction !== "idle") {
      return;
    }
    setAccountAction(action);
    setAccountActionError(null);
    try {
      await task();
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.";
      setAccountActionError(message);
    } finally {
      setAccountAction("idle");
    }
  };

  const handleAccountSignIn = () => runAccountAction("sign-in", onSignIn);
  const handleAccountSignOut = () => runAccountAction("sign-out", onSignOut);
  const handleManualSync = () => runAccountAction("sync", onManualSync);
  const handleManualRefresh = () =>
    runAccountAction("refresh", onManualRefresh ?? onManualSync);

  const accountErrorMessage =
    accountActionError ?? remoteAccount.authErrorMessage ?? null;
  const isAccountBusy = accountAction !== "idle";
  const isSignedIn = remoteAccount.authStatus === "signed-in";
  const authBadge = (() => {
    if (!remoteAccount.isConfigured) {
      return null;
    }
    let label = "Checking…";
    let badgeClass =
      "bg-ios-gray-200 text-ios-gray-600 dark:bg-white/15 dark:text-white/70";

    switch (remoteAccount.authStatus) {
      case "signed-in":
        label = "Signed in";
        // ensure strong blue capsule in both light and dark themes
        // use an explicit hex fallback for the text color so it appears in light mode
        badgeClass =
          "items-center rounded-full bg-ios-blue/15 px-3 py-1.5 text-[13px] font-semibold text-ios-blue";
        break;
      case "signed-out":
        // show signed-out as a red capsule so it's prominent like other red controls
        label = "Signed out";
        badgeClass = "bg-ios-red/10 text-ios-red";
        break;
      case "error":
        label = "Sign-in error";
        badgeClass = "bg-ios-red/15 text-ios-red";
        break;
      case "disabled":
        label = "Disabled";
        badgeClass =
          "bg-ios-gray-200 text-ios-gray-600 dark:bg-white/15 dark:text-white/70";
        break;
      default:
        label = "Checking…";
        badgeClass =
          "bg-ios-gray-200 text-ios-gray-600 dark:bg-white/15 dark:text-white/70";
    }

    return (
      <motion.span
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        // ensure the capsule stays on one line and keeps the same size/position
        className={`inline-flex items-center rounded-full px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap ${badgeClass}`}
      >
        {label}
      </motion.span>
    );
  })();

  const syncStatusDetails = useMemo(() => {
    if (!remoteAccount.isConfigured) {
      return [
        {
          id: "cloud",
          label: "Cloud sync",
          status: "offline" as SyncStatus,
          text: "Cloud sync is currently turned off.",
        },
      ];
    }

    const options: Intl.DateTimeFormatOptions = {
      hour12: true,
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    };

    const timestamp = remoteAccount.lastSyncedAt
      ? remoteAccount.lastSyncedAt.toLocaleString(undefined, options)
      : "Not synced yet";

    const text = remoteAccount.lastSyncedAt
      ? `${remoteAccount.syncStatusLabel} · Last synced ${timestamp}`
      : `${remoteAccount.syncStatusLabel} · ${timestamp}`;

    return [
      {
        id: "cloud",
        label: "Cloud sync",
        status: remoteAccount.syncStatus,
        text,
      },
    ];
  }, [remoteAccount]);

  const handleAddInsuranceCompany = () => {
    const trimmed = insuranceCompanyInput.trim();
    if (!trimmed) {
      showAlert("Invalid Input", "Enter an insurance company name to add.");
      return;
    }

    const exists = insuranceCompanies.some(
      (company) => company.toLowerCase() === trimmed.toLowerCase()
    );

    if (exists) {
      showAlert(
        "Duplicate Entry",
        "This insurance company is already in your list."
      );
      return;
    }

    const nextCompanies = [...(settings.insuranceCompanies ?? []), trimmed];
    onUpdateSettings({
      ...settings,
      insuranceCompanies: nextCompanies,
    });
    setInsuranceCompanyInput("");
  };

  const handleRemoveInsuranceCompany = (company: string) => {
    showConfirm("Remove Company", `Remove ${company} from your list?`, () => {
      const nextCompanies = (settings.insuranceCompanies ?? []).filter(
        (existing) => existing.toLowerCase() !== company.toLowerCase()
      );
      onUpdateSettings({
        ...settings,
        insuranceCompanies: nextCompanies,
      });
    });
  };

  const handleInsuranceCompanyInputKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (event.key === "Enter") {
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
    const numericValue = value.replace(/\D/g, "").slice(0, 4);
    setYearInput(numericValue);
  };

  const handleAddYear = () => {
    const trimmedYear = yearInput.trim();
    if (trimmedYear.length !== 4) {
      showAlert("Invalid Year", "Enter a 4-digit year to add.");
      return;
    }

    if (yearDataList.some((item) => item.year === trimmedYear)) {
      showAlert("Duplicate Year", "That year already exists.");
      return;
    }

    const nextList = [...yearDataList, { year: trimmedYear, records: [] }].sort(
      (a, b) => b.year.localeCompare(a.year)
    );
    onYearDataChange(nextList);
    onUpdateSettings({
      ...settings,
      activeYear: trimmedYear,
    });
    setYearInput("");
  };

  const handleDeleteYear = (year: string) => {
    const targetYear = yearDataList.find((item) => item.year === year);
    if (!targetYear) {
      return;
    }

    const recordCount = targetYear.records.length;
    const confirmMessage =
      recordCount > 0
        ? `Delete ${year} and all ${recordCount} record(s)?`
        : `Delete ${year}?`;

    showConfirm("Delete Year", confirmMessage, () => {
      const nextList = yearDataList.filter((item) => item.year !== year);
      onYearDataChange(nextList);

      if ((settings.activeYear ?? "") === year) {
        const fallbackYear = nextList[0]?.year ?? "";
        onUpdateSettings({
          ...settings,
          activeYear: fallbackYear,
        });
      }
    });
  };

  const renderThemeOption = (
    value: SettingsType["theme"],
    label: string,
    _description: string,
    icon: React.ReactNode
  ) => {
    const isActive = settings.theme === value;

    return (
      <motion.button
        key={value}
        onClick={() => handleThemeChange(value)}
        whileTap={{ scale: 0.95 }}
        whileHover={{ scale: 1.02 }}
        transition={{ type: "spring", stiffness: 400, damping: 25 }}
        className={`flex flex-col items-start rounded-[16px] border px-4 py-3.5 transition-all duration-300 ${
          isActive
            ? "border-ios-blue bg-ios-blue/10 text-ios-blue shadow-ios-md"
            : "border-black/8 bg-white/80 text-ios-gray-600 hover:border-ios-blue/30 hover:bg-ios-blue/5 dark:border-white/10 dark:bg-[#1d1d26]/90 dark:text-white/70 dark:hover:border-ios-blue/40"
        }`}
      >
        <div className="mb-1 flex items-center gap-2">
          {icon}
          <span className="text-[15px] font-semibold tracking-tight">
            {label}
          </span>
          {isActive && (
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="ml-auto"
            >
              <CheckIcon />
            </motion.div>
          )}
        </div>
      </motion.button>
    );
  };

  // end renderThemeOption

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="h-full overflow-y-auto no-scrollbar bg-white pb-40 ios-safe-bottom dark:bg-[#08080b]"
        style={{
          scrollBehavior: "smooth",
          WebkitOverflowScrolling: "touch",
          touchAction: "pan-y",
        }}
      >
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className="sticky top-0 z-10 border-b border-black/8 bg-white/85 backdrop-blur-2xl dark:border-white/8 dark:bg-[#04040a]/95"
        >
          <div className="px-4 py-2 sm:px-6 lg:px-10">
            <div className="flex w-full items-center gap-3 lg:mx-0">
              {onBack && (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  onClick={onBack}
                  aria-label="Back"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-black/12 bg-white text-[#0A84FF] shadow-ios-sm transition-colors dark:border-white/15 dark:bg-[#1b1b24]/90 dark:text-[#0A84FF] lg:hidden"
                >
                  <ChevronLeft className="h-5 w-5" />
                </motion.button>
              )}
              <h1 className="text-[28px] font-semibold tracking-tight text-ios-gray-900 dark:text-white lg:text-[36px] lg:mt-3">
                Settings
              </h1>
            </div>
          </div>
        </motion.div>

        <div className="px-4 pt-3 pb-8 lg:px-8 lg:pt-6">
          <div className="flex flex-col gap-5 lg:gap-6">
            <div className="space-y-5 lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)] lg:items-start lg:gap-6 lg:space-y-0">
              <div className="space-y-5 lg:space-y-6">
                <section className="ios-card space-y-4">
                  <div>
                    <h2 className="text-[20px] font-semibold text-ios-gray-900 dark:text-white">
                      Appearance
                    </h2>
                    <p className="mt-1 text-[15px] text-ios-gray-500 dark:text-ios-gray-400">
                      Choose your preferred theme
                    </p>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {renderThemeOption(
                      "light",
                      "Light",
                      "Bright and clear",
                      <SunIcon />
                    )}
                    {renderThemeOption(
                      "dark",
                      "Dark",
                      "Easy on the eyes",
                      <MoonIcon />
                    )}
                    {renderThemeOption(
                      "system",
                      "Auto",
                      "Matches device",
                      <MonitorIcon />
                    )}
                  </div>
                </section>

                <section className="ios-card space-y-4">
                  <div>
                    <h2 className="text-[20px] font-semibold text-ios-gray-900 dark:text-white">
                      Tutorial
                    </h2>
                    <p className="mt-1 text-[15px] text-ios-gray-500 dark:text-ios-gray-400">
                      Learn how to use the app
                    </p>
                  </div>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    onClick={() => onShowTutorial?.()}
                    className="ios-btn-primary w-full"
                  >
                    Show Tutorial
                  </motion.button>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    onClick={() => onStartLiveTour?.()}
                    className="flex w-full items-center justify-center gap-2 rounded-[16px] border border-ios-gray-200 bg-white px-4 py-3 text-[15px] font-semibold text-ios-gray-800 shadow-ios-sm transition-colors hover:border-ios-blue/50 hover:text-ios-blue dark:border-white/15 dark:bg-[#1b1b24] dark:text-white"
                  >
                    <Sparkles className="h-5 w-5" />
                    <span>View a live tour</span>
                  </motion.button>
                </section>

                <section className="ios-card space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-[20px] font-semibold text-ios-gray-900 dark:text-white">
                        Account & Sync
                      </h2>
                      <p className="mt-1 text-[15px] text-ios-gray-500 dark:text-ios-gray-400">
                        Sign in with Google to keep everyone updated automatically
                      </p>
                    </div>
                    {authBadge}
                  </div>

                  {!remoteAccount.isConfigured ? (
                    <div className="rounded-[16px] border border-dashed border-black/12 bg-white/60 px-4 py-4 text-[15px] text-ios-gray-600 dark:border-white/12 dark:bg-[#1b1b24]/75 dark:text-white/70">
                      <div className="mb-2 font-semibold">Cloud sync is disabled</div>
                      <p className="mb-3 text-[14px] text-ios-gray-500 dark:text-ios-gray-400">
                        To enable cloud sync add your Firebase credentials to your
                        environment file (for example{" "}
                        <code className="rounded px-1 py-0.5 bg-black/5">
                          .env.local
                        </code>
                        ), then rebuild and resync the native project.
                      </p>
                      <pre className="whitespace-pre-wrap rounded p-3 bg-black/5 text-[13px] dark:bg-white/5 mb-3 overflow-auto">
                        {`VITE_FIREBASE_API_KEY=your_api_key_here
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
VITE_FIREBASE_APP_ID=your_app_id
VITE_FIREBASE_SHARED_EMAIL=shared_account@example.com
VITE_FIREBASE_SHARED_PASSWORD=YourSharedPassword
`}
                      </pre>

                      <div className="flex gap-2">
                        <motion.button
                          whileTap={{ scale: 0.97 }}
                          onClick={async () => {
                            const snippet = `VITE_FIREBASE_API_KEY=your_api_key_here\nVITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com\nVITE_FIREBASE_PROJECT_ID=your_project_id\nVITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com\nVITE_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id\nVITE_FIREBASE_APP_ID=your_app_id\n\n# Optional: credentials for automatic shared-account sign-in\nVITE_FIREBASE_SHARED_EMAIL=shared_account@example.com\nVITE_FIREBASE_SHARED_PASSWORD=YourSharedPassword\n`;
                            try {
                              await navigator.clipboard.writeText(snippet);
                              showAlert(
                                "Copied",
                                "Environment snippet copied to clipboard. Paste it into your .env.local file."
                              );
                            } catch (err) {
                              showAlert(
                                "Copy failed",
                                "Unable to copy to clipboard. Open .env.example and add the variables manually."
                              );
                            }
                          }}
                          className="ios-btn-primary flex-1"
                        >
                          Copy env snippet
                        </motion.button>

                        <motion.button
                          whileTap={{ scale: 0.97 }}
                          onClick={() => {
                            showAlert(
                              "Enable Cloud Sync",
                              "1) Create a Firebase project and enable Firestore.\n2) Enable Email/Password sign-in under Authentication.\n3) Create a shared user account for your team (email + password).\n4) Copy the Firebase config values into your .env.local (use the snippet).\n5) Rebuild the web assets (npm run build), run `npx cap sync`, then rebuild the Android project (cd android && ./gradlew assembleDebug).\n6) Install the updated APK on devices.\n\nIf you need help creating the Firebase project I can give step-by-step instructions."
                            );
                          }}
                          className="ios-btn-secondary flex-1"
                        >
                          Show setup steps
                        </motion.button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-start gap-3 rounded-[16px] border border-black/8 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#2c2c2e]">
                        <div className="flex-shrink-0 text-ios-blue">
                          <AccountIcon />
                        </div>
                        <div className="flex-1">
                          <p className="text-[15px] font-semibold text-ios-gray-900 dark:text-white">
                            {isSignedIn
                              ? remoteAccount.authDisplayName ||
                                remoteAccount.authEmail ||
                                "Connected account"
                              : "No account linked yet"}
                          </p>
                          <p className="text-[13px] text-ios-gray-500 dark:text-ios-gray-400">
                            {isSignedIn
                              ? remoteAccount.authEmail ||
                                "Signed in and ready to sync across devices."
                              : "Sign in with the shared Google account to enable multi-device sync."}
                          </p>
                        </div>
                      </div>
                      <div className="w-full flex justify-center mt-3">
                        <div className="flex w-full max-w-[420px] flex-col gap-2">
                          {syncStatusDetails.map(detail => (
                            <div
                              key={detail.id}
                              className="inline-flex items-center rounded-full bg-ios-gray-100 px-3 py-1 text-[12px] font-medium text-ios-gray-600 dark:bg-white/10 dark:text-white/70 whitespace-nowrap"
                            >
                              <SyncStatusIcon status={detail.status} />
                              <span className="ml-2 truncate">
                                {detail.label}: {detail.text}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 w-full">
                        {isSignedIn ? (
                          <>
                            <motion.button
                              whileTap={{ scale: isAccountBusy ? 1 : 0.97 }}
                              onClick={handleManualRefresh}
                              disabled={isAccountBusy}
                              className={`ios-btn-primary flex-1 ${
                                isAccountBusy ? "cursor-not-allowed opacity-50" : ""
                              }`}
                            >
                              {accountAction === "refresh"
                                ? "Refreshing…"
                                : "Refresh"}
                            </motion.button>

                            <motion.button
                              whileTap={{ scale: isAccountBusy ? 1 : 0.97 }}
                              onClick={handleManualSync}
                              disabled={isAccountBusy}
                              className={`ios-btn-primary flex-1 ${
                                isAccountBusy ? "cursor-not-allowed opacity-50" : ""
                              }`}
                            >
                              {accountAction === "sync" ? "Syncing…" : "Manual Sync"}
                            </motion.button>
                            <motion.button
                              whileTap={{ scale: isAccountBusy ? 1 : 0.97 }}
                              onClick={handleAccountSignOut}
                              disabled={isAccountBusy}
                              className={`px-4 py-2.5 rounded-[16px] transition-transform duration-150 active:scale-95 flex-1 bg-ios-red text-white ${
                                isAccountBusy
                                  ? "cursor-not-allowed opacity-50"
                                  : "hover:opacity-95"
                              }`}
                            >
                              {accountAction === "sign-out"
                                ? "Signing out…"
                                : "Sign out"}
                            </motion.button>
                          </>
                        ) : (
                          <motion.button
                            whileTap={{ scale: isAccountBusy ? 1 : 0.97 }}
                            onClick={handleAccountSignIn}
                            disabled={isAccountBusy}
                            className={`ios-btn-primary flex-1 ${
                              isAccountBusy ? "cursor-not-allowed opacity-50" : ""
                            }`}
                          >
                            {accountAction === "sign-in"
                              ? "Connecting…"
                              : "Sign in with Google"}
                          </motion.button>
                        )}
                      </div>

                      {accountErrorMessage && (
                        <div className="rounded-[12px] border border-ios-red/30 bg-ios-red/10 px-4 py-3 text-[13px] text-ios-red">
                          {accountErrorMessage}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                <section className="ios-card space-y-4">
                  <div>
                    <h2 className="text-[20px] font-semibold text-ios-gray-900 dark:text-white">
                      Clear Dispatch Data
                    </h2>
                    <p className="mt-1 text-[15px] text-ios-gray-500 dark:text-ios-gray-400">
                      Clear sent messages history and retry lists
                    </p>
                  </div>
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      showConfirm("Clear History", "Are you sure you want to clear all WhatsApp sent/failed history logs? This will reset today's dashboard stats.", () => {
                        if (onSetSentReminders) {
                          onSetSentReminders([]);
                        } else {
                          localStorage.setItem('sentReminderHistory', JSON.stringify([]));
                        }
                        showAlert("Cleared", "WhatsApp dispatch logs cleared successfully.");
                      });
                    }}
                    className="px-4 py-2.5 rounded-[16px] transition-all bg-ios-red text-white font-semibold text-[15px] w-full text-center hover:opacity-95 shadow-sm active:scale-95"
                  >
                    Clear Sent History
                  </motion.button>
                </section>
              </div>

              <div className="space-y-5 lg:space-y-6">
                <section className="ios-card space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-[20px] font-semibold text-ios-gray-900 dark:text-white">
                        Year Management
                      </h2>
                      <p className="mt-1 text-[15px] text-ios-gray-500 dark:text-ios-gray-400">
                        Organize records by year
                      </p>
                    </div>
                    {activeYear && (
                      <motion.span
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="inline-flex items-center rounded-full bg-ios-blue/15 px-3 py-1.5 text-[13px] font-semibold text-ios-blue"
                      >
                        {activeYear}
                      </motion.span>
                    )}
                  </div>

                  <div className="space-y-2">
                    {sortedYears.length === 0 ? (
                      <div className="rounded-[16px] border border-dashed border-black/12 bg-white/60 px-4 py-8 text-center dark:border-white/12 dark:bg-[#1b1b24]/75">
                        <p className="text-[15px] text-ios-gray-500 dark:text-white/70">
                          No years added yet
                        </p>
                      </div>
                    ) : (
                      sortedYears.map((yearItem) => {
                        const isActive = yearItem.year === activeYear;
                        const recordCount = yearItem.records.length;
                        return (
                          <div
                            key={yearItem.year}
                            className={`flex items-center justify-between gap-3 rounded-[16px] border px-4 py-3 transition-all duration-300 ${
                              isActive
                                ? "border-ios-blue bg-ios-blue/10 shadow-ios-md"
                                : "border-black/8 bg-white/80 hover:border-ios-blue/30 dark:border-white/10 dark:bg-[#1d1d26]/85"
                            }`}
                          >
                            <motion.button
                              whileTap={{ scale: 0.96 }}
                              onClick={() => handleActiveYearChange(yearItem.year)}
                              className="flex flex-1 items-center gap-2"
                            >
                              <span
                                className={`text-[17px] font-semibold ${
                                  isActive
                                    ? "text-ios-blue"
                                    : "text-ios-gray-900 dark:text-white"
                                }`}
                              >
                                {yearItem.year}
                              </span>
                              <span className="text-[13px] text-ios-gray-500 dark:text-ios-gray-400">
                                {recordCount}{" "}
                                {recordCount === 1 ? "record" : "records"}
                              </span>
                            </motion.button>
                            <motion.button
                              whileTap={{ scale: 0.9 }}
                              onClick={() => handleDeleteYear(yearItem.year)}
                              className="rounded-full bg-ios-red/10 px-3 py-1.5 text-[13px] font-semibold text-ios-red transition-all hover:bg-ios-red/20 active:scale-95"
                            >
                              Delete
                            </motion.button>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      value={yearInput}
                      onChange={(event) => handleYearInputChange(event.target.value)}
                      placeholder={`e.g., ${suggestedYear}`}
                      className="ios-input flex-1"
                      maxLength={4}
                    />
                    <motion.button
                      whileTap={{ scale: canAddYear ? 0.95 : 1 }}
                      onClick={handleAddYear}
                      disabled={!canAddYear}
                      className={`ios-btn-primary ${
                        !canAddYear ? "cursor-not-allowed opacity-50" : ""
                      }`}
                    >
                      Add Year
                    </motion.button>
                  </div>
                </section>

                <section className="ios-card space-y-4">
                  <div>
                    <h2 className="text-[20px] font-semibold text-ios-gray-900 dark:text-white">
                      Insurance Companies
                    </h2>
                    <p className="mt-1 text-[15px] text-ios-gray-500 dark:text-ios-gray-400">
                      Manage your company list
                    </p>
                  </div>

                  {insuranceCompanies.length === 0 ? (
                    <div className="rounded-[16px] border border-dashed border-black/12 bg-white/60 px-4 py-8 text-center dark:border-white/12 dark:bg-[#1b1b24]/75">
                      <p className="text-[15px] text-ios-gray-500 dark:text-white/70">
                        No companies added yet
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <AnimatePresence>
                        {insuranceCompanies.map((company, index) => (
                          <motion.div
                            key={company}
                            initial={{ opacity: 0, x: -20, scale: 0.95 }}
                            animate={{ opacity: 1, x: 0, scale: 1 }}
                            exit={{ opacity: 0, x: 20, scale: 0.95 }}
                            transition={{
                              delay: index * 0.05,
                              duration: 0.3,
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="flex items-center justify-between rounded-[14px] border border-black/8 bg-white p-3 dark:border-white/10 dark:bg-[#2c2c2e]"
                          >
                            <span className="text-[15px] font-medium text-ios-gray-900 dark:text-white">
                              {company}
                            </span>
                            <motion.button
                              whileTap={{ scale: 0.9 }}
                              onClick={() => handleRemoveInsuranceCompany(company)}
                              className="rounded-full bg-ios-red/10 px-3 py-1.5 text-[13px] font-semibold text-ios-red transition-all hover:bg-ios-red/20"
                            >
                              Remove
                            </motion.button>
                          </motion.div>
                        ))}
                      </AnimatePresence>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={insuranceCompanyInput}
                      onChange={(event) =>
                        setInsuranceCompanyInput(event.target.value)
                      }
                      onKeyDown={handleInsuranceCompanyInputKeyDown}
                      placeholder="e.g., Reliance General"
                      className="ios-input flex-1"
                      maxLength={64}
                    />
                    <motion.button
                      whileTap={{ scale: canAddInsuranceCompany ? 0.95 : 1 }}
                      onClick={handleAddInsuranceCompany}
                      disabled={!canAddInsuranceCompany}
                      className={`ios-btn-primary ${
                        !canAddInsuranceCompany ? "cursor-not-allowed opacity-50" : ""
                      }`}
                    >
                      Add
                    </motion.button>
                  </div>
                </section>

                <section className="ios-card space-y-4">
                  <div>
                    <h2 className="text-[20px] font-semibold text-ios-gray-900 dark:text-white">
                      Backup & Restore
                    </h2>
                    <p className="mt-1 text-[15px] text-ios-gray-500 dark:text-ios-gray-400">
                      Protect your data
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      onClick={backupData}
                      className="ios-btn-primary flex-1"
                    >
                      Backup Data
                    </motion.button>
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      onClick={restoreData}
                      className="ios-btn-secondary flex-1"
                    >
                      Restore Data
                    </motion.button>
                  </div>
                </section>

                <section className="ios-card space-y-4">
                  <div>
                    <h2 className="text-[20px] font-semibold text-ios-gray-900 dark:text-white">
                      Export Reports
                    </h2>
                    <p className="mt-1 text-[15px] text-ios-gray-500 dark:text-ios-gray-400">
                      Generate PDF reports of your client records
                    </p>
                  </div>

                  <div className="flex gap-2">
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      onClick={handleExportPDF}
                      className="ios-btn-primary flex-1 bg-[#34C759] hover:bg-[#2db04d] dark:bg-[#30D158] dark:hover:bg-[#25b84c]"
                    >
                      Export PDF (Year: {settings.activeYear || "All"})
                    </motion.button>
                  </div>
                </section>

                <section className="ios-card space-y-3">
                  <h2 className="text-[20px] font-semibold text-ios-gray-900 dark:text-white">
                    App Information
                  </h2>
                  <div className="space-y-3 text-[15px]">
                    <div className="flex items-center justify-between border-b border-black/5 py-2 dark:border-white/5">
                      <span className="text-ios-gray-600 dark:text-ios-gray-400">
                        Version
                      </span>
                      <span className="font-medium text-ios-gray-900 dark:text-white">
                        {appVersion}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-b border-black/5 py-2 dark:border-white/5">
                      <span className="text-ios-gray-600 dark:text-ios-gray-400">
                        Developer
                      </span>
                      <span className="font-medium text-ios-gray-900 dark:text-white">
                        Shreenath Developers
                      </span>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <span className="text-ios-gray-600 dark:text-ios-gray-400">
                        Support
                      </span>
                      <span className="text-[14px] font-medium text-ios-blue">
                        +91 98245 66262
                      </span>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json"
          onChange={handleFileInputChange}
          className="hidden"
        />
      </motion.div>

      <IOSDialog
        isOpen={dialog.isOpen}
        onClose={closeDialog}
        onConfirm={dialog.onConfirm}
        title={dialog.title}
        message={dialog.message}
        type={dialog.type}
      />
    </>
  );
};

export default Settings;
