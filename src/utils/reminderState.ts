import type { SentReminderEntry, YearData, RecordType } from '../types';

/** A renewal is a new reminder; spacing in a vehicle number is not. */
export const reminderKey = (vehicle: string, type: string, expiry: string) =>
  `${vehicle.replace(/\s+/g, '').toUpperCase()}::${type}::${expiry.slice(0, 10)}`;

// External apps cannot report delivery. A handoff leaves the due queue but stays
// explicitly unconfirmed in history. Failed API requests remain actionable.
export const reminderHandled = (entry: SentReminderEntry) =>
  !entry.deliveryStatus || entry.deliveryStatus === 'success' || entry.deliveryStatus === 'opened';

export const handledReminderKeys = (entries: SentReminderEntry[]) =>
  new Set(
    entries
      .filter(reminderHandled)
      .map((entry) => reminderKey(entry.vehicleNumber, entry.recordType, entry.expiryDateISO)),
  );

export function dismissHandledReminders(years: YearData[], entries: SentReminderEntry[]): YearData[] {
  return dismissReminderKeys(years, handledReminderKeys(entries));
}

/** Dismiss a reminder, never the client record or a different renewal. */
export function dismissReminderKeys(years: YearData[], handled: Set<string>): YearData[] {
  let changed = false;
  const types: RecordType[] = ['insurance', 'puc', 'fitness', 'registration', 'pending'];
  const result = years.map((year) => {
    let yearChanged = false;
    const records = year.records.map((record) => {
      let next = record;
      for (const type of types) {
        const detail = record[type];
        if (detail && !detail.notified && handled.has(reminderKey(record.vehicleNumber, type, detail.expiryDate))) {
          next = { ...next, [type]: { ...detail, notified: true } };
        }
      }
      if (next !== record) {
        yearChanged = changed = true;
        next.updatedAt = Date.now();
      }
      return next;
    });
    return yearChanged ? { ...year, records } : year;
  });
  return changed ? result : years;
}
