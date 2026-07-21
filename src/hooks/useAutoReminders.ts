import { useEffect, useRef, useCallback } from 'react';
import { ExpiryNotification, showNotification } from '../utils/notifications';
import { SentReminderEntry, Settings } from '../types';
import { sendAutomatedWhatsApp, WhatsAppAutomateConfig } from '../services/whatsappAutomate';
import { formatMessageDate } from '../utils/template';

// Helper to normalise vehicle numbers for consistent key matching
const formatVehicle = (v: string) => v.replace(/\s+/g, '').toUpperCase();

const getSentReminderKey = (vehicle: string, type: string, expiryISO: string) => {
  return `${formatVehicle(vehicle)}::${type}::${expiryISO}`;
};

export const useAutoReminders = (
  enabled: boolean,
  expiringNotifications: ExpiryNotification[],
  sentReminders: SentReminderEntry[],
  setSentReminders: (
    value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[]),
  ) => void,
  settings: Settings
) => {
  const sendingKeysRef = useRef<Set<string>>(new Set());
  const initialSendDoneRef = useRef(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const processCandidates = useCallback(async () => {
    if (!enabled) return;

    // Filter reminders in range 0 <= diffDays <= 7
    const autoSendCandidates = expiringNotifications.filter((item) => {
      return item.daysUntilExpiry >= 0 && item.daysUntilExpiry <= 7;
    });

    if (autoSendCandidates.length === 0) return;

    // Build a map of already processed reminders
    const sentMap = new Set<string>();
    sentReminders.forEach((reminder) => {
      if (reminder.channel === 'whatsapp') {
        sentMap.add(getSentReminderKey(reminder.vehicleNumber, reminder.recordType, reminder.expiryDateISO));
      }
    });

    const config: WhatsAppAutomateConfig = {
      enabled: settings.autoReminderEnabled ?? false,
      url: settings.whatsappAutomateUrl ?? 'http://localhost:2785',
      apiKey: settings.whatsappAutomateApiKey,
      sessionId: settings.whatsappAutomateSessionId,
      mock: settings.mockWhatsAppAutomate ?? false,
    };

    // Filter to only unsent candidates
    const unsent = autoSendCandidates.filter((candidate) => {
      const key = getSentReminderKey(candidate.record.vehicleNumber, candidate.type, candidate.expiryDate);
      return !sentMap.has(key) && !sendingKeysRef.current.has(key);
    });

    if (unsent.length === 0) return;

    console.log(`[AutoReminder] Found ${unsent.length} unsent reminders. Sending now...`);

    for (const candidate of unsent) {
      const { record, type, expiryDate, daysUntilExpiry } = candidate;
      const key = getSentReminderKey(record.vehicleNumber, type, expiryDate);

      // Double-check it's not being sent
      if (sendingKeysRef.current.has(key)) continue;
      sendingKeysRef.current.add(key);

      try {
        const vehicleNumberText = formatVehicle(record.vehicleNumber);
        const formattedDate = formatMessageDate(expiryDate) || expiryDate;

        // Populate template
        let message = settings.messageTemplates[type]
          .replace('[Client Name]', record.clientName)
          .replace('[Vehicle Number]', vehicleNumberText)
          .replace('[Expiry Date]', formattedDate)
          .replace('[Due Date]', formattedDate);

        // Apply signature
        const signature = settings.messageTemplates.signature;
        message = message.replace(/\[(?:Company )?Signature\]/g, signature);

        if (type === 'pending' && candidate.amount) {
          message = message.replace('[Amount]', `₹${candidate.amount}`);
        }

        const phone = record.phoneNumber?.replace(/\D/g, '');
        if (!phone) {
          console.warn('Auto-reminder: Missing phone number for vehicle', record.vehicleNumber);
          sendingKeysRef.current.delete(key);
          continue;
        }

        const phoneWithCode = phone.startsWith('91') ? phone : `91${phone}`;

        // Attempt sending message
        const result = await sendAutomatedWhatsApp(phoneWithCode, message, config);
        if (result.status !== 'success') {
          const sessionId = config.sessionId?.trim() || 'default';
          console.warn(
            `[AutoReminder] FAILED sending to ${phoneWithCode} via ${config.url}/api/sessions/${sessionId}/messages/send-text`,
            '\nStatus:', result.status,
            '\nError:', result.error
          );
        }

        // Map status number to friendly label
        let status: SentReminderEntry['status'] = 'inweek';
        if (daysUntilExpiry < 0) status = 'expired';
        else if (daysUntilExpiry === 0) status = 'today';
        else if (daysUntilExpiry === 1) status = 'tomorrow';
        else if (daysUntilExpiry === 2) status = 'in2days';

        const documentTypeLabel =
          type === 'insurance'
            ? 'Insurance'
            : type === 'puc'
            ? 'Pollution Certificate'
            : type === 'fitness'
            ? 'Fitness Certificate'
            : type === 'registration'
            ? 'Registration'
            : 'Pending Fees';

        const timestamp = Date.now();
        const reminderEntry: SentReminderEntry = {
          id: `auto-${record.id}-${type}-${timestamp}`,
          vehicleNumber: vehicleNumberText,
          clientName: record.clientName,
          documentType: documentTypeLabel,
          recordType: type,
          status,
          sentAt: timestamp,
          channel: 'whatsapp',
          expiryDateISO: expiryDate,
          amount: type === 'pending' ? candidate.amount : undefined,
          notes: (record[type] as any)?.notes ?? undefined,
          phoneNumber: record.phoneNumber,
          deliveryStatus: result.status,
          deliveryError: result.error,
        };

        // Add to sent reminders state (triggering sync to Firestore)
        setSentReminders((prev) => [reminderEntry, ...prev]);

        // Trigger local OS / Browser notification
        if (result.status === 'success') {
          showNotification(
            'WhatsApp Reminder Sent',
            `Auto-reminder sent to ${record.clientName} (${vehicleNumberText})`
          );
        } else if (result.status === 'failed_no_whatsapp') {
          showNotification(
            'Action Required: No WhatsApp',
            `Failed sending WhatsApp to ${record.clientName} (${vehicleNumberText}) - Number not on WhatsApp. CALL CLIENT!`
          );
        } else {
          showNotification(
            'WhatsApp Auto-send Failed',
            `Could not auto-send reminder to ${record.clientName} (${vehicleNumberText}): ${
              result.error || 'Server error'
            }`
          );
        }

        // Small delay between sends to avoid spamming the API
        await new Promise((resolve) => setTimeout(resolve, 1500));
      } catch (err) {
        console.error('Failed in auto-reminder processing for key', key, err);
      } finally {
        sendingKeysRef.current.delete(key);
      }
    }
  }, [enabled, expiringNotifications, sentReminders, setSentReminders, settings]);

  useEffect(() => {
    if (!enabled) {
      initialSendDoneRef.current = false;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    // On first enable / app startup: wait 15 seconds then auto-send
    if (!initialSendDoneRef.current) {
      const startupTimer = setTimeout(() => {
        console.log('[AutoReminder] 15s startup delay complete. Starting auto-send...');
        initialSendDoneRef.current = true;
        processCandidates();
      }, 15_000);

      // After initial send, check every 2 minutes for new candidates
      intervalRef.current = setInterval(() => {
        if (initialSendDoneRef.current) {
          processCandidates();
        }
      }, 2 * 60 * 1000);

      return () => {
        clearTimeout(startupTimer);
        if (intervalRef.current) {
          clearInterval(intervalRef.current);
          intervalRef.current = null;
        }
      };
    }
  }, [enabled, processCandidates]);
};
