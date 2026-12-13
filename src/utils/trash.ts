import type { ClientRecord, RecordType, TrashReason, TrashRecordItem, YearData } from '../types';
import { undoPendingPaymentEntry } from './pendingPayments';
import { canonicalizeYearData } from './yearData';

export const TRASH_RETENTION_DAYS = 30;
export const TRASH_RETENTION_MS = TRASH_RETENTION_DAYS * 24 * 60 * 60 * 1000;

const RECORD_SECTIONS: RecordType[] = ['insurance', 'puc', 'fitness', 'registration', 'pending'];

const generateTrashId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `trash_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

const hasAnySection = (record: Partial<ClientRecord> | null | undefined): boolean =>
  Boolean(record && RECORD_SECTIONS.some((sec) => Boolean(record[sec])));

/** Removes items whose 30-day retention window has elapsed. */
export function pruneExpiredTrashItems(items: TrashRecordItem[], now = Date.now()): TrashRecordItem[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  return items.filter((item) => item && Number.isFinite(item.expiresAt) && item.expiresAt > now);
}

/** Validates, normalizes, prunes expired entries, and sorts Recently Deleted items newest-first. */
export function canonicalizeTrashItems(input: unknown, now = Date.now()): TrashRecordItem[] {
  if (!Array.isArray(input)) return [];
  const validReasons = new Set<TrashReason>(['deleted', 'year_deleted', 'pending_settled']);
  const byId = new Map<string, TrashRecordItem>();

  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<TrashRecordItem>;
    const year = typeof item.year === 'string' ? item.year.trim() : '';
    if (!year || !item.record || typeof item.record !== 'object') continue;

    // Normalize record via existing canonicalizer so sections & nested pending payments stay clean
    const [canonicalWrapper] = canonicalizeYearData([{ year, records: [item.record] }]);
    const cleanRecord = canonicalWrapper?.records?.[0];
    if (!cleanRecord || !hasAnySection(cleanRecord)) continue;

    const deletedAt = Number.isFinite(item.deletedAt) ? Number(item.deletedAt) : now;
    const expiresAt = Number.isFinite(item.expiresAt) ? Number(item.expiresAt) : deletedAt + TRASH_RETENTION_MS;
    if (expiresAt <= now) continue;

    const id = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : generateTrashId();
    const reason: TrashReason = validReasons.has(item.reason as TrashReason) ? (item.reason as TrashReason) : 'deleted';
    const deletedCategory: RecordType | 'all' =
      item.deletedCategory === 'all' || RECORD_SECTIONS.includes(item.deletedCategory as RecordType)
        ? (item.deletedCategory as RecordType | 'all')
        : 'all';

    byId.set(id, {
      id,
      year,
      deletedAt,
      expiresAt,
      reason,
      deletedCategory,
      record: cleanRecord,
    });
  }

  return Array.from(byId.values()).sort((a, b) => b.deletedAt - a.deletedAt);
}

/** Compacts trash entries before persisting locally or to Firestore shards. */
export function compactTrashItemsForCloud(
  items: TrashRecordItem[],
  compactRecord: (record: ClientRecord) => ClientRecord | undefined = (r) => r,
  now = Date.now(),
): TrashRecordItem[] {
  const clean = canonicalizeTrashItems(items, now);
  return clean.map((item) => {
    const compactedRecord = compactRecord(item.record);
    return {
      id: item.id,
      year: item.year,
      deletedAt: Math.round(item.deletedAt),
      expiresAt: Math.round(item.expiresAt),
      reason: item.reason && item.reason !== 'deleted' ? item.reason : undefined,
      deletedCategory: item.deletedCategory,
      record: compactedRecord || item.record,
    };
  });
}

/**
 * Builds a single-section or full-record Trash snapshot for a record deleted from `ClientRecordPage`
 * or when settling a `Pending Due` entry to ₹0.
 */
export function createTrashItemFromSection(params: {
  record: ClientRecord;
  year: string;
  section: RecordType | 'all';
  reason?: TrashReason;
  overridePendingSection?: ClientRecord['pending'];
  now?: number;
}): TrashRecordItem | null {
  const { record, year, section, reason = 'deleted', overridePendingSection, now = Date.now() } = params;
  const trimmedYear = year.trim();
  if (!trimmedYear) return null;

  let snapshot: ClientRecord;
  if (section === 'all') {
    snapshot = { ...record };
  } else {
    const sectionPayload = section === 'pending' && overridePendingSection ? overridePendingSection : record[section];
    if (!sectionPayload) return null;
    snapshot = {
      id: record.id,
      vehicleNumber: record.vehicleNumber,
      clientName: record.clientName,
      phoneNumber: record.phoneNumber,
      createdAt: record.createdAt,
      updatedAt: now,
      [section]: { ...sectionPayload },
    } as ClientRecord;
  }

  if (!hasAnySection(snapshot)) return null;

  return {
    id: generateTrashId(),
    year: trimmedYear,
    deletedAt: now,
    expiresAt: now + TRASH_RETENTION_MS,
    reason,
    deletedCategory: section,
    record: snapshot,
  };
}

/** Creates Trash entries for all non-empty client records inside a year before removing that year. */
export function createTrashItemsForYear(yearData: YearData, now = Date.now()): TrashRecordItem[] {
  const trimmedYear = yearData.year?.trim();
  if (!trimmedYear || !Array.isArray(yearData.records)) return [];

  const items: TrashRecordItem[] = [];
  for (const record of yearData.records) {
    if (!hasAnySection(record)) continue;
    items.push({
      id: generateTrashId(),
      year: trimmedYear,
      deletedAt: now,
      expiresAt: now + TRASH_RETENTION_MS,
      reason: 'year_deleted',
      deletedCategory: 'all',
      record: { ...record },
    });
  }
  return items;
}

/**
 * Restores a `TrashRecordItem` back into `yearDataList`:
 * - Recreates the original working year if it no longer exists.
 * - Merges deleted category sections back onto a matching active record (by `id`, or same `vehicleNumber`)
 *   without clobbering existing categories.
 */
export function restoreTrashItemIntoYearData(yearDataList: YearData[], item: TrashRecordItem): YearData[] {
  return restoreMultipleTrashItemsIntoYearData(yearDataList, [item]);
}

export function restoreMultipleTrashItemsIntoYearData(
  yearDataList: YearData[],
  items: TrashRecordItem[],
): YearData[] {
  if (!items.length) return yearDataList;
  const byYear = new Map<string, ClientRecord[]>();
  for (const yd of yearDataList) {
    byYear.set(yd.year, yd.records.map((r) => ({ ...r })));
  }

  // Restore chronologically oldest-first so newer edits win if multiple entries touch same record
  const ordered = [...items].sort((a, b) => a.deletedAt - b.deletedAt);
  for (const item of ordered) {
    const year = item.year?.trim();
    if (!year || !item.record) continue;
    const records = byYear.get(year) || [];
    const target = item.record;
    const existingIdx = records.findIndex(
      (r) =>
        r.id === target.id ||
        (Boolean(target.vehicleNumber) && r.vehicleNumber.trim().toUpperCase() === target.vehicleNumber.trim().toUpperCase()),
    );

    // If a settled pending entry shows ₹0, reverse only its final settlement payment so earlier partial history stays intact
    let restoredPending = target.pending ? { ...target.pending } : undefined;
    if (restoredPending && Number(restoredPending.amount) <= 0) {
      const lastPayment = restoredPending.payments?.[restoredPending.payments.length - 1];
      if (lastPayment) {
        restoredPending = undoPendingPaymentEntry(restoredPending, lastPayment.id);
      } else if (restoredPending.originalAmount) {
        restoredPending.amount = restoredPending.originalAmount;
        restoredPending.originalAmount = undefined;
      }
    }

    if (existingIdx >= 0) {
      const existing = { ...records[existingIdx], updatedAt: Date.now() };
      if (!existing.clientName && target.clientName) existing.clientName = target.clientName;
      if (!existing.phoneNumber && target.phoneNumber) existing.phoneNumber = target.phoneNumber;
      if (target.insurance && !existing.insurance) existing.insurance = { ...target.insurance };
      if (target.puc && !existing.puc) existing.puc = { ...target.puc };
      if (target.fitness && !existing.fitness) existing.fitness = { ...target.fitness };
      if (target.registration && !existing.registration) existing.registration = { ...target.registration };
      if (restoredPending && !existing.pending) existing.pending = restoredPending;
      records[existingIdx] = existing;
    } else {
      const fresh: ClientRecord = {
        ...target,
        pending: restoredPending,
        updatedAt: Date.now(),
      };
      records.push(fresh);
    }
    byYear.set(year, records);
  }

  const nextYears: YearData[] = Array.from(byYear.entries()).map(([year, records]) => ({
    year,
    records,
  }));
  return canonicalizeYearData(nextYears);
}

/** Human-readable days remaining badge before permanent 30-day purge. */
export function formatTrashDaysLeft(expiresAt: number, now = Date.now()): string {
  const diffMs = Math.max(0, expiresAt - now);
  const days = Math.ceil(diffMs / 86_400_000);
  if (days <= 1) return 'Expires today';
  return `${days}d left`;
}
