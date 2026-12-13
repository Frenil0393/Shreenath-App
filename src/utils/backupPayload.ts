import {
  BranchId,
  BranchLedgerEntry,
  Settings as SettingsType,
  TrashRecordItem,
  YearData,
  SentReminderEntry,
  PendingInsuranceRecord,
} from '../types';
import { canonicalizeYearData } from './yearData';
import { canonicalizeTrashItems } from './trash';
import { canonicalizeBranchLedgerEntries } from './branchLedger';
import { uploadRemoteBranchLedger } from '../services/branchLedgerRemote';
import { canonicalizePendingRecords, uploadRemotePendingInsurance } from '../services/pendingInsuranceRemote';
import { uploadRemoteYearData } from '../services/yearDataRemote';
import { isFirebaseConfigured } from '../lib/firebase';

export interface BranchBackupData {
  clientYearData: YearData[];
  trash?: TrashRecordItem[];
  sentReminderHistory?: SentReminderEntry[];
  pendingInsurance?: PendingInsuranceRecord[];
}

export interface ShreenathBackupV2 {
  version: 'shreenath-auto-backup-v2';
  exportedAt: string;
  activeBranch: BranchId;
  settings: SettingsType;
  branches: {
    jamkandorna: BranchBackupData;
    dhoraji: BranchBackupData;
  };
  // Backward compatibility fields for v1 readers
  clientYearData: YearData[];
  trash?: TrashRecordItem[];
  sentReminderHistory?: SentReminderEntry[];
  pendingInsurance?: PendingInsuranceRecord[];
  branchLedger?: BranchLedgerEntry[];
  pendingNotificationRemovals?: unknown;
}

function safeGetJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function safeSetJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[Backup] Failed to set ${key} in localStorage:`, err);
  }
}

/**
 * Builds a complete application backup containing both branches (Jamkandorna & Dhoraji),
 * all client year records, pending policy records, sent reminders history, and app settings.
 */
export function buildFullAppBackup(
  activeBranch: BranchId,
  settings: SettingsType,
  currentActiveYearData: YearData[],
  currentActiveTrash?: TrashRecordItem[],
): ShreenathBackupV2 {
  // 1. Gather Jamkandorna branch data
  let jamkandornaYears: YearData[] = [];
  if (activeBranch === 'jamkandorna') {
    jamkandornaYears = currentActiveYearData;
  } else {
    jamkandornaYears =
      safeGetJson<YearData[]>('clientYearData_jamkandorna') ||
      safeGetJson<YearData[]>('clientYearData') ||
      [];
  }
  const jamkandornaTrash =
    activeBranch === 'jamkandorna' && Array.isArray(currentActiveTrash)
      ? currentActiveTrash
      : safeGetJson<TrashRecordItem[]>('clientTrashData_jamkandorna') || [];
  const jamkandornaReminders =
    safeGetJson<SentReminderEntry[]>('sentReminderHistory_jamkandorna') ||
    safeGetJson<SentReminderEntry[]>('sentReminderHistory') ||
    [];
  const jamkandornaPending =
    safeGetJson<PendingInsuranceRecord[]>('pendingInsurance_jamkandorna') || [];

  // 2. Gather Dhoraji branch data
  let dhorajiYears: YearData[] = [];
  if (activeBranch === 'dhoraji') {
    dhorajiYears = currentActiveYearData;
  } else {
    dhorajiYears = safeGetJson<YearData[]>('clientYearData_dhoraji') || [];
  }
  const dhorajiTrash =
    activeBranch === 'dhoraji' && Array.isArray(currentActiveTrash)
      ? currentActiveTrash
      : safeGetJson<TrashRecordItem[]>('clientTrashData_dhoraji') || [];
  const dhorajiReminders =
    safeGetJson<SentReminderEntry[]>('sentReminderHistory_dhoraji') || [];
  const dhorajiPending =
    safeGetJson<PendingInsuranceRecord[]>('pendingInsurance_dhoraji') || [];

  const pendingNotificationRemovals = safeGetJson('pendingNotificationRemovals');

  const activeReminders = activeBranch === 'dhoraji' ? dhorajiReminders : jamkandornaReminders;
  const activePending = activeBranch === 'dhoraji' ? dhorajiPending : jamkandornaPending;
  const activeTrash = canonicalizeTrashItems(activeBranch === 'dhoraji' ? dhorajiTrash : jamkandornaTrash);
  const rawBranchLedger = safeGetJson<BranchLedgerEntry[]>('branchLedgerEntries_v1') || [];
  const branchLedger = canonicalizeBranchLedgerEntries(rawBranchLedger);

  return {
    version: 'shreenath-auto-backup-v2',
    exportedAt: new Date().toISOString(),
    activeBranch,
    settings,
    branches: {
      jamkandorna: {
        clientYearData: canonicalizeYearData(jamkandornaYears),
        trash: canonicalizeTrashItems(jamkandornaTrash),
        sentReminderHistory: jamkandornaReminders,
        pendingInsurance: canonicalizePendingRecords(jamkandornaPending),
      },
      dhoraji: {
        clientYearData: canonicalizeYearData(dhorajiYears),
        trash: canonicalizeTrashItems(dhorajiTrash),
        sentReminderHistory: dhorajiReminders,
        pendingInsurance: canonicalizePendingRecords(dhorajiPending),
      },
    },
    // Backward compatibility for legacy v1 readers
    clientYearData: canonicalizeYearData(currentActiveYearData),
    trash: activeTrash,
    sentReminderHistory: activeReminders,
    pendingInsurance: canonicalizePendingRecords(activePending),
    branchLedger,
    pendingNotificationRemovals,
  };
}

export interface RestoreOptions {
  activeBranch: BranchId;
  currentSettings: SettingsType;
  onUpdateSettings: (settings: SettingsType) => void;
  onYearDataChange: (data: YearData[]) => void;
  onTrashChange?: (trash: TrashRecordItem[]) => void;
  onSetSentReminders?: (data: SentReminderEntry[]) => void;
}

export interface RestoreResult {
  success: boolean;
  version: string;
  branchesRestored: BranchId[];
  totalRecordsCount: number;
  totalPendingCount: number;
  summary: string;
}

/**
 * Restores application backup from JSON payload (supporting both V2 multi-branch and V1 legacy formats).
 */
export async function restoreFullAppBackup(
  payload: unknown,
  options: RestoreOptions,
): Promise<RestoreResult> {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid backup file format.');
  }

  const raw = payload as any;
  const { activeBranch, currentSettings, onUpdateSettings, onYearDataChange, onTrashChange, onSetSentReminders } = options;

  let totalRecords = 0;
  let totalPending = 0;
  const branchesRestored: BranchId[] = [];

  // ==========================================================================
  // CASE 1: Version 2 Backup (Full Multi-Branch Support)
  // ==========================================================================
  if (raw.version === 'shreenath-auto-backup-v2' && raw.branches) {
    const branches = raw.branches as {
      jamkandorna?: BranchBackupData;
      dhoraji?: BranchBackupData;
    };

    // Restore Jamkandorna
    if (branches.jamkandorna) {
      const jkYears = canonicalizeYearData(branches.jamkandorna.clientYearData || []);
      const jkTrash = canonicalizeTrashItems(branches.jamkandorna.trash || []);
      const jkReminders = branches.jamkandorna.sentReminderHistory || [];
      const jkPending = canonicalizePendingRecords(branches.jamkandorna.pendingInsurance || []);

      safeSetJson('clientYearData_jamkandorna', jkYears);
      safeSetJson('clientYearData', jkYears); // legacy fallback key
      safeSetJson('clientTrashData_jamkandorna', jkTrash);
      safeSetJson('sentReminderHistory_jamkandorna', jkReminders);
      safeSetJson('sentReminderHistory', jkReminders);
      safeSetJson('pendingInsurance_jamkandorna', jkPending);

      totalRecords += jkYears.reduce((sum, y) => sum + (y.records?.length || 0), 0);
      totalPending += jkPending.length;
      branchesRestored.push('jamkandorna');

      // Sync to Firebase Remote
      if (isFirebaseConfigured) {
        try {
          void uploadRemoteYearData(jkYears, 'jamkandorna', { trash: jkTrash });
          void uploadRemotePendingInsurance('jamkandorna', jkPending);
        } catch (e) {
          console.warn('[Restore] Jamkandorna remote sync warning:', e);
        }
      }
    }

    // Restore Dhoraji
    if (branches.dhoraji) {
      const dhYears = canonicalizeYearData(branches.dhoraji.clientYearData || []);
      const dhTrash = canonicalizeTrashItems(branches.dhoraji.trash || []);
      const dhReminders = branches.dhoraji.sentReminderHistory || [];
      const dhPending = canonicalizePendingRecords(branches.dhoraji.pendingInsurance || []);

      safeSetJson('clientYearData_dhoraji', dhYears);
      safeSetJson('clientTrashData_dhoraji', dhTrash);
      safeSetJson('sentReminderHistory_dhoraji', dhReminders);
      safeSetJson('pendingInsurance_dhoraji', dhPending);

      totalRecords += dhYears.reduce((sum, y) => sum + (y.records?.length || 0), 0);
      totalPending += dhPending.length;
      branchesRestored.push('dhoraji');

      // Sync to Firebase Remote
      if (isFirebaseConfigured) {
        try {
          void uploadRemoteYearData(dhYears, 'dhoraji', { trash: dhTrash });
          void uploadRemotePendingInsurance('dhoraji', dhPending);
        } catch (e) {
          console.warn('[Restore] Dhoraji remote sync warning:', e);
        }
      }
    }

    // Restore Settings
    if (raw.settings && typeof raw.settings === 'object') {
      const mergedSettings: SettingsType = {
        ...currentSettings,
        ...raw.settings,
      };
      if (raw.settings.messageTemplates) {
        mergedSettings.messageTemplates = {
          ...currentSettings.messageTemplates,
          ...raw.settings.messageTemplates,
        };
      }
      if (raw.settings.branchSignatures) {
        mergedSettings.branchSignatures = {
          ...currentSettings.branchSignatures,
          ...raw.settings.branchSignatures,
        };
      }
      if (raw.settings.autoBackup) {
        mergedSettings.autoBackup = {
          ...currentSettings.autoBackup,
          ...raw.settings.autoBackup,
        };
      }
      if (raw.settings.insuranceCompanies) {
        mergedSettings.insuranceCompanies = raw.settings.insuranceCompanies;
      }
      onUpdateSettings(mergedSettings);
    }

    // Update active in-memory React state for current active branch
    const activeBranchData = activeBranch === 'dhoraji' ? branches.dhoraji : branches.jamkandorna;
    if (activeBranchData?.clientYearData) {
      onYearDataChange(canonicalizeYearData(activeBranchData.clientYearData));
    }
    if (onTrashChange) {
      onTrashChange(canonicalizeTrashItems(activeBranchData?.trash || []));
    }
    if (activeBranchData?.sentReminderHistory && onSetSentReminders) {
      onSetSentReminders(activeBranchData.sentReminderHistory);
    }

    if (raw.pendingNotificationRemovals) {
      safeSetJson('pendingNotificationRemovals', raw.pendingNotificationRemovals);
    }

    let restoredLedgerCount = 0;
    if (Array.isArray(raw.branchLedger)) {
      const canonicalLedger = canonicalizeBranchLedgerEntries(raw.branchLedger);
      safeSetJson('branchLedgerEntries_v1', canonicalLedger);
      restoredLedgerCount = canonicalLedger.length;
      if (isFirebaseConfigured) {
        try {
          void uploadRemoteBranchLedger(canonicalLedger);
        } catch (e) {
          console.warn('[Restore] Branch ledger remote sync warning:', e);
        }
      }
    }

    // Dispatch global event so all components and hooks immediately refresh
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shreenath-data-restored', { detail: { version: 'v2' } }));
    }

    const ledgerNote = restoredLedgerCount > 0 ? `, ${restoredLedgerCount} ledger entries` : '';

    return {
      success: true,
      version: 'v2',
      branchesRestored,
      totalRecordsCount: totalRecords,
      totalPendingCount: totalPending,
      summary: `Restored both Jamkandorna & Dhoraji branches (${totalRecords} client records, ${totalPending} pending policies${ledgerNote}).`,
    };
  }

  // ==========================================================================
  // CASE 2: Legacy Version 1 or Array Backup (Backward Compatible)
  // ==========================================================================
  const legacyYears = canonicalizeYearData(raw.clientYearData || (Array.isArray(raw) ? raw : []));
  if (legacyYears.length === 0 && !raw.settings) {
    throw new Error('No valid client records found in backup file.');
  }

  // Restore into active branch
  const branchKey = `clientYearData_${activeBranch}`;
  safeSetJson(branchKey, legacyYears);
  if (activeBranch === 'jamkandorna') {
    safeSetJson('clientYearData', legacyYears);
  }

  if (raw.sentReminderHistory && Array.isArray(raw.sentReminderHistory)) {
    safeSetJson(`sentReminderHistory_${activeBranch}`, raw.sentReminderHistory);
    if (activeBranch === 'jamkandorna') {
      safeSetJson('sentReminderHistory', raw.sentReminderHistory);
    }
    if (onSetSentReminders) {
      onSetSentReminders(raw.sentReminderHistory);
    }
  }

  if (raw.settings && typeof raw.settings === 'object') {
    const mergedSettings: SettingsType = {
      ...currentSettings,
      ...raw.settings,
    };
    onUpdateSettings(mergedSettings);
  }

  onYearDataChange(legacyYears);
  branchesRestored.push(activeBranch);
  totalRecords = legacyYears.reduce((sum, y) => sum + (y.records?.length || 0), 0);

  if (isFirebaseConfigured) {
    try {
      void uploadRemoteYearData(legacyYears, activeBranch);
    } catch (e) {
      console.warn('[Restore] Legacy remote sync warning:', e);
    }
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('shreenath-data-restored', { detail: { version: 'v1' } }));
  }

  return {
    success: true,
    version: 'v1',
    branchesRestored,
    totalRecordsCount: totalRecords,
    totalPendingCount: 0,
    summary: `Restored ${totalRecords} client records into active branch (${activeBranch}).`,
  };
}
