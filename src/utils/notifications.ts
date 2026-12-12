import { ClientRecord, RecordType, YearData, NotificationStatus } from '../types';
import { reminderKey } from './reminderState';
import { parseCalendarDateMs } from './calendar';

export interface ExpiryNotification {
  record: ClientRecord;
  type: RecordType;
  expiryDate: string;
  daysUntilExpiry: number;
  amount?: string;
}

const RECORD_TYPES: RecordType[] = ['insurance', 'puc', 'fitness', 'registration', 'pending'];

/** Pending fees retain the 30-day grace window, with reminder lead controlled by `leadDays` (default day 24 for 7-day lead). */
export function notificationStatus(type: RecordType, days: number, leadDays = 7): NotificationStatus | null {
  const effectiveLead = Math.max(1, Math.min(30, Math.round(leadDays || 7)));
  if (type === 'pending') {
    const startOffset = 30 - Math.min(29, effectiveLead - 1);
    if (days > -startOffset) return null;
    days += 30;
  }
  if (days < 0) return 'expired';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === 2) return 'in2days';
  return days <= effectiveLead ? 'inweek' : null;
}

const RAW_DATE_MS_CACHE = new Map<string, number | null>();

const normalizeDateMs = (value: string): number | null => {
  const isoMs = parseCalendarDateMs(value);
  if (isoMs !== null) {
    return isoMs;
  }
  const cached = RAW_DATE_MS_CACHE.get(value);
  if (cached !== undefined) {
    return cached;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    if (RAW_DATE_MS_CACHE.size >= 4000) RAW_DATE_MS_CACHE.clear();
    RAW_DATE_MS_CACHE.set(value, null);
    return null;
  }
  date.setHours(0, 0, 0, 0);
  const ms = date.getTime();
  if (RAW_DATE_MS_CACHE.size >= 4000) RAW_DATE_MS_CACHE.clear();
  RAW_DATE_MS_CACHE.set(value, ms);
  return ms;
};

type RecordEntry = {
  expiryDate: string;
  notified?: boolean;
  amount?: string;
  [key: string]: unknown;
};

const resolveActiveEntry = (record: ClientRecord, type: RecordType): RecordEntry | null => {
  const entry = record[type] as RecordEntry | undefined;
  if (!entry || !entry.expiryDate) {
    return null;
  }

  if (entry.notified) {
    return null;
  }

  return entry;
};

export const collectExpiringNotifications = (yearDataList: YearData[], thresholdInDays = 30): ExpiryNotification[] => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const notifications: ExpiryNotification[] = [];
  const seen = new Set<string>();

  yearDataList.forEach((yearData) => {
    yearData.records.forEach((record) => {
      RECORD_TYPES.forEach((type) => {
        const entry = resolveActiveEntry(record, type);
        if (!entry) {
          return;
        }

        const vehicleNumber = record.vehicleNumber ? record.vehicleNumber.trim().toUpperCase() : record.vehicleNumber;
        const rawExpiry = entry.expiryDate;
        const expiryMs = normalizeDateMs(rawExpiry);
        if (expiryMs === null) {
          console.warn(`Invalid date format for ${vehicleNumber} - ${type}: ${rawExpiry}`);
          return;
        }

        const diffTime = expiryMs - today.getTime();
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

        if (type === 'pending') {
          if (diffDays >= 0) {
            return;
          }

          const overdueDays = Math.abs(diffDays);
          if (overdueDays < 24) {
            return;
          }
        } else if (diffDays > thresholdInDays) {
          return;
        }

        const key = reminderKey(vehicleNumber, type, rawExpiry);
        if (seen.has(key)) return;
        seen.add(key);
        notifications.push({
          record,
          type,
          expiryDate: rawExpiry,
          daysUntilExpiry: diffDays,
          amount: type === 'pending' ? entry.amount : undefined,
        });
      });
    });
  });

  return notifications.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
};

/**
 * Schedule notifications for expiring documents
 * This creates scheduled notifications for documents expiring at various intervals
 */
export interface ScheduledNotification {
  id: string;
  vehicleNumber: string;
  recordType: RecordType;
  expiryDate: Date;
  scheduledDate: Date;
  title: string;
  body: string;
  daysBeforeExpiry: number;
}

const NOTIFICATION_INTERVALS = [30, 15, 7, 3, 1, 0]; // Days before expiry to notify

export const scheduleNotifications = (yearDataList: YearData[]): ScheduledNotification[] => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const scheduledNotifications: ScheduledNotification[] = [];

  yearDataList.forEach((yearData) => {
    yearData.records.forEach((record) => {
      RECORD_TYPES.forEach((type) => {
        const entry = resolveActiveEntry(record, type);
        if (!entry) {
          return;
        }

        const vehicleNumber = record.vehicleNumber ? record.vehicleNumber.trim().toUpperCase() : record.vehicleNumber;
        const expiryMs = normalizeDateMs(entry.expiryDate);
        if (expiryMs === null) {
          return;
        }
        const expiryDate = new Date(expiryMs);

        // Skip pending type for scheduled notifications
        if (type === 'pending') {
          return;
        }

        // Schedule notifications at different intervals
        NOTIFICATION_INTERVALS.forEach((daysBeforeExpiry) => {
          const scheduledDate = new Date(expiryDate);
          scheduledDate.setDate(scheduledDate.getDate() - daysBeforeExpiry);

          // Only schedule future notifications
          if (scheduledDate >= today) {
            const title =
              daysBeforeExpiry === 0
                ? `${getRecordTypeLabel(type)} Expires Today!`
                : daysBeforeExpiry === 1
                  ? `${getRecordTypeLabel(type)} Expires Tomorrow`
                  : `${getRecordTypeLabel(type)} Expiring Soon`;

            const body =
              daysBeforeExpiry === 0
                ? `${vehicleNumber}: ${getRecordTypeLabel(type)} expires today`
                : daysBeforeExpiry === 1
                  ? `${vehicleNumber}: ${getRecordTypeLabel(type)} expires tomorrow`
                  : `${vehicleNumber}: ${getRecordTypeLabel(type)} expires in ${daysBeforeExpiry} days`;

            scheduledNotifications.push({
              id: `${yearData.year}-${vehicleNumber}-${type}-${daysBeforeExpiry}`,
              vehicleNumber,
              recordType: type,
              expiryDate,
              scheduledDate,
              title,
              body,
              daysBeforeExpiry,
            });
          }
        });
      });
    });
  });

  return scheduledNotifications.sort((a, b) => a.scheduledDate.getTime() - b.scheduledDate.getTime());
};

/**
 * Get human-readable label for record type
 */
const getRecordTypeLabel = (type: RecordType): string => {
  const labels: Record<RecordType, string> = {
    insurance: 'Insurance',
    puc: 'PUC',
    fitness: 'Fitness',
    registration: 'Registration',
    pending: 'Pending Payment',
  };
  return labels[type] || type;
};

/**
 * Request notification permissions (for web)
 */
export const requestNotificationPermission = async (): Promise<boolean> => {
  if (!('Notification' in window)) {
    console.warn('Notifications not supported in this browser');
    return false;
  }

  if (Notification.permission === 'granted') {
    return true;
  }

  if (Notification.permission === 'denied') {
    return false;
  }

  const permission = await Notification.requestPermission();
  return permission === 'granted';
};

/**
 * Show a browser notification
 */
export const showNotification = async (title: string, body: string, icon?: string): Promise<void> => {
  const hasPermission = await requestNotificationPermission();

  if (!hasPermission) {
    console.warn('Notification permission not granted');
    return;
  }

  new Notification(title, {
    body,
    icon: icon || '/icon.png',
    badge: '/badge.png',
    tag: `shreenath-auto-${Date.now()}`,
    requireInteraction: false,
  });
};

/**
 * Get notifications that should be shown today
 */
export const getTodaysNotifications = (scheduledNotifications: ScheduledNotification[]): ScheduledNotification[] => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  return scheduledNotifications.filter((notification) => {
    const schedDate = new Date(notification.scheduledDate);
    schedDate.setHours(0, 0, 0, 0);
    return schedDate >= today && schedDate < tomorrow;
  });
};
