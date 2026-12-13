import { doc, getDoc, type DocumentData, type DocumentReference, type Unsubscribe } from 'firebase/firestore';
import { firebaseAuth, firebaseFirestore, isFirebaseConfigured } from '../lib/firebase';
import { ensureSharedUser } from './firebaseAuth';
import { ClientRecord, TrashRecordItem, YearData } from '../types';
import { canonicalizeYearData } from '../utils/yearData';
import { canonicalizeTrashItems, compactTrashItemsForCloud } from '../utils/trash';
import {
  buildChunkMap,
  readAdaptiveDocument,
  subscribeAdaptiveDocument,
  writeAdaptiveDocument,
  type AdaptiveReadResult,
} from './firestoreShards';

const DATA_COLLECTION = 'sharedYearData';
const DEFAULT_NAMESPACE = 'primary';
const SCHEMA_VERSION = 2;

const resolveNamespace = () => {
  const raw = import.meta.env.VITE_FIREBASE_DATA_NAMESPACE;
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed || DEFAULT_NAMESPACE;
};

export const getDocumentRef = (namespace?: string): DocumentReference<DocumentData> | null => {
  if (!firebaseFirestore || !isFirebaseConfigured) {
    return null;
  }
  const ns = namespace || resolveNamespace();
  return doc(firebaseFirestore, DATA_COLLECTION, ns);
};

export interface RemoteYearDataPayload {
  data: YearData[];
  trash?: TrashRecordItem[];
  updatedAt: Date | null;
  version: number;
  usingShards?: boolean;
  fromCache?: boolean;
  hasPendingWrites?: boolean;
}

export const compactClientRecordForCloud = (r: ClientRecord): ClientRecord | null => {
  if (!r || !r.vehicleNumber || r.vehicleNumber.trim().length === 0) {
    return null;
  }
  const out: Record<string, any> = {
    id: r.id,
    vehicleNumber: r.vehicleNumber.trim().toUpperCase(),
  };
  const trimmedName = r.clientName ? r.clientName.trim() : '';
  if (trimmedName) out.clientName = trimmedName;
  const trimmedPhone = r.phoneNumber ? r.phoneNumber.trim() : '';
  if (trimmedPhone) out.phoneNumber = trimmedPhone;

  const cleanSection = (sec: any) => {
    if (!sec || !sec.expiryDate) return undefined;
    const res: Record<string, any> = { expiryDate: sec.expiryDate.trim() };
    const details = sec.vehicleDetails ? sec.vehicleDetails.trim() : '';
    if (details) res.vehicleDetails = details;
    const notes = sec.notes ? sec.notes.trim() : '';
    if (notes && notes !== details) res.notes = notes;
    if (sec.insuranceCompany && sec.insuranceCompany.trim()) res.insuranceCompany = sec.insuranceCompany.trim();
    if (sec.policyNumber && sec.policyNumber.trim()) res.policyNumber = sec.policyNumber.trim();
    if (sec.notified === true) res.notified = true;
    return res;
  };

  const ins = cleanSection(r.insurance);
  if (ins) out.insurance = ins;

  const puc = cleanSection(r.puc);
  if (puc) out.puc = puc;

  const fit = cleanSection(r.fitness);
  if (fit) out.fitness = fit;

  const reg = cleanSection(r.registration);
  if (reg) out.registration = reg;

  if (r.pending && r.pending.expiryDate && r.pending.amount !== undefined && r.pending.amount !== '') {
    const p: Record<string, any> = {
      expiryDate: r.pending.expiryDate.trim(),
      amount: String(r.pending.amount).trim(),
    };
    if (r.pending.originalAmount && String(r.pending.originalAmount).trim()) {
      p.originalAmount = String(r.pending.originalAmount).trim();
    }
    if (Array.isArray(r.pending.payments) && r.pending.payments.length > 0) {
      const compactPayments = r.pending.payments
        .filter((item) => item && item.date && item.amount)
        .map((item) => {
          const entry: Record<string, any> = {
            id: item.id,
            date: item.date.trim(),
            amount: String(item.amount).trim(),
          };
          const note = item.note ? item.note.trim() : '';
          if (note) entry.note = note;
          if (typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)) {
            entry.createdAt = Math.round(item.createdAt);
          }
          return entry;
        });
      if (compactPayments.length > 0) {
        p.payments = compactPayments;
      }
    }
    if (r.pending.notified === true) p.notified = true;
    out.pending = p;
  }

  if (typeof r.createdAt === 'number' && Number.isFinite(r.createdAt)) {
    out.createdAt = Math.round(r.createdAt);
  }
  if (typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt)) {
    out.updatedAt = Math.round(r.updatedAt);
  }

  return out as ClientRecord;
};

/**
 * Compacts records for minimal Firestore storage footprint:
 * - Omits empty strings (""), nulls, undefined, and false flags (e.g. notified: false).
 * - Omits empty sections entirely.
 * - Preserves empty year buckets ({ year, records: [] }) so created years stay synced across devices.
 */
export const compactYearDataForCloud = (years: YearData[]): YearData[] => {
  return years.map((y) => ({
    year: y.year,
    records: (y.records || [])
      .map(compactClientRecordForCloud)
      .filter((rec): rec is ClientRecord => Boolean(rec)),
  }));
};

export const estimateYearDataCloudBytes = (years: YearData[], alreadyCanonical = false): number => {
  const source = alreadyCanonical ? years : canonicalizeYearData(years);
  const compacted = compactYearDataForCloud(source);
  const json = JSON.stringify({ years: compacted, version: SCHEMA_VERSION });
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length;
};

type YearSummaryMeta = { year?: unknown; count?: unknown };

type RootManifestDoc = {
  years?: YearData[];
  yearsSummary?: YearSummaryMeta[];
  chunkIds?: unknown[];
  trashItems?: unknown[];
  updatedAt?: { toDate?: () => Date } | null;
  version?: number;
  schemaVersion?: number;
};

function assembleYearDataFromResult(result: AdaptiveReadResult): RemoteYearDataPayload {
  const yearBuckets = new Map<string, ClientRecord[]>();
  const collectedTrash: TrashRecordItem[] = [];
  const raw = result.rootData as RootManifestDoc | null;
  const manifestSummaryYears = Array.isArray(raw?.yearsSummary)
    ? raw!.yearsSummary
        .map((entry) => (typeof entry?.year === 'string' ? entry.year.trim() : ''))
        .filter((yearLabel): yearLabel is string => yearLabel.length > 0)
    : null;
  const hasExplicitChunkIds = raw?.schemaVersion && raw.schemaVersion >= 2 && Array.isArray(raw?.chunkIds);
  const allowedChunkIds = hasExplicitChunkIds
    ? new Set((raw!.chunkIds as unknown[]).filter((id): id is string => typeof id === 'string'))
    : null;
  const allowedSummaryYears =
    raw?.schemaVersion && raw.schemaVersion >= 2 && manifestSummaryYears ? new Set(manifestSummaryYears) : null;

  if (result.chunks.size > 0) {
    const entries = [...result.chunks.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    for (const [chunkId, chunkData] of entries) {
      if (allowedChunkIds && !allowedChunkIds.has(chunkId)) continue;
      if (chunkId.startsWith('__trash__') && Array.isArray(chunkData?.trashItems)) {
        collectedTrash.push(...(chunkData.trashItems as TrashRecordItem[]));
        continue;
      }
      const yearLabel = typeof chunkData?.year === 'string' ? chunkData.year.trim() : '';
      if (!yearLabel) continue;
      if (allowedSummaryYears && !allowedSummaryYears.has(yearLabel)) continue;
      const recs = Array.isArray(chunkData?.records) ? chunkData.records : [];
      if (recs.length === 0) continue;
      const existing = yearBuckets.get(yearLabel) || [];
      existing.push(...(recs as ClientRecord[]));
      yearBuckets.set(yearLabel, existing);
    }

    // Reattach empty years preserved in root manifest's yearsSummary so newly created/cleared years remain synced.
    if (manifestSummaryYears) {
      for (const yearLabel of manifestSummaryYears) {
        if (!yearBuckets.has(yearLabel)) {
          yearBuckets.set(yearLabel, []);
        }
      }
    }

    const years: YearData[] = [...yearBuckets.entries()].map(([year, records]) => ({ year, records }));
    return {
      data: canonicalizeYearData(years),
      trash: canonicalizeTrashItems(collectedTrash),
      updatedAt: raw?.updatedAt?.toDate?.() ?? null,
      version: typeof raw?.schemaVersion === 'number' ? raw.schemaVersion : typeof raw?.version === 'number' ? raw.version : SCHEMA_VERSION,
      usingShards: result.usingShards,
      fromCache: result.fromCache,
      hasPendingWrites: result.hasPendingWrites,
    };
  }

  // When all years are empty (0 chunks), reconstruct empty-year shells from schemaVersion >= 2 manifest if present.
  if (raw && typeof raw.schemaVersion === 'number' && raw.schemaVersion >= 2 && manifestSummaryYears) {
    const emptyYears: YearData[] = manifestSummaryYears.map((year) => ({ year, records: [] }));
    return {
      data: canonicalizeYearData(emptyYears),
      trash: canonicalizeTrashItems(raw?.trashItems ?? []),
      updatedAt: raw?.updatedAt?.toDate?.() ?? null,
      version: raw.schemaVersion,
      usingShards: result.usingShards,
      fromCache: result.fromCache,
      hasPendingWrites: result.hasPendingWrites,
    };
  }

  return {
    data: canonicalizeYearData(raw?.years ?? []),
    trash: canonicalizeTrashItems(raw?.trashItems ?? []),
    updatedAt: raw?.updatedAt?.toDate?.() ?? null,
    version: typeof raw?.version === 'number' ? raw.version : 0,
    usingShards: result.usingShards,
    fromCache: result.fromCache,
    hasPendingWrites: result.hasPendingWrites,
  };
}

export const subscribeToRemoteYearData = (
  onData: (payload: RemoteYearDataPayload) => void,
  onError?: (error: Error) => void,
  namespace?: string,
): Unsubscribe | null => {
  if (!firebaseFirestore || !isFirebaseConfigured) {
    return null;
  }
  const ns = namespace || resolveNamespace();

  return subscribeAdaptiveDocument(
    DATA_COLLECTION,
    ns,
    async (result) => {
      const assembled = assembleYearDataFromResult(result);

      // If jamkandorna has no data yet on server, fall back once to legacy 'primary' if present
      if (assembled.data.length === 0 && !result.rootData && !result.fromCache && (ns === 'jamkandorna' || !namespace)) {
        try {
          const primaryRes = await readAdaptiveDocument(DATA_COLLECTION, 'primary');
          if (primaryRes) {
            const primaryPayload = assembleYearDataFromResult(primaryRes);
            if (primaryPayload.data.length > 0) {
              onData(primaryPayload);
              if (ns !== 'primary') {
                await uploadRemoteYearData(primaryPayload.data, ns).catch(() => undefined);
              }
              return;
            }
          }
        } catch (e) {
          console.warn('Fallback to primary namespace failed', e);
        }
      }

      onData(assembled);
    },
    (error: Error) => {
      if (onError) {
        onError(error);
      } else {
        console.error('Remote sync listener failed', error);
      }
    },
  );
};

export const fetchRemoteYearData = async (
  namespace?: string,
  options?: { fromServer?: boolean },
): Promise<RemoteYearDataPayload | null> => {
  if (!firebaseFirestore || !isFirebaseConfigured) return null;
  const ns = namespace || resolveNamespace();
  const result = await readAdaptiveDocument(DATA_COLLECTION, ns, options);
  const assembled = result ? assembleYearDataFromResult(result) : null;

  if ((!result || (assembled && assembled.data.length === 0 && !result.rootData && !result.fromCache)) && (ns === 'jamkandorna' || !namespace)) {
    const primaryRes = await readAdaptiveDocument(DATA_COLLECTION, 'primary', options).catch(() => null);
    if (primaryRes) {
      const primaryPayload = assembleYearDataFromResult(primaryRes);
      if (primaryPayload.data.length > 0) {
        return primaryPayload;
      }
    }
  }

  return assembled;
};

export const uploadRemoteYearData = async (
  yearData: YearData[],
  namespace?: string,
  options?: { allowEmptyOverwrite?: boolean; alreadyCanonical?: boolean; trash?: TrashRecordItem[] },
): Promise<void> => {
  const docRef = getDocumentRef(namespace);
  if (!docRef || !firebaseFirestore) {
    throw new Error('Firestore is not configured.');
  }
  const ns = namespace || resolveNamespace();
  const canonical = options?.alreadyCanonical ? yearData : canonicalizeYearData(yearData);
  const compactedTrash = Array.isArray(options?.trash)
    ? compactTrashItemsForCloud(options.trash, (rec) => compactClientRecordForCloud(rec) || undefined)
    : [];

  // Safety guard against accidental data wipe only when caller marks uninitialized state:
  const totalRecords = canonical.reduce((sum, y) => sum + (y.records?.length ?? 0), 0);
  if (totalRecords === 0 && compactedTrash.length === 0 && options?.allowEmptyOverwrite === false) {
    const existing = await readAdaptiveDocument(DATA_COLLECTION, ns);
    if (existing) {
      const existingPayload = assembleYearDataFromResult(existing);
      const existingCount = existingPayload.data.reduce((sum, y) => sum + (y.records?.length ?? 0), 0);
      if (existingCount > 0) {
        console.warn('[sync] Prevented overwriting remote records with uninitialized empty dataset');
        return;
      }
    }
  }

  const compacted = compactYearDataForCloud(canonical);
  const buckets: {
    key: string;
    items: any[];
    toPayload: (slice: any[]) => Record<string, unknown>;
  }[] = compacted.map((y) => ({
    key: y.year,
    items: y.records,
    toPayload: (slice: ClientRecord[]) => ({ year: y.year, records: slice }),
  }));
  if (compactedTrash.length > 0) {
    buckets.push({
      key: '__trash__',
      items: compactedTrash,
      toPayload: (slice: TrashRecordItem[]) => ({ trashItems: slice }),
    });
  }
  const chunks = buildChunkMap(buckets);

  const legacyPayload: Record<string, unknown> = {
    years: compacted,
    version: 1,
    totalRecords,
    ...(compactedTrash.length > 0 ? { trashItems: compactedTrash } : {}),
  };
  const payloadJson = JSON.stringify(legacyPayload);
  const approxBytes =
    typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(payloadJson).length : payloadJson.length;

  await writeAdaptiveDocument({
    collectionName: DATA_COLLECTION,
    docId: ns,
    chunks,
    manifestMeta: {
      version: SCHEMA_VERSION,
      totalRecords,
      approxBytes,
      trashCount: compactedTrash.length,
      yearsSummary: compacted.map((y) => ({ year: y.year, count: y.records.length })),
    },
    legacyPayload,
  });
};

export const checkPrimaryFallbackExists = async (): Promise<boolean> => {
  if (!firebaseFirestore || !isFirebaseConfigured) return false;
  const snap = await getDoc(doc(firebaseFirestore, DATA_COLLECTION, 'primary'));
  return snap.exists();
};

export interface BranchSummaryMetrics {
  recordsCount: number;
  approxBytes: number;
}

const getSummaryCacheKey = (branch: string) => `branchCloudSummary_${branch}`;

export const readCachedBranchMetrics = (branch: string): BranchSummaryMetrics => {
  if (typeof window === 'undefined') return { recordsCount: 0, approxBytes: 0 };
  try {
    const cachedRaw = window.localStorage.getItem(getSummaryCacheKey(branch));
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as Partial<BranchSummaryMetrics>;
      if (typeof parsed.recordsCount === 'number' && typeof parsed.approxBytes === 'number') {
        return { recordsCount: parsed.recordsCount, approxBytes: parsed.approxBytes };
      }
    }
    let raw = window.localStorage.getItem(`clientYearData_${branch}`);
    if (!raw && branch === 'jamkandorna') {
      raw = window.localStorage.getItem('clientYearData');
    }
    if (!raw) return { recordsCount: 0, approxBytes: 0 };
    const years = JSON.parse(raw) as YearData[];
    if (!Array.isArray(years)) return { recordsCount: 0, approxBytes: 0 };
    const recordsCount = years.reduce((sum, y) => sum + (Array.isArray(y?.records) ? y.records.length : 0), 0);
    const approxBytes = estimateYearDataCloudBytes(years, true);
    const result = { recordsCount, approxBytes };
    window.localStorage.setItem(getSummaryCacheKey(branch), JSON.stringify(result));
    return result;
  } catch {
    return { recordsCount: 0, approxBytes: 0 };
  }
};

export const writeCachedBranchMetrics = (branch: string, metrics: BranchSummaryMetrics) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getSummaryCacheKey(branch), JSON.stringify(metrics));
  } catch {
    // ignore storage quota errors
  }
};

/**
 * Fetches lightweight storage/count totals from ONLY a branch's root manifest (1 small doc read, zero chunk reads).
 */
export const fetchBranchSummaryMetrics = async (branch: string): Promise<BranchSummaryMetrics> => {
  if (!firebaseFirestore || !isFirebaseConfigured) {
    return readCachedBranchMetrics(branch);
  }
  if (!firebaseAuth?.currentUser) {
    await ensureSharedUser();
  }

  const extractMetrics = (raw: DocumentData | undefined | null): BranchSummaryMetrics | null => {
    if (!raw) return null;
    if (typeof raw.totalRecords === 'number' && typeof raw.approxBytes === 'number') {
      return { recordsCount: raw.totalRecords, approxBytes: raw.approxBytes };
    }
    if (Array.isArray(raw.years)) {
      const canonical = canonicalizeYearData(raw.years as YearData[]);
      return {
        recordsCount: canonical.reduce((sum, y) => sum + (y.records?.length ?? 0), 0),
        approxBytes: estimateYearDataCloudBytes(canonical, true),
      };
    }
    if (Array.isArray(raw.yearsSummary)) {
      const recordsCount = raw.yearsSummary.reduce(
        (sum: number, item: { count?: unknown }) => sum + (typeof item?.count === 'number' ? item.count : 0),
        0,
      );
      return {
        recordsCount,
        approxBytes: typeof raw.approxBytes === 'number' ? raw.approxBytes : 0,
      };
    }
    return null;
  };

  const docRef = doc(firebaseFirestore, DATA_COLLECTION, branch);
  const snap = await getDoc(docRef);
  let metrics = snap.exists() ? extractMetrics(snap.data()) : null;

  if (!metrics && branch === 'jamkandorna') {
    const primarySnap = await getDoc(doc(firebaseFirestore, DATA_COLLECTION, 'primary'));
    metrics = primarySnap.exists() ? extractMetrics(primarySnap.data()) : null;
  }

  const resolved = metrics ?? { recordsCount: 0, approxBytes: 0 };
  writeCachedBranchMetrics(branch, resolved);
  return resolved;
};
