import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// removed react-swipeable usage — tab clicks control viewMode now
import { motion, AnimatePresence } from 'motion/react';
import { Bell, Search } from 'lucide-react';
import { MessageTemplate, NotificationStatus, RecordType, SendChannel, SentReminderEntry, YearData } from '../types';
import type { Settings as SettingsType } from '../types';
import { collectExpiringNotifications, ExpiryNotification } from '../utils/notifications';
import { formatMessageDate } from '../utils/template';
import { NotificationDetail } from './NotificationDetail';
import { NotificationItem, NotificationListItem } from './NotificationItem';
import ConfirmationModal from './ConfirmationModal';
import { openWhatsAppLink } from '../utils/whatsapp';
import { sendAutomatedWhatsApp } from '../services/whatsappAutomate';
import { getElectronOpenWAConfig, DEFAULT_OPENWA_SERVER_URL } from '../utils/openwaConfig';

interface NotificationPageProps {
  yearDataList: YearData[];
  onUpdateYearData: (value: YearData[]) => void;
  templates: MessageTemplate;
  signature: string;
  settings?: SettingsType;
  notificationsOverride?: ExpiryNotification[];
  onDetailVisibilityChange?: (isOpen: boolean) => void;
  detailCloseSignal?: number;
  sentReminders: SentReminderEntry[];
  onSetSentReminders: (
    value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[]),
  ) => void;
}

const RECORD_TYPES: RecordType[] = ['insurance', 'puc', 'fitness', 'registration', 'pending'];

const RECORD_TYPE_LABELS: Record<RecordType, string> = {
  insurance: 'Insurance',
  puc: 'Pollution Certificate',
  fitness: 'Fitness Certificate',
  registration: 'Registration',
  pending: 'Pending Fees',
};

const getStatusFromDays = (daysUntilExpiry: number): NotificationStatus | null => {
  if (daysUntilExpiry < 0) {
    return 'expired';
  }
  if (daysUntilExpiry === 0) {
    return 'today';
  }
  if (daysUntilExpiry === 1) {
    return 'tomorrow';
  }
  if (daysUntilExpiry === 2) {
    return 'in2days';
  }
  if (daysUntilExpiry <= 7) {
    return 'inweek';
  }
  return null;
};

const sortNotifications = (items: NotificationListItem[]) =>
  [...items].sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);

const resolvePendingStatus = (notification: ExpiryNotification): NotificationStatus | null => {
  if (notification.daysUntilExpiry >= 0) {
    return null;
  }

  const overdueDays = Math.abs(notification.daysUntilExpiry);

  if (overdueDays > 30) {
    return 'expired';
  }
  if (overdueDays === 30) {
    return 'today';
  }
  if (overdueDays === 29) {
    return 'tomorrow';
  }
  if (overdueDays === 28) {
    return 'in2days';
  }
  if (overdueDays >= 24) {
    return 'inweek';
  }
  return null;
};

interface NotificationBuckets {
  expired: NotificationListItem[];
  today: NotificationListItem[];
  tomorrow: NotificationListItem[];
  in2Days: NotificationListItem[];
  inWeek: NotificationListItem[];
}

const SECTION_TITLES: Record<keyof NotificationBuckets, string> = {
  expired: 'Expired',
  today: 'Expiring Today',
  tomorrow: 'Expiring Tomorrow',
  in2Days: 'Expiring in 2 Days',
  inWeek: 'Expiring in a Week',
};

const STATUS_ORDER: { key: keyof NotificationBuckets; delay?: string }[] = [
  { key: 'expired' },
  { key: 'today', delay: '50ms' },
  { key: 'tomorrow', delay: '100ms' },
  { key: 'in2Days', delay: '150ms' },
  { key: 'inWeek', delay: '200ms' },
];

const SENT_REMOVAL_DELAY_MS = 2 * 60 * 1000; // 2 minutes

const INSTANT_FIELD_BASE =
  'h-10 w-full rounded-[12px] border border-ios-gray-300 bg-white/80 px-3 py-2 text-[15px] font-medium text-ios-gray-900 shadow-ios-sm backdrop-blur-xl transition-all placeholder:text-ios-gray-500 dark:border-[#38383d] dark:bg-[#1c1c1e]/80 dark:text-white dark:placeholder:text-ios-gray-400 ios-focus-ring';

const IOS_FONT_STACK = "-apple-system, 'SF Pro Text', 'SF Pro Display', 'Helvetica Neue', Helvetica, Arial, sans-serif";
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
  notificationsOverride,
  onDetailVisibilityChange,
  detailCloseSignal,
  sentReminders,
  onSetSentReminders,
}: NotificationPageProps) {
  const allNotifications = useMemo(
    () =>
      notificationsOverride
        ? [...notificationsOverride]
        : collectExpiringNotifications(yearDataList),
    [notificationsOverride, yearDataList]
  );

  const notifications = useMemo<NotificationListItem[]>(() => {
    const mapped: NotificationListItem[] = [];

    const formatVehicle = (v: string) => v.replace(/\s+/g, '').toUpperCase();
    const successSentKeys = new Set<string>();
    (sentReminders || []).forEach((reminder) => {
      if (reminder.deliveryStatus === 'success') {
        const key = `${formatVehicle(reminder.vehicleNumber)}::${reminder.recordType}::${reminder.expiryDateISO}`;
        successSentKeys.add(key);
      }
    });

    allNotifications.forEach(notification => {
      const expiryDate = new Date(notification.expiryDate);
      if (Number.isNaN(expiryDate.getTime())) {
        return;
      }

      const vehicleNumber = notification.record.vehicleNumber.trim().toUpperCase();
      const daysUntilExpiry = notification.daysUntilExpiry;

      const key = `${formatVehicle(vehicleNumber)}::${notification.type}::${notification.expiryDate}`;
      if (successSentKeys.has(key)) {
        return;
      }

      const status =
        notification.type === 'pending'
          ? resolvePendingStatus(notification)
          : getStatusFromDays(daysUntilExpiry);
      if (!status) {
        return;
      }
      const recordEntry = notification.record[notification.type] as { notes?: string } | undefined;
      const recordNotes = typeof recordEntry?.notes === 'string' ? recordEntry.notes.trim() : '';

      mapped.push({
        id: `${notification.record.id}-${notification.type}`,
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
  }, [allNotifications]);

  const buckets = useMemo<NotificationBuckets>(() => {
    const grouped: NotificationBuckets = {
      expired: [],
      today: [],
      tomorrow: [],
      in2Days: [],
      inWeek: [],
    };

    notifications.forEach(notification => {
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
  const expiredCount = buckets.expired.length;
  const dueSoonCount = buckets.today.length + buckets.tomorrow.length + buckets.in2Days.length;
  const pendingFeesCount = notifications.filter(item => item.recordType === 'pending').length;

  const [selectedNotification, setSelectedNotification] = useState<NotificationListItem | null>(null);
  const [sentSearchQuery, setSentSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'active' | 'sent'>('active');
  const [isDesktopLayout, setIsDesktopLayout] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false
  );
  const lastDetailCloseSignalRef = useRef(detailCloseSignal);
  const [detailCloseTrigger, setDetailCloseTrigger] = useState<number | undefined>(undefined);
  const [bucketPendingClear, setBucketPendingClear] = useState<keyof NotificationBuckets | null>(null);
  const [isGlobalClearConfirmOpen, setIsGlobalClearConfirmOpen] = useState(false);
  const [isSentClearAllConfirmOpen, setIsSentClearAllConfirmOpen] = useState(false);
  const [dayPendingClear, setDayPendingClear] = useState<string | null>(null); // dateKey of the day to clear
  const removalTimersRef = useRef<Map<string, number>>(new Map());
  const PENDING_REMOVALS_KEY = 'pendingNotificationRemovals';

  type PendingRemoval = { id: string; dueAt: number };

  const loadPendingRemovals = (): PendingRemoval[] => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(PENDING_REMOVALS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as PendingRemoval[];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Failed to load pending removals', e);
      return [];
    }
  };

  const savePendingRemovals = (items: PendingRemoval[]) => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(PENDING_REMOVALS_KEY, JSON.stringify(items));
    } catch (e) {
      console.error('Failed to save pending removals', e);
    }
  };

  const addPendingRemoval = (id: string, dueAt: number) => {
    const list = loadPendingRemovals();
    const next = list.filter(i => i.id !== id).concat({ id, dueAt });
    savePendingRemovals(next);
  };

  const removePendingRemoval = (id: string) => {
    const list = loadPendingRemovals();
    const next = list.filter(i => i.id !== id);
    savePendingRemovals(next);
  };
  const normalizedSentQuery = sentSearchQuery.trim().toLowerCase();

  const filteredSentReminders = useMemo(() => {
    if (!normalizedSentQuery) {
      return sentReminders;
    }
    return sentReminders.filter(reminder => {
      const haystack = [
        reminder.vehicleNumber,
        reminder.clientName,
        reminder.documentType,
        reminder.notes ?? '',
        reminder.channel,
        reminder.amount ?? '',
        reminder.recordType,
        reminder.phoneNumber ?? '',
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedSentQuery);
    });
  }, [normalizedSentQuery, sentReminders]);

  const groupedSentReminders = useMemo(() => {
    if (!filteredSentReminders.length) {
      return [] as { dateKey: string; label: string; items: SentReminderEntry[] }[];
    }
    const groups = new Map<string, { label: string; items: SentReminderEntry[] }>();
    filteredSentReminders.forEach(entry => {
      const groupDate = normalizeDay(new Date(entry.sentAt));
      const key = groupDate.toISOString();
      if (!groups.has(key)) {
        groups.set(key, { label: describeSentGroupLabel(groupDate), items: [] });
      }
      groups.get(key)!.items.push(entry);
    });
    return Array.from(groups.entries()).map(([dateKey, value]) => ({ dateKey, ...value }));
  }, [filteredSentReminders]);

  const openDetail = useCallback((notification: NotificationListItem) => {
    setDetailCloseTrigger(undefined);
    setSelectedNotification(notification);
  }, []);

  const closeDetail = useCallback(() => {
    setSelectedNotification(null);
    setDetailCloseTrigger(undefined);
  }, []);

  const formatVehicleNumber = useCallback((value: string) => value.trim().toUpperCase(), []);

  const applySignaturePlaceholder = useCallback(
    (value: string) => value.replace(/\[(?:Company )?Signature\]/g, signature),
    [signature]
  );

  const markNotificationsAsNotified = useCallback(
    (items: ExpiryNotification[]) => {
      if (!items.length) {
        return;
      }

      const keysToMark = new Set(items.map(item => `${item.record.id}::${item.type}`));

      const updatedYearData = yearDataList.map(year => {
        let yearChanged = false;
        const updatedRecords = year.records.map(record => {
          let recordChanged = false;
          const nextRecord = { ...record };

          RECORD_TYPES.forEach(type => {
            const entry = (record as Record<string, any>)[type];
            if (!entry) {
              return;
            }
            const key = `${record.id}::${type}`;
            if (!keysToMark.has(key)) {
              return;
            }
            if (entry.notified) {
              return;
            }
            (nextRecord as Record<string, any>)[type] = {
              ...entry,
              notified: true,
            };
            recordChanged = true;
          });

          if (recordChanged) {
            yearChanged = true;
            return nextRecord;
          }

          return record;
        });

        if (yearChanged) {
          return {
            ...year,
            records: updatedRecords,
          };
        }

        return year;
      });

      onUpdateYearData(updatedYearData);
      // cleanup any pending removal entries for the affected notifications
      items.forEach(it => {
        const id = `${it.record.id}-${it.type}`;
        removePendingRemoval(id);
        const timer = removalTimersRef.current.get(id);
        if (timer) {
          window.clearTimeout(timer);
          removalTimersRef.current.delete(id);
        }
      });
    },
    [yearDataList, onUpdateYearData]
  );

  const cancelRemovalTimer = useCallback((id: string) => {
    const timerId = removalTimersRef.current.get(id);
    if (timerId) {
      window.clearTimeout(timerId);
      removalTimersRef.current.delete(id);
    }
  }, []);

  const scheduleRemovalAfterSend = useCallback(
    (item: NotificationListItem) => {
      cancelRemovalTimer(item.id);
      const dueAt = Date.now() + SENT_REMOVAL_DELAY_MS;
      // persist pending removal so other sessions or a restart can process it
      addPendingRemoval(item.id, dueAt);
      const timerId = window.setTimeout(() => {
        try {
          markNotificationsAsNotified([item.source]);
        } finally {
          removalTimersRef.current.delete(item.id);
          removePendingRemoval(item.id);
          setSelectedNotification(previous => (previous?.id === item.id ? null : previous));
        }
      }, SENT_REMOVAL_DELAY_MS);
      removalTimersRef.current.set(item.id, timerId);
    },
    [cancelRemovalTimer, markNotificationsAsNotified]
  );

  const recordSentReminder = useCallback(
    (item: NotificationListItem, channel: SendChannel, deliveryStatus?: SentReminderEntry['deliveryStatus'], skipRemoval: boolean = false) => {
      const timestamp = Date.now();
      const expiryISO = item.expiryDate instanceof Date ? item.expiryDate.toISOString().slice(0, 10) : '';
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
        deliveryStatus,
      };
      onSetSentReminders(previous => [reminderEntry, ...previous]);
      if (!skipRemoval) {
        scheduleRemovalAfterSend(item);
      }
      setViewMode('sent');
    },
    [onSetSentReminders, scheduleRemovalAfterSend]
  );

  const sendWhatsAppMessage = useCallback(
    async (notification: ExpiryNotification, item?: NotificationListItem): Promise<boolean> => {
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

      const phoneWithCode = phone.startsWith('91') ? phone : `91${phone}`;

      // ── Try OpenWA API first (desktop / Electron) ──────────────────────────
      const rawUrl = (settings?.whatsappAutomateUrl || '').replace(/\/$/, '');
      const serverUrl = (rawUrl && !rawUrl.includes('railway.app')) ? rawUrl : DEFAULT_OPENWA_SERVER_URL;
      const apiKey = settings?.whatsappAutomateApiKey || getElectronOpenWAConfig().apiKey || '';
      const isDesktopApp = typeof window !== 'undefined' && !!(window as any).electronAPI;
      // On desktop: always try OpenWA. On web: only if URL is explicitly configured.
      const openwaEnabled = isDesktopApp || !!rawUrl;

      if (openwaEnabled) {
        try {
          const health = await fetch(`${serverUrl}/api/health`, {
            signal: AbortSignal.timeout(2000),
          }).catch(() => null);

          if (health?.ok) {
            const result = await sendAutomatedWhatsApp(phoneWithCode, message, {
              enabled: true,
              url: serverUrl,
              apiKey,
              sessionId: settings?.whatsappAutomateSessionId || 'default',
            });
            if (item) {
              recordSentReminder(item, 'whatsapp', result.status);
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
    [templates, applySignaturePlaceholder, formatVehicleNumber, settings, recordSentReminder]
  );

  const sendSMSMessage = useCallback(
    (notification: ExpiryNotification) => {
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
    [templates, applySignaturePlaceholder, formatVehicleNumber]
  );

  const handleRemove = useCallback(
    (item: NotificationListItem) => {
      markNotificationsAsNotified([item.source]);
      setSelectedNotification(previous => (previous?.id === item.id ? null : previous));
      setDetailCloseTrigger(undefined);
      cancelRemovalTimer(item.id);
    },
    [markNotificationsAsNotified, cancelRemovalTimer]
  );

  const clearAllNotifications = useCallback(() => {
    if (!notifications.length) {
      return;
    }
    markNotificationsAsNotified(notifications.map(item => item.source));
    setSelectedNotification(null);
    setDetailCloseTrigger(undefined);
    notifications.forEach(item => cancelRemovalTimer(item.id));
  }, [notifications, markNotificationsAsNotified, cancelRemovalTimer]);

  const requestBucketClear = useCallback(
    (bucket: keyof NotificationBuckets) => {
      if (!(buckets[bucket]?.length)) {
        return;
      }
      setBucketPendingClear(bucket);
    },
    [buckets]
  );

  const handleConfirmBucketClear = useCallback(() => {
    if (!bucketPendingClear) {
      return;
    }
    const items = buckets[bucketPendingClear] ?? [];
    if (items.length) {
      markNotificationsAsNotified(items.map(item => item.source));
      setSelectedNotification(previous =>
        previous && items.some(item => item.id === previous.id) ? null : previous
      );
      items.forEach(item => cancelRemovalTimer(item.id));
    }
    setBucketPendingClear(null);
  }, [bucketPendingClear, buckets, markNotificationsAsNotified]);

  const handleWhatsApp = useCallback(
    async (item: NotificationListItem) => {
      // sendWhatsAppMessage returns true if OpenWA handled it (already called recordSentReminder)
      // returns false if fallback link was used (we need to record manually but skip removal)
      const usedOpenWA = await sendWhatsAppMessage(item.source, item);
      if (!usedOpenWA) {
        recordSentReminder(item, 'whatsapp', undefined, true); // skipRemoval = true for smartphone fallback link
      }
    },
    [sendWhatsAppMessage, recordSentReminder]
  );

  const handleMessage = useCallback(
    (item: NotificationListItem) => {
      sendSMSMessage(item.source);
      recordSentReminder(item, 'sms', undefined, true); // skipRemoval = true for SMS sends
    },
    [sendSMSMessage, recordSentReminder]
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

  useEffect(() => {
    return () => {
      removalTimersRef.current.forEach(timerId => window.clearTimeout(timerId));
      removalTimersRef.current.clear();
    };
  }, []);

  // On mount, restore any pending removals persisted earlier and schedule them.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const pending = loadPendingRemovals();
    if (!pending.length) return;

    pending.forEach(entry => {
      // if already scheduled, skip
      if (removalTimersRef.current.has(entry.id)) return;
      const remaining = entry.dueAt - Date.now();
      // find the corresponding NotificationListItem to mark later
      const item = notifications.find(n => n.id === entry.id);
      if (!item) {
        // no matching notification; cleanup pending entry
        removePendingRemoval(entry.id);
        return;
      }
      if (remaining <= 0) {
        // due already, apply immediately
        try {
          markNotificationsAsNotified([item.source]);
        } finally {
          removePendingRemoval(entry.id);
        }
        return;
      }
      const timerId = window.setTimeout(() => {
        try {
          markNotificationsAsNotified([item.source]);
        } finally {
          removalTimersRef.current.delete(entry.id);
          removePendingRemoval(entry.id);
          setSelectedNotification(previous => (previous?.id === entry.id ? null : previous));
        }
      }, remaining);
      removalTimersRef.current.set(entry.id, timerId);
    });
  }, [notifications, markNotificationsAsNotified]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const mediaQuery = window.matchMedia('(min-width: 1024px)');
    const handleChange = (event: MediaQueryListEvent) => {
      setIsDesktopLayout(event.matches);
    };
    setIsDesktopLayout(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => {
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, []);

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

  const shouldShowActiveSection = isDesktopLayout || viewMode === 'active';
  const shouldShowSentSection = isDesktopLayout || viewMode === 'sent';

  // Unified transition constant for panel and segmented indicator
  const PANEL_ANIM_TRANSITION = { type: 'spring', stiffness: 500, damping: 40, mass: 0.8 } as const;

  // swipe/drag-based tab switching removed — tabs switch views via clicks only

  const renderActiveSection = () => (
    <section className="space-y-4 lg:space-y-5 lg:pr-6 h-full">
      <div className="px-2 pt-2 pb-3 sm:px-4 lg:px-0">
        <div
          className="grid grid-cols-3 gap-2"
          data-tour-id="tour-notifications-summary"
          style={{ paddingTop: totalNotifications === 0 ? '16px' : undefined }}
        >
          <div className="rounded-[10px] border border-[#FF3B30]/20 bg-[#FF3B30]/10 px-2.5 py-2 transition-all duration-200 active:scale-95 dark:border-[#FF453A]/30 dark:bg-[#FF453A]/20">
            <div className="mb-0.5 flex items-center gap-1.5">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#FF3B30"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="dark:stroke-[#FF453A]"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <div className="text-[20px] text-[#FF3B30] dark:text-[#FF453A]" style={{ fontWeight: 700, letterSpacing: '-0.5px' }}>
                {expiredCount}
              </div>
            </div>
            <div className="text-[10px] text-[#FF3B30] dark:text-[#FF453A]" style={{ fontWeight: 600 }}>
              Expired
            </div>
          </div>
          <div className="rounded-[10px] border border-[#FF9500]/20 bg-[#FF9500]/10 px-2.5 py-2 transition-all duration-200 active:scale-95 dark:border-[#FF9F0A]/30 dark:bg-[#FF9F0A]/20">
            <div className="mb-0.5 flex items-center gap-1.5">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#FF9500"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="dark:stroke-[#FF9F0A]"
              >
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              <div className="text-[20px] text-[#FF9500] dark:text-[#FF9F0A]" style={{ fontWeight: 700, letterSpacing: '-0.5px' }}>
                {dueSoonCount}
              </div>
            </div>
            <div className="text-[10px] text-[#FF9500] dark:text-[#FF9F0A]" style={{ fontWeight: 600 }}>
              Due Soon
            </div>
          </div>
          <div className="rounded-[10px] border border-[#007AFF]/20 bg-[#007AFF]/10 px-2.5 py-2 transition-all duration-200 active:scale-95 dark:border-[#0A84FF]/30 dark:bg-[#0A84FF]/20">
            <div className="mb-0.5 flex items-center gap-1.5">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 512" width="14" height="14" className="fill-[#007AFF] dark:fill-[#0A84FF]">
                <path d="M.0022 64C.0022 46.33 14.33 32 32 32H288C305.7 32 320 46.33 320 64C320 81.67 305.7 96 288 96H231.8C241.4 110.4 248.5 126.6 252.4 144H288C305.7 144 320 158.3 320 176C320 193.7 305.7 208 288 208H252.4C239.2 266.3 190.5 311.2 130.3 318.9L274.6 421.1C288.1 432.2 292.3 452.2 282 466.6C271.8 480.1 251.8 484.3 237.4 474L13.4 314C2.083 305.1-2.716 291.5 1.529 278.2C5.774 264.1 18.09 256 32 256H112C144.8 256 173 236.3 185.3 208H32C14.33 208 .0022 193.7 .0022 176C.0022 158.3 14.33 144 32 144H185.3C173 115.7 144.8 96 112 96H32C14.33 96 .0022 81.67 .0022 64V64z" />
              </svg>
              <div className="text-[20px] text-[#007AFF] dark:text-[#0A84FF]" style={{ fontWeight: 700, letterSpacing: '-0.5px' }}>
                {pendingFeesCount}
              </div>
            </div>
            <div className="text-[10px] text-[#007AFF] dark:text-[#0A84FF]" style={{ fontWeight: 600 }}>
              Pending Fees
            </div>
          </div>
        </div>
      </div>

      <div className="px-2 pt-0 pb-6 sm:px-4 lg:px-0">
        <div data-tour-id="tour-notifications-list">
          {totalNotifications === 0 ? (
          <div className="mt-20 rounded-[14px] bg-white p-10 text-center dark:bg-[#1c1c1e]">
            <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800">
              <Bell className="h-8 w-8 text-gray-400 dark:text-gray-500" strokeWidth={2} />
            </div>
            <h3 className="mb-1 text-[17px] text-gray-900 dark:text-white" style={{ fontWeight: 600 }}>
              No Notifications
            </h3>
            <p className="text-[15px] text-gray-500 dark:text-gray-400" style={{ fontWeight: 400 }}>
              All documents are up to date
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {STATUS_ORDER.map(({ key }) => {
              const items = buckets[key];
              if (!items.length) {
                return null;
              }

              return (
                <div key={key}>
                  <div className="mb-1.5 flex items-center justify-between px-2 sm:px-3">
                    <h2 className="text-[13px] text-gray-500" style={{ fontWeight: 600 }}>
                      {SECTION_TITLES[key]}
                    </h2>
                    <button
                      type="button"
                      onClick={() => requestBucketClear(key)}
                      className="text-[12px] font-semibold text-ios-blue transition-opacity active:opacity-40 dark:text-[#0A84FF]"
                    >
                      Clear All
                    </button>
                  </div>
                  <div className="bg-white rounded-[14px] overflow-hidden divide-y divide-gray-100/50 border border-black/5 shadow-[0_8px_24px_-18px_rgba(0,0,0,0.45)] dark:bg-[#18181c] dark:divide-white/8 dark:border-white/10 dark:shadow-[0_16px_32px_-24px_rgba(0,0,0,0.9)]">
                    <AnimatePresence initial={false} mode="popLayout">
                      {items.map(notification => (
                        <motion.div
                          key={notification.id}
                          layout="position"
                          initial={{ opacity: 0, x: 42 }}
                          animate={{ opacity: 1, x: 0 }}
                          exit={{ opacity: 0, x: -110 }}
                          transition={{
                            duration: 0.34,
                            ease: [0.22, 1, 0.36, 1],
                            layout: { type: 'spring', stiffness: 320, damping: 32 },
                          }}
                        >
                          <NotificationItem
                            notification={notification}
                            onClick={() => openDetail(notification)}
                            onWhatsApp={handleWhatsApp}
                            onMessage={handleMessage}
                            onRemove={handleRemove}
                          />
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </div>
    </section>
  );

  const renderSentSection = () => {
    const hasHistory = sentReminders.length > 0;
    const hasFilteredResults = filteredSentReminders.length > 0;

    return (
      <section
        data-tour-id="tour-notifications-sent"
        className="space-y-3 lg:space-y-4 lg:border-l lg:border-black/10 lg:pl-8 dark:lg:border-white/10 h-full"
        style={{ fontFamily: IOS_FONT_STACK }}
      >
        <div className="px-2 mt-4 flex items-center justify-between sm:px-4 lg:px-0 lg:mt-2">
          <span className="text-[14px] font-semibold tracking-wide text-gray-600 dark:text-gray-400">
            Sent reminders
          </span>
          {sentReminders.length > 0 && (
            <button
              type="button"
              onClick={() => setIsSentClearAllConfirmOpen(true)}
              className="text-[13px] font-semibold text-ios-blue transition-opacity active:opacity-40 dark:text-[#0A84FF]"
            >
              Clear All
            </button>
          )}
        </div>
        <div className="px-2 pt-0 pb-10 sm:px-4 lg:px-0 lg:pt-0">
          <div className="mb-4 lg:mb-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ios-gray-500 dark:text-ios-gray-400" />
              <input
                type="text"
                value={sentSearchQuery}
                onChange={event => setSentSearchQuery(event.target.value)}
                placeholder="Search sent reminders"
                className={`${INSTANT_FIELD_BASE} pr-10`}
                aria-label="Search sent reminders"
              />
              {sentSearchQuery && (
                <button
                  type="button"
                  aria-label="Clear sent reminders search"
                  onClick={() => setSentSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/5 p-1 text-ios-gray-500 transition hover:bg-black/10 active:scale-95 dark:bg-white/10 dark:text-ios-gray-300"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          {!hasHistory ? (
            <div className="mt-4 rounded-[14px] bg-white p-8 text-center dark:bg-[#1c1c1e] lg:mt-0">
              <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-[#0A84FF]/10 dark:bg-[#0A84FF]/20">
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#0A84FF"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="dark:stroke-[#0A84FF]"
                >
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              </div>
              <h3 className="mb-1 text-[17px] text-gray-900 dark:text-white" style={{ fontWeight: 600 }}>
                No sent reminders yet
              </h3>
              <p className="text-[15px] text-gray-500 dark:text-gray-400" style={{ fontWeight: 400 }}>
                Send a reminder and it will appear here.
              </p>
            </div>
          ) : !hasFilteredResults ? (
            <div className="rounded-[14px] border border-black/5 bg-white p-6 text-center text-[14px] text-gray-600 shadow-[0_10px_28px_-18px_rgba(0,0,0,0.45)] dark:border-white/10 dark:bg-[#18181c] dark:text-gray-300 dark:shadow-[0_18px_32px_-24px_rgba(0,0,0,0.9)]">
              No sent reminders match "{sentSearchQuery}".
            </div>
          ) : (
            <div className="rounded-[14px] border border-black/5 bg-white shadow-[0_10px_28px_-18px_rgba(0,0,0,0.45)] dark:border-white/10 dark:bg-[#18181c] dark:shadow-[0_18px_32px_-24px_rgba(0,0,0,0.9)]">
              {groupedSentReminders.map((group, groupIndex) => (
                <div
                  key={group.dateKey}
                  className={groupIndex > 0 ? 'border-t border-black/5 dark:border-white/5' : undefined}
                >
                  <div className="px-4 pt-4 pb-2 flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 dark:text-gray-500">
                      {group.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDayPendingClear(group.dateKey)}
                      className="text-[12px] font-semibold text-ios-blue transition-opacity active:opacity-40 dark:text-[#0A84FF]"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="divide-y divide-gray-100/60 dark:divide-white/10">
                    {group.items.map(reminder => {
                      const isDark = typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false;
                      const statusColorMap: Record<NotificationStatus, { light: string; dark: string }> = {
                        expired: { light: '#FF3B30', dark: '#FF453A' },
                        today: { light: '#FF9500', dark: '#FF9F0A' },
                        tomorrow: { light: '#FFCC00', dark: '#FFD60A' },
                        in2days: { light: '#007AFF', dark: '#0A84FF' },
                        inweek: { light: '#34C759', dark: '#32D74B' },
                      };
                      const palette = statusColorMap[reminder.status] ?? { light: '#8E8E93', dark: '#98989D' };
                      const statusColor = isDark ? palette.dark : palette.light;
                      const reminderExpiryLabel =
                        formatMessageDate(reminder.expiryDateISO) ??
                        (reminder.expiryDateISO ? new Date(reminder.expiryDateISO).toLocaleDateString('en-IN') : '');

                      return (
                        <div key={reminder.id} className="flex items-start gap-3 px-2 py-3">
                          <div
                            className="mt-1 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full"
                            style={{ backgroundColor: `${statusColor}14` }}
                          >
                            <svg
                              width="18"
                              height="18"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke={statusColor}
                              strokeWidth="2.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M20 6L9 17l-5-5" />
                            </svg>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="inline-flex items-center rounded-md px-2 py-0.5 text-[13px] uppercase"
                                style={{
                                  backgroundColor: `${statusColor}16`,
                                  color: statusColor,
                                  fontWeight: 700,
                                  letterSpacing: '0.3px',
                                }}
                              >
                                {reminder.vehicleNumber}
                              </span>
                              <span className="truncate text-[13px] text-gray-900 dark:text-white" style={{ fontWeight: 600 }}>
                                {reminder.clientName}
                              </span>
                              <span className="text-[11px] text-gray-400 dark:text-gray-600">•</span>
                              <span className="text-[12px] text-gray-600 dark:text-gray-400" style={{ fontWeight: 500 }}>
                                {reminder.documentType}
                              </span>
                                                         <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-gray-500 dark:text-gray-400">
                              <span className="font-semibold text-[#0A84FF] dark:text-[#0A84FF]">
                                Sent via {reminder.channel === 'whatsapp' ? 'WhatsApp' : 'SMS'}
                              </span>

                              {reminder.channel === 'whatsapp' && reminder.deliveryStatus && (
                                <>
                                  <span className="text-[11px] text-gray-400 dark:text-gray-600">•</span>
                                  <span
                                    className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                      reminder.deliveryStatus === 'success'
                                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400'
                                        : reminder.deliveryStatus === 'failed_no_whatsapp'
                                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-400 font-extrabold animate-pulse'
                                        : 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400'
                                    }`}
                                  >
                                    {reminder.deliveryStatus === 'success' && 'Auto-Sent Success'}
                                    {reminder.deliveryStatus === 'failed_no_whatsapp' && 'No WhatsApp (Call Client!)'}
                                    {reminder.deliveryStatus === 'failed_error' && 'Auto-Send Failed'}
                                  </span>

                                  {reminder.deliveryStatus === 'failed_no_whatsapp' && reminder.phoneNumber && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        window.open(`tel:${reminder.phoneNumber?.replace(/\D/g, '')}`, '_self');
                                      }}
                                      className="inline-flex items-center gap-1 rounded bg-[#0A84FF] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-blue-600 transition-colors"
                                    >
                                      <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h2a2 2 0 012 2v2.5a2 2 0 01-.2 1l-1.5 2a11.022 11.022 0 005.5 5.5l2-1.5a2 2 0 011-.2H20a2 2 0 012 2V20a2 2 0 01-2 2h-2C9.003 22 2 14.997 2 6V5z" />
                                      </svg>
                                      Call
                                    </button>
                                  )}
                                </>
                              )}

                              <span className="text-[11px] text-gray-400 dark:text-gray-600">•</span>
                              <span>{formatSentTime(reminder.sentAt)}</span>
                              <span className="text-[11px] text-gray-400 dark:text-gray-600">•</span>
                              <span className="text-gray-600 dark:text-gray-400">{reminderExpiryLabel}</span>
                              {reminder.amount && (
                                <>
                                  <span className="text-[11px] text-gray-400 dark:text-gray-600">•</span>
                                  <span className="font-semibold text-[#FF3B30]">₹{reminder.amount}</span>
                                </>
                              )}
                            </div>            </div>
                            {reminder.notes && (
                              <p className="mt-1 line-clamp-2 text-[12px] text-gray-500 dark:text-gray-400" style={{ fontWeight: 400 }}>
                                {reminder.notes}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    );
  };

  return (
    <div className="h-full overflow-y-auto no-scrollbar bg-[#f2f2f7] dark:bg-[#08080b]">
      <div
        data-tour-id="tour-notifications-header"
        className={`sticky top-0 z-10 border-b border-black/8 backdrop-blur-2xl transition-all duration-300 dark:border-white/8 ${
          isDetailOpen ? 'bg-white/40 saturate-150 dark:bg-[#04040a]/80' : 'bg-white/85 dark:bg-[#04040a]/95'
        }`}
      >
        <div className="px-4 py-2 sm:px-6 lg:px-10">
          <div className="flex w-full flex-wrap items-center justify-between gap-4 lg:mx-0">
            <div className="flex items-center gap-4">
              <h1 className="text-[28px] font-semibold tracking-tight text-ios-gray-900 dark:text-white lg:text-[36px] lg:mt-3">Notifications</h1>
              {/* Mobile tab selector (Active / Sent) will be rendered below header */}
            </div>

            {shouldShowActiveSection && totalNotifications > 0 && (
              <button
                onClick={() => setIsGlobalClearConfirmOpen(true)}
                className="text-[15px] font-medium text-ios-blue transition-opacity active:opacity-40 dark:text-[#0A84FF] lg:mt-3"
              >
                Clear All
              </button>
            )}
          </div>
        </div>
      </div>

          {/* Mobile segmented control (Active / Sent) */}
          <div className="pt-1.5 pb-1 px-4 sm:px-6 lg:px-10 lg:hidden">
              <div className="segmented-control-container mt-2" role="tablist" aria-label="Switch notifications view" data-colors-mode={(typeof document !== 'undefined' && document.documentElement.dataset.colorsMode === 'dark') ? 'IC-dark' : 'IC-light'}>
              {[
                { id: 'active', label: 'Active Notifications' },
                { id: 'sent', label: 'Sent Notifications' },
              ].map(seg => {
                const isActive = viewMode === seg.id;
                return (
                  <button
                    key={seg.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setViewMode(seg.id as 'active' | 'sent')}
                    className="segmented-control-tab"
                  >
                    {isActive && (
                      <motion.span
                        layoutId={`notifications-seg-indicator`}
                        transition={PANEL_ANIM_TRANSITION}
                        className="segmented-control-indicator"
                      />
                    )}

                    <span className={`segmented-control-label ${isActive ? 'segmented-control-label-active' : ''}`}>
                      {seg.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="px-2 pt-0 pb-10 sm:px-4 lg:px-8 lg:pt-4">
        <div className="flex flex-col gap-8 lg:grid lg:grid-cols-2 lg:gap-12 lg:items-stretch">
          {isDesktopLayout ? (
            <>
              {shouldShowActiveSection && renderActiveSection()}
              {shouldShowSentSection && renderSentSection()}
            </>
          ) : (
            <div className="relative min-h-[60vh] overflow-hidden">
              {/* Swipeable two-panel container for continuous swipe between Active and Sent */}
              <motion.div
                className="flex w-[200%]"
                animate={{ x: viewMode === 'active' ? '0%' : '-50%' }}
                transition={PANEL_ANIM_TRANSITION}
              >
                <div className="w-1/2 pr-0">{renderActiveSection()}</div>
                <div className="w-1/2 pl-0">{renderSentSection()}</div>
              </motion.div>
            </div>
          )}
        </div>
      </div>

      <div className="h-6" />

      {selectedNotification && (
        <NotificationDetail
          notification={selectedNotification}
          onClose={closeDetail}
          onRemove={notification => {
            handleRemove(notification);
            closeDetail();
          }}
          onWhatsApp={handleWhatsApp}
          onMessage={handleMessage}
          closeSignal={detailCloseTrigger}
        />
      )}

      <ConfirmationModal
        isOpen={isGlobalClearConfirmOpen}
        onClose={() => setIsGlobalClearConfirmOpen(false)}
        onConfirm={() => {
          clearAllNotifications();
          setIsGlobalClearConfirmOpen(false);
        }}
        title="Clear All"
        message="Remove each and every notification? This action cannot be undone."
        confirmText="Clear"
        cancelText="Keep"
      />

      <ConfirmationModal
        isOpen={bucketPendingClear !== null}
        onClose={() => setBucketPendingClear(null)}
        onConfirm={handleConfirmBucketClear}
        title={bucketPendingClear ? `Clear ${SECTION_TITLES[bucketPendingClear]}` : 'Clear Notifications'}
        message={bucketPendingClear ? `Remove all ${SECTION_TITLES[bucketPendingClear].toLowerCase()} notifications? This action cannot be undone.` : ''}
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
        title="Clear All Sent Reminders"
        message="Remove the entire sent reminder history? This cannot be undone."
        confirmText="Clear All"
        cancelText="Keep"
      />

      <ConfirmationModal
        isOpen={dayPendingClear !== null}
        onClose={() => setDayPendingClear(null)}
        onConfirm={() => {
          if (!dayPendingClear) return;
          // Remove all entries whose normalised day matches the dateKey
          onSetSentReminders(prev =>
            prev.filter(r => normalizeDay(new Date(r.sentAt)).toISOString() !== dayPendingClear)
          );
          setDayPendingClear(null);
        }}
        title="Clear Day"
        message={`Remove all sent reminders for ${dayPendingClear ? groupedSentReminders.find(g => g.dateKey === dayPendingClear)?.label ?? 'this day' : 'this day'}? This cannot be undone.`}
        confirmText="Clear"
        cancelText="Keep"
      />

    </div>
  );
}
