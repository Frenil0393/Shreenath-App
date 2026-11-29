import { ShreenathBackupV2 } from '../utils/backupPayload';

const STORAGE_LAST_BACKUP_DATE_KEY = 'shreenath_last_daily_backup_date';

function getTodayLocalDateString(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Manages daily automated backups at 5:00 PM in the Documents/Shreenath Auto folder.
 * Automatically keeps only the 7 most recent days of backups, deleting older ones.
 */
export function startDesktopAutoBackup(getPayload: () => ShreenathBackupV2): () => void {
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
        const result = await window.electronAPI.backup.saveDaily(json);
        if (result.success) {
          window.localStorage.setItem(STORAGE_LAST_BACKUP_DATE_KEY, todayStr);
          console.log(
            `[Desktop AutoBackup] Successfully saved daily 5:00 PM backup (${todayStr}) in ${result.folder || 'Documents/Shreenath Auto'}. Removed ${result.deletedCount || 0} old backups (7-day retention).`,
          );
        }
      } else if (typeof window !== 'undefined') {
        // Path B: Web / Local storage fallback — retain 7 daily snapshots
        try {
          const snapshotKey = `shreenath_daily_snap_${todayStr}`;
          window.localStorage.setItem(snapshotKey, json);
          window.localStorage.setItem(STORAGE_LAST_BACKUP_DATE_KEY, todayStr);

          // Prune web snapshots older than 7 days
          const allKeys = Object.keys(window.localStorage).filter((k) =>
            k.startsWith('shreenath_daily_snap_'),
          );
          allKeys.sort().reverse();
          for (let i = 7; i < allKeys.length; i++) {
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

    if (now.getHours() >= 17 && lastBackupDate !== todayStr) {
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

    // If launched after 5:00 PM (17:00) and today hasn't backed up yet, wait briefly for cloud sync before writing snapshot
    if (now.getHours() >= 17 && lastBackupDate !== todayStr) {
      if (catchUpTimerId) clearTimeout(catchUpTimerId);
      catchUpTimerId = setTimeout(() => {
        catchUpTimerId = null;
        runMissedBackupIfDue();
      }, 12000);
    }

    // Schedule next 5:00 PM
    if (timerId) clearTimeout(timerId);
    const nextFivePM = new Date();
    nextFivePM.setHours(17, 0, 0, 0);

    // If today's 5:00 PM has already passed, schedule for tomorrow's 5:00 PM
    if (now.getTime() >= nextFivePM.getTime()) {
      nextFivePM.setDate(nextFivePM.getDate() + 1);
    }

    const delay = Math.max(1000, nextFivePM.getTime() - now.getTime());
    timerId = setTimeout(() => {
      void performDailyBackup();
      checkAndRunSchedule();
    }, delay);
  };

  // Run initial check on app startup
  checkAndRunSchedule();

  // Periodic safety check every 15 minutes and on window focus/resume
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
