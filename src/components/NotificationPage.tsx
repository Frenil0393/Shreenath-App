import { dismissReminderKeys, handledReminderKeys, reminderKey } from '../utils/reminderState';
import { supportsOpenWA } from '../utils/platformCapabilities';
import NotificationsView from './desktop/NotificationsView';
import MobileNotificationsView from './mobile/MobileNotificationsView';
import { useDesktopLayout } from '../hooks/useDesktopLayout';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { MessageTemplate, RecordType, SendChannel, SentReminderEntry, YearData } from '../types';
import type { Settings as SettingsType } from '../types';
import { collectExpiringNotifications, notificationStatus, ExpiryNotification } from '../utils/notifications';
import { formatMessageDate } from '../utils/template';
import { NotificationDetail } from './NotificationDetail';
import { NotificationListItem } from './NotificationItem';
import ConfirmationModal from './ConfirmationModal';
import { openWhatsAppLink } from '../utils/whatsapp';
import { sendAutomatedWhatsApp } from '../services/whatsappAutomate';
import { openWARequest } from '../services/openwaConnection';
import { dispatchReminder } from '../services/reminderQueue';
import { showNotification } from '../utils/notifications';
import { getElectronOpenWAConfig, DEFAULT_OPENWA_SERVER_URL } from '../utils/openwaConfig';

interface NotificationPageProps {
  yearDataList: YearData[];
  onUpdateYearData: (value: YearData[]) => void;
  templates: MessageTemplate;
  signature: string;
  settings?: SettingsType;
  simulateDelivery?: SentReminderEntry['deliveryStatus'];
  notificationsOverride?: ExpiryNotification[];
  onDetailVisibilityChange?: (isOpen: boolean) => void;
  detailCloseSignal?: number;
  sentReminders: SentReminderEntry[];
  onSetSentReminders: (value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[])) => void;
}

const RECORD_TYPE_LABELS: Record<RecordType, string> = {
  insurance: 'Insurance',
  puc: 'Pollution Certificate',
  fitness: 'Fitness Certificate',
  registration: 'Registration',
  pending: 'Pending Fees',
};

const sortNotifications = (items: NotificationListItem[]) =>
  [...items].sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);

interface NotificationBuckets {
  expired: NotificationListItem[];
  today: NotificationListItem[];
  tomorrow: NotificationListItem[];
  in2Days: NotificationListItem[];
  inWeek: NotificationListItem[];
}

const SECTION_TITLES: Record<keyof NotificationBuckets, string> = {
  expired: 'Expired',
  today: 'Due today',
  tomorrow: 'Tomorrow · 1 day',
  in2Days: 'In 2 days',
  inWeek: 'Within a week · 3–7 days',
};

const STATUS_ORDER: { key: keyof NotificationBuckets }[] = [
  { key: 'expired' },
  { key: 'today' },
  { key: 'tomorrow' },
  { key: 'in2Days' },
  { key: 'inWeek' },
];

const sentGroupFormatter = new Intl.DateTimeFormat('en-IN', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const normalizeDay = (input: Date) => {
  const normalized = new Date(input);
  normalized.setHours(0, 0, 0, 0);
  return normalized;
};

const describeSentGroupLabel = (date: Date) => {
  const target = normalizeDay(date);
  const today = normalizeDay(new Date());
  const diffDays = Math.round((today.getTime() - target.getTime()) / (24 * 60 * 60 * 1000));
  if (diffDays === 0) {
    return 'Today';
  }
  if (diffDays === 1) {
    return 'Yesterday';
  }
  return sentGroupFormatter.format(date);
};

export default function NotificationPage({
  yearDataList,
  onUpdateYearData,
  templates,
  signature,
  settings,
  simulateDelivery,
  notificationsOverride,
  onDetailVisibilityChange,
  detailCloseSignal,
  sentReminders,
  onSetSentReminders,
}: NotificationPageProps) {
  const desktop = useDesktopLayout();
  const allNotifications = useMemo(
    () => (notificationsOverride ? [...notificationsOverride] : collectExpiringNotifications(yearDataList)),
    [notificationsOverride, yearDataList],
  );

  const notifications = useMemo<NotificationListItem[]>(() => {
    const mapped: NotificationListItem[] = [];

    const successSentKeys = handledReminderKeys(sentReminders);
    const seen = new Set<string>();

    allNotifications.forEach((notification) => {
      const expiryDate = new Date(notification.expiryDate);
      if (Number.isNaN(expiryDate.getTime())) {
        return;
      }

      const vehicleNumber = notification.record.vehicleNumber.trim().toUpperCase();
      const daysUntilExpiry = notification.daysUntilExpiry;

      const key = reminderKey(vehicleNumber, notification.type, notification.expiryDate);
      if (successSentKeys.has(key) || seen.has(key)) {
        return;
      }

      const status = notificationStatus(notification.type, daysUntilExpiry);
      if (!status) {
        return;
      }
      const recordEntry = notification.record[notification.type] as { notes?: string } | undefined;
      const recordNotes = typeof recordEntry?.notes === 'string' ? recordEntry.notes.trim() : '';

      seen.add(key);
      mapped.push({
        id: `${notification.record.id}-${notification.type}-${notification.expiryDate}`,
        vehicleNumber,
        clientName: notification.record.clientName,
        documentType: RECORD_TYPE_LABELS[notification.type],
        expiryDate,
        status,
        daysUntilExpiry,
        phoneNumber: notification.record.phoneNumber,
        recordType: notification.type,
        amount: notification.type === 'pending' ? notification.amount : undefined,
        notes: recordNotes ? recordNotes : undefined,
        source: notification,
      });
    });

    return sortNotifications(mapped);
  }, [allNotifications, sentReminders]);

  const buckets = useMemo<NotificationBuckets>(() => {
    const grouped: NotificationBuckets = {
      expired: [],
      today: [],
      tomorrow: [],
      in2Days: [],
      inWeek: [],
    };

    notifications.forEach((notification) => {
      switch (notification.status) {
        case 'expired':
          grouped.expired.push(notification);
          break;
        case 'today':
          grouped.today.push(notification);
          break;
        case 'tomorrow':
          grouped.tomorrow.push(notification);
          break;
        case 'in2days':
          grouped.in2Days.push(notification);
          break;
        case 'inweek':
          grouped.inWeek.push(notification);
          break;
        default:
          break;
      }
    });

    return grouped;
  }, [notifications]);

  const totalNotifications = notifications.length;

  const [selectedNotification, setSelectedNotification] = useState<NotificationListItem | null>(null);
  const [viewMode, setViewMode] = useState<'active' | 'sent'>('active');
  const lastDetailCloseSignalRef = useRef(detailCloseSignal);
  const [detailCloseTrigger, setDetailCloseTrigger] = useState<number | undefined>(undefined);
  const [bucketPendingClear, setBucketPendingClear] = useState<keyof NotificationBuckets | null>(null);
  const [isGlobalClearConfirmOpen, setIsGlobalClearConfirmOpen] = useState(false);
  const [isSentClearAllConfirmOpen, setIsSentClearAllConfirmOpen] = useState(false);
  const [dayPendingClear, setDayPendingClear] = useState<string | null>(null); // dateKey of the day to clear
  const sending = useRef(new Set<string>());

  const groupedSentReminders = useMemo(() => {
    if (!sentReminders.length) {
      return [] as { dateKey: string; label: string; items: SentReminderEntry[] }[];
    }
    const groups = new Map<string, { label: string; items: SentReminderEntry[] }>();
    sentReminders.forEach((entry) => {
      const groupDate = normalizeDay(new Date(entry.sentAt));
      const key = groupDate.toISOString();
      if (!groups.has(key)) {
        groups.set(key, { label: describeSentGroupLabel(groupDate), items: [] });
      }
      groups.get(key)!.items.push(entry);
    });
    return Array.from(groups.entries()).map(([dateKey, value]) => ({ dateKey, ...value }));
  }, [sentReminders]);

  const openDetail = useCallback((notification: NotificationListItem) => {
    setDetailCloseTrigger(undefined);

    const isKeyboardUp = typeof document !== 'undefined' && (
      document.body.hasAttribute('data-keyboard') ||
      document.body.classList.contains('search-focused') ||
      (document.activeElement instanceof HTMLElement &&
        (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA'))
    );

    if (isKeyboardUp) {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      window.dispatchEvent(new CustomEvent('mobile-keyboard-dismiss'));
      document.body.removeAttribute('data-keyboard');
      document.body.classList.remove('search-focused');
      document.documentElement.style.setProperty('--m-kb-height', '0px');
      window.setTimeout(() => {
        setSelectedNotification(notification);
      }, 180);
    } else {
      setSelectedNotification(notification);
    }
  }, []);

  const closeDetail = useCallback(() => {
    setSelectedNotification(null);
    setDetailCloseTrigger(undefined);
  }, []);

  const formatVehicleNumber = useCallback((value: string) => value.trim().toUpperCase(), []);

  const applySignaturePlaceholder = useCallback(
    (value: string) => value.replace(/\[(?:Company )?Signature\]/g, signature),
    [signature],
  );

  const markNotificationsAsNotified = useCallback(
    (items: ExpiryNotification[]) => {
      if (!items.length) {
        return;
      }

      const keysToMark = new Set(
        items.map((item) => reminderKey(item.record.vehicleNumber, item.type, item.expiryDate)),
      );

      const updatedYearData = dismissReminderKeys(yearDataList, keysToMark);

      onUpdateYearData(updatedYearData);
    },
    [yearDataList, onUpdateYearData],
  );

  const recordSentReminder = useCallback(
    (
      item: NotificationListItem,
      channel: SendChannel,
      deliveryStatus?: SentReminderEntry['deliveryStatus'],
      deliveryError?: string,
      deliveryUncertain?: boolean,
    ) => {
      const timestamp = Date.now();
      const expiryISO = item.source.expiryDate.slice(0, 10);
      const reminderEntry: SentReminderEntry = {
        id: `${item.id}-${timestamp}`,
        vehicleNumber: item.vehicleNumber,
        clientName: item.clientName,
        documentType: item.documentType,
        recordType: item.recordType,
        status: item.status,
        sentAt: timestamp,
        channel,
        expiryDateISO: expiryISO,
        amount: item.amount,
        notes: item.notes,
        phoneNumber: item.phoneNumber,
        deliveryStatus: deliveryStatus ?? 'opened',
        deliveryError,
        deliveryUncertain,
      };
      onSetSentReminders((previous) => [reminderEntry, ...previous]);
      setViewMode('sent');
    },
    [onSetSentReminders],
  );

  const sendWhatsAppMessage = useCallback(
    async (notification: ExpiryNotification, item?: NotificationListItem): Promise<boolean> => {
      if (simulateDelivery) {
        if (item) recordSentReminder(item, 'whatsapp', simulateDelivery);
        return true;
      }
      const { record, type } = notification;
      const vehicleNumberText = formatVehicleNumber(record.vehicleNumber);
      const formattedDate = formatMessageDate(notification.expiryDate) || notification.expiryDate;

      let message = templates[type]
        .replace('[Client Name]', record.clientName)
        .replace('[Vehicle Number]', vehicleNumberText)
        .replace('[Expiry Date]', formattedDate)
        .replace('[Due Date]', formattedDate);

      message = applySignaturePlaceholder(message);

      if (type === 'pending' && notification.amount) {
        message = message.replace('[Amount]', `₹${notification.amount}`);
      }

      const phone = record.phoneNumber?.replace(/\D/g, '');
      if (!phone) {
        console.warn('Missing phone number for WhatsApp reminder', record);
        return false;
      }

      const phoneWithCode = phone.length === 10 ? `91${phone}` : phone;

      // ── Try OpenWA API first (desktop / Electron) ──────────────────────────
      const rawUrl = (settings?.whatsappAutomateUrl || '').replace(/\/$/, '');
      const serverUrl = rawUrl && !rawUrl.includes('railway.app') ? rawUrl : DEFAULT_OPENWA_SERVER_URL;
      const apiKey = settings?.whatsappAutomateApiKey || getElectronOpenWAConfig().apiKey || '';
      const isDesktopApp = typeof window !== 'undefined' && !!(window as any).electronAPI;
      // Mobile opens WhatsApp directly, even when desktop settings are synced.
      const openwaEnabled = supportsOpenWA() && (isDesktopApp || !!rawUrl);

      if (openwaEnabled) {
        try {
          const health = await openWARequest({ url: serverUrl, apiKey }, '/health', {}, 5000)
            .then(({ response }) => response)
            .catch(() => null);

          if (health?.ok) {
            if (settings) {
              try {
                const dispatched = await dispatchReminder({
                  candidate: notification,
                  settings: { ...settings, whatsappAutomateUrl: serverUrl, whatsappAutomateApiKey: apiKey },
                  message,
                  history: () => sentReminders,
                  save: (entry) => onSetSentReminders((prev) => [entry, ...prev.filter((e) => e.id !== entry.id)]),
                });
                if (dispatched.skipped) showNotification('Reminder', dispatched.skipped);
                setViewMode('sent');
              } catch (error) {
                showNotification(
                  'Reminder paused',
                  error instanceof Error ? error.message : 'Shared connection unavailable.',
                );
              }
              return true;
            }
            const result = await sendAutomatedWhatsApp(phoneWithCode, message, {
              enabled: true,
              url: serverUrl,
              apiKey,
              sessionId: 'default',
            });
            if (item) {
              recordSentReminder(item, 'whatsapp', result.status, result.error, result.deliveryUncertain);
            }
            return true; // OpenWA handled it
          }
        } catch {
          // Server unreachable — fall through to link opener
        }
      }

      // ── Fallback: open wa.me link ──────────────────────────────────────────
      openWhatsAppLink(phoneWithCode, message);
      return false; // fallback used
    },
    [
      templates,
      applySignaturePlaceholder,
      formatVehicleNumber,
      settings,
      recordSentReminder,
      simulateDelivery,
      sentReminders,
      onSetSentReminders,
    ],
  );

  const sendSMSMessage = useCallback(
    (notification: ExpiryNotification) => {
      if (simulateDelivery) return;
      const { record, type } = notification;
      const vehicleNumberText = formatVehicleNumber(record.vehicleNumber);
      const formattedDate = formatMessageDate(notification.expiryDate) || notification.expiryDate;

      let message = templates[type]
        .replace('[Client Name]', record.clientName)
        .replace('[Vehicle Number]', vehicleNumberText)
        .replace('[Expiry Date]', formattedDate)
        .replace('[Due Date]', formattedDate);

      message = applySignaturePlaceholder(message);

      if (type === 'pending' && notification.amount) {
        message = message.replace('[Amount]', `₹${notification.amount}`);
      }

      const phone = record.phoneNumber?.replace(/\D/g, '');
      if (!phone) {
        console.warn('Missing phone number for SMS reminder', record);
        return;
      }

      const url = `sms:${phone}?body=${encodeURIComponent(message)}`;
      window.open(url, '_blank');
    },
    [templates, applySignaturePlaceholder, formatVehicleNumber, simulateDelivery],
  );

  const handleRemove = useCallback(
    (item: NotificationListItem) => {
      markNotificationsAsNotified([item.source]);
      setSelectedNotification((previous) => (previous?.id === item.id ? null : previous));
      setDetailCloseTrigger(undefined);
    },
    [markNotificationsAsNotified],
  );

  const clearAllNotifications = useCallback(() => {
    if (!notifications.length) {
      return;
    }
    markNotificationsAsNotified(notifications.map((item) => item.source));
    setSelectedNotification(null);
    setDetailCloseTrigger(undefined);
  }, [notifications, markNotificationsAsNotified]);

  const requestBucketClear = useCallback(
    (bucket: keyof NotificationBuckets) => {
      if (!buckets[bucket]?.length) {
        return;
      }
      setBucketPendingClear(bucket);
    },
    [buckets],
  );

  const handleConfirmBucketClear = useCallback(() => {
    if (!bucketPendingClear) {
      return;
    }
    const items = buckets[bucketPendingClear] ?? [];
    if (items.length) {
      markNotificationsAsNotified(items.map((item) => item.source));
      setSelectedNotification((previous) =>
        previous && items.some((item) => item.id === previous.id) ? null : previous,
      );
    }
    setBucketPendingClear(null);
  }, [bucketPendingClear, buckets, markNotificationsAsNotified]);

  const handleWhatsApp = useCallback(
    async (item: NotificationListItem) => {
      if (!item.phoneNumber?.replace(/\D/g, '') || sending.current.has(item.id)) return;
      sending.current.add(item.id);
      try {
        const usedOpenWA = await sendWhatsAppMessage(item.source, item);
        if (!usedOpenWA) recordSentReminder(item, 'whatsapp', 'opened');
      } finally {
        sending.current.delete(item.id);
      }
    },
    [sendWhatsAppMessage, recordSentReminder],
  );

  const handleMessage = useCallback(
    (item: NotificationListItem) => {
      if (!item.phoneNumber?.replace(/\D/g, '') || sending.current.has(item.id)) return;
      sending.current.add(item.id);
      try {
        sendSMSMessage(item.source);
        recordSentReminder(item, 'sms', 'opened');
      } finally {
        sending.current.delete(item.id);
      }
    },
    [sendSMSMessage, recordSentReminder],
  );

  const isDetailOpen = Boolean(selectedNotification);

  useEffect(() => {
    onDetailVisibilityChange?.(isDetailOpen);

    return () => {
      onDetailVisibilityChange?.(false);
    };
  }, [isDetailOpen, onDetailVisibilityChange]);

  useEffect(() => {
    if (detailCloseSignal === undefined) {
      return;
    }
    if (!selectedNotification) {
      lastDetailCloseSignalRef.current = detailCloseSignal;
      return;
    }
    if (lastDetailCloseSignalRef.current === detailCloseSignal) {
      return;
    }
    lastDetailCloseSignalRef.current = detailCloseSignal;
    setDetailCloseTrigger(detailCloseSignal);
  }, [detailCloseSignal, selectedNotification]);

  const formatSentTime = useCallback((timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  }, []);

  return (
    <div className="desktop-notifications notification-workspace h-full">
      {desktop ? (
        <NotificationsView
          total={totalNotifications}
          viewMode={viewMode}
          onViewMode={setViewMode}
          buckets={STATUS_ORDER.map(({ key }) => ({
            key,
            label: SECTION_TITLES[key],
            items: buckets[key],
            onClear: () => requestBucketClear(key),
          }))}
          groups={groupedSentReminders}
          hasHistory={sentReminders.length > 0}
          onOpen={openDetail}
          onWhatsApp={handleWhatsApp}
          onSms={handleMessage}
          onRemove={handleRemove}
          onClearAll={() => setIsGlobalClearConfirmOpen(true)}
          onClearSent={() => setIsSentClearAllConfirmOpen(true)}
          onClearDay={setDayPendingClear}
          formatTime={formatSentTime}
        />
      ) : (
        <MobileNotificationsView
          total={totalNotifications}
          viewMode={viewMode}
          onViewMode={setViewMode}
          buckets={STATUS_ORDER.map(({ key }) => ({
            key,
            label: SECTION_TITLES[key],
            items: buckets[key],
            onClear: () => requestBucketClear(key),
          }))}
          groups={groupedSentReminders}
          hasHistory={sentReminders.length > 0}
          onOpen={openDetail}
          onWhatsApp={handleWhatsApp}
          onSms={handleMessage}
          onRemove={handleRemove}
          onClearAll={() => setIsGlobalClearConfirmOpen(true)}
          onClearSent={() => setIsSentClearAllConfirmOpen(true)}
          onClearDay={setDayPendingClear}
          formatTime={formatSentTime}
        />
      )}
      <AnimatePresence>
        {selectedNotification && (
          <NotificationDetail
            notification={selectedNotification}
            onClose={closeDetail}
            onRemove={(notification) => {
              handleRemove(notification);
              closeDetail();
            }}
            onWhatsApp={handleWhatsApp}
            onMessage={handleMessage}
            closeSignal={detailCloseTrigger}
          />
        )}
      </AnimatePresence>

      <ConfirmationModal
        isOpen={isGlobalClearConfirmOpen}
        onClose={() => setIsGlobalClearConfirmOpen(false)}
        onConfirm={() => {
          clearAllNotifications();
          setIsGlobalClearConfirmOpen(false);
        }}
        title="Clear all"
        message="Dismiss all due notifications, including those hidden by filters? Client records will be kept."
        confirmText="Clear"
        cancelText="Keep"
      />

      <ConfirmationModal
        isOpen={bucketPendingClear !== null}
        onClose={() => setBucketPendingClear(null)}
        onConfirm={handleConfirmBucketClear}
        title={bucketPendingClear ? `Clear ${SECTION_TITLES[bucketPendingClear]}` : 'Clear Notifications'}
        message={
          bucketPendingClear
            ? `Remove all ${SECTION_TITLES[bucketPendingClear].toLowerCase()} notifications? This action cannot be undone.`
            : ''
        }
        confirmText="Clear"
        cancelText="Keep"
      />

      <ConfirmationModal
        isOpen={isSentClearAllConfirmOpen}
        onClose={() => setIsSentClearAllConfirmOpen(false)}
        onConfirm={() => {
          onSetSentReminders([]);
          setIsSentClearAllConfirmOpen(false);
        }}
        title="Clear sent history"
        message="Clear all sent history, including entries hidden by filters? This does not delete client records."
        confirmText="Clear all"
        cancelText="Keep"
      />

      <ConfirmationModal
        isOpen={dayPendingClear !== null}
        onClose={() => setDayPendingClear(null)}
        onConfirm={() => {
          if (!dayPendingClear) return;
          // Remove all entries whose normalised day matches the dateKey
          onSetSentReminders((prev) =>
            prev.filter((r) => normalizeDay(new Date(r.sentAt)).toISOString() !== dayPendingClear),
          );
          setDayPendingClear(null);
        }}
        title="Clear day"
        message={`Remove all sent reminders for ${dayPendingClear ? (groupedSentReminders.find((g) => g.dateKey === dayPendingClear)?.label ?? 'this day') : 'this day'}? This cannot be undone.`}
        confirmText="Clear"
        cancelText="Keep"
      />
    </div>
  );
}
