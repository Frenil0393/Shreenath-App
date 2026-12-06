import type { SentReminderEntry, YearData } from '../types';
import type { ExpiryNotification } from './notifications';
import { collectExpiringNotifications, notificationStatus } from './notifications';
import { reminderKey, reminderHandled } from './reminderState';

export const candidateKey = (item: ExpiryNotification) =>
  reminderKey(item.record.vehicleNumber, item.type, item.expiryDate);
export const entryKey = (item: SentReminderEntry) =>
  reminderKey(item.vehicleNumber, item.recordType, item.expiryDateISO);
export const blocksDispatch = (entry: SentReminderEntry) =>
  reminderHandled(entry) || entry.deliveryStatus === 'failed_no_whatsapp' || entry.deliveryUncertain;

/** Successful handoffs are terminal for this renewal, even if an older attempt arrives late during sync. */
export function dispatchOutcomes(history: SentReminderEntry[]) {
  const outcomes = new Map<string, SentReminderEntry>();
  for (const item of [...history].filter((e) => e.channel === 'whatsapp').sort((a, b) => b.sentAt - a.sentAt)) {
    const key = entryKey(item);
    const existing = outcomes.get(key);
    if (!existing || (reminderHandled(item) && !reminderHandled(existing))) outcomes.set(key, item);
  }
  return outcomes;
}

export function dispatchCandidates(
  items: ExpiryNotification[],
  history: SentReminderEntry[],
  mode: 'pending' | 'retry' | 'auto',
  leadDays = 7,
) {
  const outcomes = dispatchOutcomes(history);
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = candidateKey(item);
    if (seen.has(key) || item.record[item.type]?.notified) return false;
    seen.add(key);
    const status = notificationStatus(item.type, item.daysUntilExpiry, leadDays);
    if (!status || (status === 'expired' && mode !== 'retry')) return false;
    const previous = outcomes.get(key);
    if (previous && blocksDispatch(previous)) return false;
    if (mode === 'pending') return !previous;
    if (mode === 'retry') return previous?.deliveryStatus === 'failed_error';
    return !previous || Date.now() - previous.sentAt >= 120000;
  });
}

export function dispatchSummary(history: SentReminderEntry[], since = 0) {
  const entries = [...dispatchOutcomes(history).values()].filter((e) => e.sentAt >= since);
  const success = entries.filter((e) => e.deliveryStatus === 'success').length;
  const failedError = entries.filter((e) => e.deliveryStatus === 'failed_error').length;
  return {
    total: success + failedError,
    success,
    failedError,
    failedNoWA: entries.filter((e) => e.deliveryStatus === 'failed_no_whatsapp').length,
  };
}

/** Missing WhatsApp accounts stay here until called, including after midnight. */
export function reminderCallList(years: YearData[], history: SentReminderEntry[]) {
  const outcomes = dispatchOutcomes(history);
  return collectExpiringNotifications(years)
    .filter((n) => outcomes.get(candidateKey(n))?.deliveryStatus === 'failed_no_whatsapp')
    .map((n) => ({
      name: n.record.clientName,
      phone: n.record.phoneNumber || '',
      vehicle: n.record.vehicleNumber,
      document: outcomes.get(candidateKey(n))!.documentType,
      reason: 'No WhatsApp',
      item: { recordType: n.type, notification: n },
    }));
}
