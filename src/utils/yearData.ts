import { ClientRecord, PendingPaymentEntry, RecordType, YearData } from '../types';

export const RECORD_TYPES: RecordType[] = ['insurance', 'puc', 'fitness', 'registration', 'pending'];

const toTrimmedString = (value: unknown): string => {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (value == null) {
    return '';
  }
  return String(value).trim();
};

const normalizeVehicleNumber = (value: unknown): string => {
  const trimmed = toTrimmedString(value).toUpperCase();
  return trimmed;
};

const normalizePhoneNumber = (value: unknown): string => {
  const trimmed = toTrimmedString(value);
  if (!trimmed) {
    return '';
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) {
    return digits;
  }
  return trimmed;
};

const normalizeDateString = (value: unknown): string | null => {
  if (value == null) {
    return null;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
    return trimmed;
  }

  if (value instanceof Date) {
    if (!Number.isNaN(value.getTime())) {
      return value.toISOString().slice(0, 10);
    }
    return null;
  }

  if (typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
  }

  return null;
};

const normalizeAmount = (value: unknown): string | undefined => {
  const trimmed = toTrimmedString(value);
  return trimmed ? trimmed : undefined;
};

const maybeBoolean = (value: unknown): boolean | undefined => {
  return value === true ? true : undefined;
};

const maybeString = (value: unknown): string | undefined => {
  const trimmed = toTrimmedString(value);
  return trimmed ? trimmed : undefined;
};

const generateId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rec_${Math.random().toString(36).slice(2)}_${Date.now()}`;
};

type CommonEntry = {
  expiryDate: string;
  vehicleDetails?: string;
  notes?: string;
  notified?: boolean;
};

const sanitizeCommonEntry = (value: any): CommonEntry | null => {
  if (!value) {
    return null;
  }
  const expiryDate = normalizeDateString(value.expiryDate);
  if (!expiryDate) {
    return null;
  }
  const payload: CommonEntry = {
    expiryDate,
  };
  const vehicleDetails = maybeString(value?.vehicleDetails);
  if (vehicleDetails) {
    payload.vehicleDetails = vehicleDetails;
  }
  const notes = maybeString(value?.notes);
  if (notes) {
    payload.notes = notes;
  }
  const notified = maybeBoolean(value?.notified);
  if (notified) {
    payload.notified = notified;
  }
  return payload;
};

const sanitizeInsuranceEntry = (value: any): ClientRecord['insurance'] | null => {
  const base = sanitizeCommonEntry(value);
  if (!base) {
    return null;
  }
  const payload: ClientRecord['insurance'] = {
    expiryDate: base.expiryDate,
    vehicleDetails: base.vehicleDetails,
    notes: base.notes,
    notified: base.notified,
  };
  const insuranceCompany = maybeString(value?.insuranceCompany);
  if (insuranceCompany) {
    payload.insuranceCompany = insuranceCompany;
  }
  const policyNumber = maybeString(value?.policyNumber);
  if (policyNumber) {
    payload.policyNumber = policyNumber;
  }
  return payload;
};

const sanitizeStandardEntry = (value: any): ClientRecord['puc'] | null => {
  const base = sanitizeCommonEntry(value);
  if (!base) {
    return null;
  }
  return {
    expiryDate: base.expiryDate,
    vehicleDetails: base.vehicleDetails,
    notes: base.notes,
    notified: base.notified,
  };
};

const sanitizePendingPayments = (value: unknown): PendingPaymentEntry[] | undefined => {
  if (!Array.isArray(value) || value.length === 0) {
    return undefined;
  }
  const clean: PendingPaymentEntry[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Record<string, unknown>;
    const date = normalizeDateString(item.date);
    const amount = normalizeAmount(item.amount);
    if (!date || !amount) continue;
    const id = toTrimmedString(item.id) || generateId();
    const note = maybeString(item.note);
    const entry: PendingPaymentEntry = {
      id,
      date,
      amount,
      ...(note ? { note } : {}),
      ...(Number.isFinite(item.createdAt) ? { createdAt: Number(item.createdAt) } : {}),
    };
    clean.push(entry);
  }
  return clean.length > 0 ? clean : undefined;
};

const sanitizePendingEntry = (value: any): ClientRecord['pending'] | null => {
  if (!value) {
    return null;
  }
  const expiryDate = normalizeDateString(value?.expiryDate);
  const amount = normalizeAmount(value?.amount);
  if (!expiryDate || !amount) {
    return null;
  }
  const payload: ClientRecord['pending'] = {
    expiryDate,
    amount,
  };
  const originalAmount = normalizeAmount(value?.originalAmount);
  if (originalAmount) {
    payload.originalAmount = originalAmount;
  }
  const payments = sanitizePendingPayments(value?.payments);
  if (payments) {
    payload.payments = payments;
  }
  const notified = maybeBoolean(value?.notified);
  if (notified) {
    payload.notified = notified;
  }
  return payload;
};

const hasAnySections = (record: Partial<ClientRecord>) => {
  return RECORD_TYPES.some(type => Boolean((record as Record<string, unknown>)[type]));
};

const sanitizeRecord = (input: ClientRecord): ClientRecord | null => {
  const id = toTrimmedString(input?.id);
  const record: Partial<ClientRecord> = {
    id: id || generateId(),
    clientName: toTrimmedString(input?.clientName),
    phoneNumber: normalizePhoneNumber(input?.phoneNumber),
    vehicleNumber: normalizeVehicleNumber(input?.vehicleNumber),
    createdAt: Number.isFinite(input?.createdAt) ? Number(input.createdAt) : Date.now(),
    updatedAt: Number.isFinite(input?.updatedAt) ? Number(input.updatedAt) : Date.now(),
  };

  const source = input as unknown as Record<string, unknown> | undefined;

  const insurance = sanitizeInsuranceEntry(source?.insurance);
  if (insurance) {
    record.insurance = insurance;
  }

  const puc = sanitizeStandardEntry(source?.puc);
  if (puc) {
    record.puc = puc;
  }

  const fitness = sanitizeStandardEntry(source?.fitness);
  if (fitness) {
    record.fitness = fitness;
  }

  const registration = sanitizeStandardEntry(source?.registration);
  if (registration) {
    record.registration = registration;
  }

  const pending = sanitizePendingEntry(source?.pending);
  if (pending) {
    record.pending = pending;
  }

  if (!hasAnySections(record)) {
    return null;
  }

  return record as ClientRecord;
};

const compareRecords = (a: ClientRecord, b: ClientRecord) => {
  const vehicleComparison = a.vehicleNumber.localeCompare(b.vehicleNumber);
  if (vehicleComparison !== 0) {
    return vehicleComparison;
  }
  const clientComparison = a.clientName.localeCompare(b.clientName);
  if (clientComparison !== 0) {
    return clientComparison;
  }
  return a.id.localeCompare(b.id);
};

export const canonicalizeYearData = (input: YearData[] | undefined | null): YearData[] => {
  if (!Array.isArray(input)) {
    return [];
  }

  const result: YearData[] = [];

  input.forEach(yearItem => {
    const yearLabel = toTrimmedString(yearItem?.year);
    if (!yearLabel) {
      return;
    }

    const recordsArray = Array.isArray(yearItem?.records) ? yearItem.records : [];
    const sanitizedRecords = recordsArray
      .map(record => sanitizeRecord(record as ClientRecord))
      .filter((record): record is ClientRecord => Boolean(record));

    sanitizedRecords.sort(compareRecords);

    result.push({
      year: yearLabel,
      records: sanitizedRecords,
    });
  });

  result.sort((a, b) => b.year.localeCompare(a.year));
  return result;
};

const yearDigestCache = new WeakMap<YearData, { recordsRef: YearData['records']; year: string; digest: string }>();

function fastHash64(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}:${(h2 >>> 0).toString(36)}`;
}

export const computeYearDataHash = (value: YearData[]): string => {
  if (!Array.isArray(value) || value.length === 0) return 'empty';
  const parts: string[] = new Array(value.length);
  for (let i = 0; i < value.length; i++) {
    const yearEntry = value[i];
    const cached = yearDigestCache.get(yearEntry);
    if (cached && cached.recordsRef === yearEntry.records && cached.year === yearEntry.year) {
      parts[i] = `${yearEntry.year}@${yearEntry.records.length}:${cached.digest}`;
      continue;
    }
    const digest = fastHash64(JSON.stringify(yearEntry.records));
    yearDigestCache.set(yearEntry, {
      recordsRef: yearEntry.records,
      year: yearEntry.year,
      digest,
    });
    parts[i] = `${yearEntry.year}@${yearEntry.records.length}:${digest}`;
  }
  return parts.join('|');
};
