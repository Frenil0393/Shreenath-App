import type { AutoBackupConfig } from '../types';
import { ShreenathBackupV2 } from '../utils/backupPayload';

const STORAGE_LAST_BACKUP_DATE_KEY = 'shreenath_last_daily_backup_date';

function getTodayLocalDateString(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function normalizeAutoBackupConfig(config?: AutoBackupConfig): Required<AutoBackupConfig> {
  const hour = Number.isFinite(config?.hour) ? Math.max(0, Math.min(23, Math.trunc(config!.hour!))) : 17;
  const minute = Number.isFinite(config?.minute) ? Math.max(0, Math.min(59, Math.trunc(config!.minute!))) : 0;
  const retentionDays = Number.isFinite(config?.retentionDays)
    ? Math.max(1, Math.min(365, Math.trunc(config!.retentionDays!)))
    : 7;
  return {
    folderPath: typeof config?.folderPath === 'string' ? config.folderPath.trim() : '',
    hour,
    minute,
    retentionDays,
  };
}

function isPastScheduledTime(now: Date, hour: number, minute: number): boolean {
  const h = now.getHours();
  if (h > hour) return true;
  if (h < hour) return false;
  return now.getMinutes() >= minute;
}

/**
 * Manages daily automated backups in the configured desktop folder (default: Documents/Shreenath Auto at 5:00 PM).
 * Automatically keeps only the configured number of recent days (default: 7), pruning older snapshots.
 */
export function startDesktopAutoBackup(
  getPayload: () => ShreenathBackupV2,
  rawConfig?: AutoBackupConfig,
): () => void {
  const config = normalizeAutoBackupConfig(rawConfig);
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let catchUpTimerId: ReturnType<typeof setTimeout> | null = null;
  let intervalId: ReturnType<typeof setInterval> | null = null;
  let isRunning = false;

  const performDailyBackup = async () => {
    if (isRunning) return;
    isRunning = true;
    try {
      const todayStr = getTodayLocalDateString();
      const payload = getPayload();
      const json = JSON.stringify(payload, null, 2);

      // Path A: Running inside Electron desktop environment
      if (typeof window !== 'undefined' && window.electronAPI?.backup?.saveDaily) {
        const result = await window.electronAPI.backup.saveDaily(json, {
          folderPath: config.folderPath || undefined,
          hour: config.hour,
          minute: config.minute,
          retentionDays: config.retentionDays,
        });
        if (result.success) {
          window.localStorage.setItem(STORAGE_LAST_BACKUP_DATE_KEY, todayStr);
        }
      } else if (typeof window !== 'undefined') {
        // Path B: Web / Local storage fallback — retain configured recent days
        try {
          const snapshotKey = `shreenath_daily_snap_${todayStr}`;
          window.localStorage.setItem(snapshotKey, json);
          window.localStorage.setItem(STORAGE_LAST_BACKUP_DATE_KEY, todayStr);

          const allKeys = Object.keys(window.localStorage).filter((k) =>
            k.startsWith('shreenath_daily_snap_'),
          );
          allKeys.sort().reverse();
          for (let i = config.retentionDays; i < allKeys.length; i++) {
            window.localStorage.removeItem(allKeys[i]);
          }
        } catch (e) {
          console.warn('[Desktop AutoBackup] Local snapshot warning:', e);
        }
      }
    } catch (err) {
      console.error('[Desktop AutoBackup] Error during daily backup:', err);
    } finally {
      isRunning = false;
    }
  };

  const runMissedBackupIfDue = () => {
    const now = new Date();
    const todayStr = getTodayLocalDateString();
    const lastBackupDate =
      typeof window !== 'undefined'
        ? window.localStorage.getItem(STORAGE_LAST_BACKUP_DATE_KEY)
        : null;

    if (isPastScheduledTime(now, config.hour, config.minute) && lastBackupDate !== todayStr) {
      void performDailyBackup();
    }
  };

  const checkAndRunSchedule = () => {
    const now = new Date();
    const todayStr = getTodayLocalDateString();
    const lastBackupDate =
      typeof window !== 'undefined'
        ? window.localStorage.getItem(STORAGE_LAST_BACKUP_DATE_KEY)
        : null;

    // Wait briefly after boot for cloud sync before running missed catch-up snapshot
    if (isPastScheduledTime(now, config.hour, config.minute) && lastBackupDate !== todayStr) {
      if (catchUpTimerId) clearTimeout(catchUpTimerId);
      catchUpTimerId = setTimeout(() => {
        catchUpTimerId = null;
        runMissedBackupIfDue();
      }, 12000);
    }

    if (timerId) clearTimeout(timerId);
    const nextRun = new Date();
    nextRun.setHours(config.hour, config.minute, 0, 0);

    if (now.getTime() >= nextRun.getTime()) {
      nextRun.setDate(nextRun.getDate() + 1);
    }

    const delay = Math.max(1000, nextRun.getTime() - now.getTime());
    timerId = setTimeout(() => {
      void performDailyBackup();
      checkAndRunSchedule();
    }, delay);
  };

  checkAndRunSchedule();

  intervalId = setInterval(runMissedBackupIfDue, 15 * 60 * 1000);
  if (typeof window !== 'undefined') {
    window.addEventListener('focus', runMissedBackupIfDue);
    window.addEventListener('online', runMissedBackupIfDue);
  }

  return () => {
    if (timerId) clearTimeout(timerId);
    if (catchUpTimerId) clearTimeout(catchUpTimerId);
    if (intervalId) clearInterval(intervalId);
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', runMissedBackupIfDue);
      window.removeEventListener('online', runMissedBackupIfDue);
    }
  };
}
