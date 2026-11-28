import { Capacitor } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { YearData, RecordType } from '../types';
import { collectExpiringNotifications } from './notifications';

type NotificationPermissions = Awaited<ReturnType<typeof LocalNotifications.checkPermissions>>;

const isNative = () => Capacitor.isNativePlatform();

const getAndroidStorageBridge = () => (typeof window === 'undefined' ? undefined : (window as any)?.AndroidStorageBridge);

const hasAndroidAllFilesAccess = (): boolean => {
  const bridge = getAndroidStorageBridge();
  if (!bridge || typeof bridge.hasAllFilesAccess !== 'function') {
    return false;
  }

  try {
    return Boolean(bridge.hasAllFilesAccess());
  } catch (error) {
    console.warn('Failed to query Android all files access', error);
    return false;
  }
};

const promptToOpenAllFilesSettings = () => {
  if (typeof window === 'undefined') {
    return;
  }

  const shouldOpen = window.confirm(
    'Storage access is required to save exports to your Downloads folder. Open Android settings to allow "All files access" for this app?'
  );

  if (!shouldOpen) {
    return;
  }

  const bridge = getAndroidStorageBridge();
  if (bridge && typeof bridge.openManageAllFilesAccess === 'function') {
    try {
      bridge.openManageAllFilesAccess();
    } catch (error) {
      console.warn('Failed to open Android storage settings', error);
    }
  }
};

const RECORD_LABELS: Record<RecordType, string> = {
  insurance: 'Insurance',
  puc: 'PUC',
  fitness: 'Fitness',
  registration: 'Registration',
  pending: 'Pending Payment',
};

const describeExpiry = (days: number): string => {
  if (days < 0) {
    const absolute = Math.abs(days);
    return `Expired ${absolute} day${absolute === 1 ? '' : 's'} ago`;
  }
  if (days === 0) {
    return 'Expires today';
  }
  if (days === 1) {
    return 'Expires tomorrow';
  }
  return `Expires in ${days} days`;
};

const ensureNotificationChannel = async () => {
  if (!isNative()) {
    return;
  }

  try {
    await LocalNotifications.createChannel({
      id: 'auto-expiry-reminders',
      name: 'Expiry Reminders',
      description: 'Reminders for expiring insurance, PUC, fitness and pending payments',
      importance: 4,
      visibility: 1,
      lights: true,
    });
  } catch (error) {
    console.warn('Failed to create notification channel', error);
  }
};

const cancelExistingExpiryNotifications = async () => {
  const pending = await LocalNotifications.getPending();
  if (!pending.notifications.length) {
    return;
  }

  const toCancel = pending.notifications
    .filter(notification => notification.extra?.autoCategory === 'expiry-reminder')
    .map(notification => ({ id: notification.id }));

  if (toCancel.length) {
    await LocalNotifications.cancel({ notifications: toCancel });
  }
};

export const requestStoragePermission = async (): Promise<boolean> => {
  if (!isNative()) {
    return true;
  }

  const platform = Capacitor.getPlatform();
  const bridge = getAndroidStorageBridge();
  const supportsAllFilesAccess = platform === 'android' && bridge && typeof bridge.hasAllFilesAccess === 'function';

  if (supportsAllFilesAccess && hasAndroidAllFilesAccess()) {
    return true;
  }

  try {
    const status = await Filesystem.checkPermissions();
    if (status.publicStorage === 'granted' || status.publicStorage === 'limited') {
      if (supportsAllFilesAccess && !hasAndroidAllFilesAccess()) {
        console.info('Scoped storage permission granted without MANAGE_EXTERNAL_STORAGE; proceeding with limited access.');
      }
      return true;
    }

    const result = await Filesystem.requestPermissions();
    const granted = result.publicStorage === 'granted' || result.publicStorage === 'limited';
    if (granted) {
      if (supportsAllFilesAccess && !hasAndroidAllFilesAccess()) {
        console.info('Scoped storage permission granted; All Files access not enabled. Some exports may have limited access.');
      }
      return true;
    }

    if (supportsAllFilesAccess) {
      promptToOpenAllFilesSettings();
      return false;
    }

    // If permission denied on legacy Android, offer to open system settings so the user can enable it manually.
    if (platform === 'android' && typeof window !== 'undefined') {
      const shouldOpen = window.confirm(
        'Storage permission was denied. Open system settings to enable storage access for exports?'
      );
      if (shouldOpen) {
        const bridge = getAndroidStorageBridge();
        try {
          if (bridge && typeof bridge.openManageAllFilesAccess === 'function') {
            bridge.openManageAllFilesAccess();
          }
        } catch (error) {
          console.warn('Failed to open Android storage settings', error);
        }
      }
    }

    return false;
  } catch (error) {
    console.error('Storage permission request failed', error);
    if (supportsAllFilesAccess) {
      return hasAndroidAllFilesAccess();
    }
    return false;
  }
};

export const requestNotificationPermission = async (): Promise<boolean> => {
  if (!isNative()) {
    return false;
  }

  try {
    const status: NotificationPermissions = await LocalNotifications.checkPermissions();
    if (status.display === 'granted') {
      await ensureNotificationChannel();
      return true;
    }

    const result = await LocalNotifications.requestPermissions();
    const granted = result.display === 'granted';
    if (granted) {
      await ensureNotificationChannel();
    }
    return granted;
  } catch (error) {
    console.error('Notification permission request failed', error);
    return false;
  }
};

interface SyncOptions {
  thresholdDays?: number;
  maxNotifications?: number;
}

export const syncExpiryNotifications = async (
  yearDataList: YearData[],
  options: SyncOptions = {}
) => {
  if (!isNative()) {
    return;
  }

  const { thresholdDays = 7, maxNotifications = 12 } = options;

  try {
    const status: NotificationPermissions = await LocalNotifications.checkPermissions();
    if (status.display !== 'granted') {
      return;
    }

    await ensureNotificationChannel();
    await cancelExistingExpiryNotifications();

    const notifications = collectExpiringNotifications(yearDataList, thresholdDays)
      .filter(item => item.daysUntilExpiry <= thresholdDays)
      .slice(0, maxNotifications);

    if (!notifications.length) {
      return;
    }

    const now = Date.now();
    const schedulePayload = notifications.map((item, index) => {
      const vehicleNumber = item.record.vehicleNumber
        ? item.record.vehicleNumber.trim().toUpperCase()
        : '';
      return {
        id: 4100 + index,
        title: `${RECORD_LABELS[item.type]} • ${describeExpiry(item.daysUntilExpiry)}`,
        body: `${item.record.clientName} · ${vehicleNumber || item.record.vehicleNumber}`,
        schedule: {
          at: new Date(now + (index + 1) * 1500),
          allowWhileIdle: true,
        },
        channelId: 'auto-expiry-reminders',
        extra: {
          autoCategory: 'expiry-reminder',
          recordId: item.record.id,
          type: item.type,
          expiryDate: item.expiryDate,
        },
      };
    });

    await LocalNotifications.schedule({ notifications: schedulePayload });
  } catch (error) {
    console.error('Failed to sync expiry notifications', error);
  }
};
