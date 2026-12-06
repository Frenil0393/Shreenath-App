import { useEffect, useRef } from 'react';
import { ExpiryNotification, showNotification } from '../utils/notifications';
import { SentReminderEntry, Settings } from '../types';
import { dispatchReminder } from '../services/reminderQueue';
import { dispatchCandidates } from '../utils/reminderDispatch';
import { createReminderScheduler } from '../utils/reminderScheduler';
import { getOpenWAConnection } from '../services/openwaConnection';
import { resolveDesktopOpenWAApiKey, resolveDesktopOpenWAServerUrl } from '../utils/openwaConfig';

export const useAutoReminders = (
  enabled: boolean,
  expiringNotifications: ExpiryNotification[],
  sentReminders: SentReminderEntry[],
  setSentReminders: (value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[])) => void,
  settings: Settings,
) => {
  const current = useRef({ enabled, expiringNotifications, sentReminders, setSentReminders, settings });
  const scheduler = useRef<ReturnType<typeof createReminderScheduler>>();
  current.current = { enabled, expiringNotifications, sentReminders, setSentReminders, settings };
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const process = async () => {
      const candidates = dispatchCandidates(
        current.current.expiringNotifications,
        current.current.sentReminders,
        'auto',
        current.current.settings.notificationLeadDays ?? 7,
      );
      if (!candidates.length) return;
      const config = current.current.settings;
      if (!config.mockWhatsAppAutomate) {
        const resolvedUrl = resolveDesktopOpenWAServerUrl(config.whatsappAutomateUrl);
        const connection = await getOpenWAConnection({
          url: resolvedUrl,
          apiKey: resolveDesktopOpenWAApiKey(config.whatsappAutomateApiKey, resolvedUrl),
          sessionId: config.whatsappAutomateSessionId || 'default',
        });
        // Wait for linking/reconnection without turning every queued record into an error.
        if (!connection.ready || cancelled || !current.current.enabled) return;
      }
      for (const candidate of candidates) {
        if (cancelled || !current.current.enabled) break;
        try {
          const result = await dispatchReminder({
            candidate,
            settings: current.current.settings,
            history: () => current.current.sentReminders,
            cancelled: () =>
              cancelled ||
              !current.current.enabled ||
              !dispatchCandidates(
                current.current.expiringNotifications,
                current.current.sentReminders,
                'auto',
                current.current.settings.notificationLeadDays ?? 7,
              ).some(
                (n) =>
                  n.record.id === candidate.record.id &&
                  n.type === candidate.type &&
                  n.expiryDate === candidate.expiryDate,
              ),
            save: (entry) =>
              current.current.setSentReminders((prev) => [entry, ...prev.filter((e) => e.id !== entry.id)]),
          });
          if (result.entry?.deliveryStatus === 'success')
            showNotification('Reminder sent', candidate.record.clientName);
          else if (result.entry?.deliveryStatus === 'failed_no_whatsapp')
            showNotification('Call needed', candidate.record.clientName + ' has no WhatsApp account.');
        } catch (error) {
          console.warn('Automatic reminders paused until the shared connection is available.', error);
          break;
        }
      }
    };
    const runner = createReminderScheduler(process, (error) => {
      console.warn('Automatic reminders will retry after the connection recovers.', error);
    });
    scheduler.current = runner;
    runner.wake();
    const wake = () => runner.wake();
    window.addEventListener('online', wake);
    window.addEventListener('focus', wake);
    return () => {
      cancelled = true;
      runner.stop();
      scheduler.current = undefined;
      window.removeEventListener('online', wake);
      window.removeEventListener('focus', wake);
    };
  }, [enabled]);
  useEffect(() => {
    scheduler.current?.wake();
  }, [expiringNotifications, sentReminders, settings]);
};
