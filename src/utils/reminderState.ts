import type { SentReminderEntry, YearData, RecordType } from '../types';

/** A renewal is a new reminder; spacing in a vehicle number is not. */
export const reminderKey = (vehicle: string, type: string, expiry: string) => {
  const cleanVehicle = vehicle.indexOf(' ') >= 0 || /\s/.test(vehicle)
    ? vehicle.replace(/\s+/g, '').toUpperCase()
    : vehicle.toUpperCase();
  return `${cleanVehicle}::${type}::${expiry.slice(0, 10)}`;
};

// External apps cannot report delivery. A handoff leaves the due queue but stays
// explicitly unconfirmed in history. Failed API requests remain actionable.
export const reminderHandled = (entry: SentReminderEntry) =>
  !entry.deliveryStatus || entry.deliveryStatus === 'success' || entry.deliveryStatus === 'opened';

export const handledReminderKeys = (entries: SentReminderEntry[]) => {
  const set = new Set<string>();
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (reminderHandled(entry)) {
      set.add(reminderKey(entry.vehicleNumber, entry.recordType, entry.expiryDateISO));
    }
  }
  return set;
};

export function dismissHandledReminders(years: YearData[], entries: SentReminderEntry[]): YearData[] {
  if (!entries.length || !years.length) return years;
  const handled = handledReminderKeys(entries);
  if (handled.size === 0) return years;
  return dismissReminderKeys(years, handled);
}

const REMINDER_SECTION_TYPES: RecordType[] = ['insurance', 'puc', 'fitness', 'registration', 'pending'];

/** Dismiss a reminder, never the client record or a different renewal. */
export function dismissReminderKeys(years: YearData[], handled: Set<string>): YearData[] {
  if (handled.size === 0 || years.length === 0) return years;

  let nextYears: YearData[] | null = null;
  const now = Date.now();

  for (let yIdx = 0; yIdx < years.length; yIdx++) {
    const year = years[yIdx];
    const records = year.records;
    let nextRecords: typeof records | null = null;

    for (let rIdx = 0; rIdx < records.length; rIdx++) {
      const record = records[rIdx];
      let updatedRecord = record;

      for (let tIdx = 0; tIdx < REMINDER_SECTION_TYPES.length; tIdx++) {
        const type = REMINDER_SECTION_TYPES[tIdx];
        const detail = record[type];
        if (detail && !detail.notified && handled.has(reminderKey(record.vehicleNumber, type, detail.expiryDate))) {
          if (updatedRecord === record) {
            updatedRecord = { ...record };
          }
          (updatedRecord as unknown as Record<string, unknown>)[type] = { ...detail, notified: true };
        }
      }

      if (updatedRecord !== record) {
        updatedRecord.updatedAt = now;
        if (!nextRecords) {
          nextRecords = records.slice();
        }
        nextRecords[rIdx] = updatedRecord;
      }
    }

    if (nextRecords) {
      if (!nextYears) {
        nextYears = years.slice();
      }
      nextYears[yIdx] = { ...year, records: nextRecords };
    }
  }

  return nextYears ?? years;
}
