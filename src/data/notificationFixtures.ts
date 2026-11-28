import type { ClientRecord, RecordType, SentReminderEntry, YearData } from '../types';
import { localDateISO } from '../utils/calendar';

export const fixturePhones = ['9824566262', '9825866262', '9925466261', '9099561439'] as const;
export const fixtureCategories: RecordType[] = ['insurance', 'puc', 'fitness', 'registration', 'pending'];
const names = ['Chetan Patel', 'Frenil Shah', 'Jasmin Modi', 'Kiran Vyas', 'Harsh Mehta', 'Nisha Shah'];
const companies = ['Reliance General', 'Bajaj Allianz', 'HDFC ERGO', ''];
// Relative to today (pending dates are shifted back by its existing 30-day grace period).
const offsets = [-40, -5, -1, 0, 0, 1, 1, 2, 2, 3, 4, 5, 6, 7, 8, 30, 31, 0, 1, 2, -1, 0, 1, 2];

/** Sample generation is separate from persistence; importing requires the explicit Settings action. */
export function createNotificationFixtures(now = new Date()): { years: YearData[]; sent: SentReminderEntry[] } {
  const dateAt = (offset: number) => {
    const date = new Date(now);
    date.setDate(date.getDate() + offset);
    return localDateISO(date);
  };
  const records: ClientRecord[] = [];
  const duplicates: ClientRecord[] = [];
  const sent: SentReminderEntry[] = [];
  fixtureCategories.forEach((type, categoryIndex) => {
    offsets.forEach((offset, index) => {
      const id = `sample-${type}-${index}`;
      const expiryDate = index === 23 ? '' : dateAt(offset - (type === 'pending' ? 30 : 0));
      const notes =
        index === 21
          ? 'Dismissed reminder'
          : index === 22
            ? 'Renewal after an older sent reminder'
            : index === 23
              ? 'Missing expiry date'
              : 'Local sample — simulated messages only';
      const record: ClientRecord = {
        id,
        vehicleNumber: `GJ03${String.fromCharCode(65 + categoryIndex)}T${String(index + 1).padStart(4, '0')}`,
        clientName: `${names[index % names.length]} ${index + 1}`,
        phoneNumber: fixturePhones[index % fixturePhones.length],
        createdAt: now.getTime(),
        updatedAt: now.getTime(),
        [type]: {
          expiryDate,
          notified: index === 21,
          notes,
          ...(type === 'pending' ? { amount: String(500 + index * 125) } : {}),
          ...(type === 'insurance'
            ? { insuranceCompany: companies[index % companies.length], policyNumber: `Sample-${index + 1}` }
            : {}),
        },
      };
      records.push(record);
      if (index === 0)
        duplicates.push({
          ...record,
          id: `${id}-duplicate`,
          vehicleNumber: record.vehicleNumber.toLowerCase().replace(/^gj/, 'gj '),
        });
      const outcomes: { [index: number]: SentReminderEntry['deliveryStatus'] } = {
        17: 'success',
        18: 'opened',
        19: 'failed_no_whatsapp',
        20: 'failed_error',
        22: 'success',
      };
      if (outcomes[index]) {
        const sentAt = new Date(now);
        sentAt.setDate(sentAt.getDate() - [0, 1, 2, 7, 1][[17, 18, 19, 20, 22].indexOf(index)]);
        sentAt.setHours(9 + categoryIndex, index, 0, 0);
        sent.push({
          id: `${id}-history`,
          vehicleNumber: record.vehicleNumber,
          clientName: record.clientName,
          documentType: type === 'pending' ? 'Pending fees' : type[0].toUpperCase() + type.slice(1),
          recordType: type,
          status: index === 20 ? 'expired' : index === 19 ? 'in2days' : index === 18 ? 'tomorrow' : 'today',
          sentAt: sentAt.getTime(),
          channel: index === 18 ? 'sms' : 'whatsapp',
          expiryDateISO: index === 22 ? dateAt(-365) : expiryDate,
          phoneNumber: record.phoneNumber,
          deliveryStatus: outcomes[index],
          notes: index === 18 ? 'Simulated mobile handoff; delivery unconfirmed' : 'Simulated desktop send',
          ...(index === 20 ? { deliveryError: 'Simulated connection unavailable' } : {}),
        });
      }
    });
  });
  return {
    years: [
      { year: String(now.getFullYear()), records },
      { year: String(now.getFullYear() - 1), records: duplicates },
    ],
    sent,
  };
}

export const TESTING_YEAR = 'Testing 2026';

/** Append once through the normal record store; never overwrite existing or edited records. */
export function appendTestingRecords(years: YearData[], now = new Date()): YearData[] {
  const existing = new Set(years.flatMap((year) => year.records.map((record) => record.id)));
  const records = createNotificationFixtures(now)
    .years[0].records.map((record) => {
      const next = { ...record, id: `testing-${record.id}`, clientName: `[Test] ${record.clientName}` };
      for (const type of fixtureCategories) {
        const entry = record[type];
        if (entry)
          Object.assign(next, {
            [type]: {
              ...entry,
              expiryDate: entry.expiryDate || localDateISO(now),
              notes: 'Test record for future app testing',
            },
          });
      }
      return next;
    })
    .filter((record) => !existing.has(record.id));
  if (!records.length) return years;
  const target = years.find((year) => year.year === TESTING_YEAR);
  return target
    ? years.map((year) => (year === target ? { ...year, records: [...year.records, ...records] } : year))
    : [...years, { year: TESTING_YEAR, records }];
}
