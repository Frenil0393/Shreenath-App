import { doc, getDoc, type DocumentData, type DocumentReference, type Unsubscribe } from 'firebase/firestore';
import { firebaseFirestore, isFirebaseConfigured } from '../lib/firebase';
import { ClientRecord, YearData } from '../types';
import { canonicalizeYearData } from '../utils/yearData';
import {
  buildChunkMap,
  cleanFirestoreValue,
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
  updatedAt: Date | null;
  version: number;
  usingShards?: boolean;
  fromCache?: boolean;
}

/**
 * Compacts records for minimal Firestore storage footprint:
 * - Omits empty strings (""), nulls, undefined, and false flags (e.g. notified: false).
 * - Omits empty sections entirely.
 * - Prunes empty years that contain 0 records.
 */
export const compactYearDataForCloud = (years: YearData[]): YearData[] => {
  return years
    .map((y) => {
      const records = (y.records || [])
        .filter((r) => r && r.vehicleNumber && r.vehicleNumber.trim().length > 0)
        .map((r) => {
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

          if (r.pending && r.pending.expiryDate && r.pending.amount) {
            const p: Record<string, any> = {
              expiryDate: r.pending.expiryDate.trim(),
              amount: String(r.pending.amount).trim(),
            };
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
        });

      return {
        year: y.year,
        records,
      };
    })
    .filter((y) => y.records.length > 0);
};

export const estimateYearDataCloudBytes = (years: YearData[]): number => {
  const compacted = compactYearDataForCloud(canonicalizeYearData(years));
  const json = JSON.stringify(cleanFirestoreValue({ years: compacted, version: SCHEMA_VERSION }));
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length;
};

function assembleYearDataFromResult(result: AdaptiveReadResult): RemoteYearDataPayload {
  const yearBuckets = new Map<string, ClientRecord[]>();

  if (result.chunks.size > 0) {
    const entries = [...result.chunks.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    for (const [, chunkData] of entries) {
      const yearLabel = typeof chunkData?.year === 'string' ? chunkData.year.trim() : '';
      const recs = Array.isArray(chunkData?.records) ? chunkData.records : [];
      if (!yearLabel || recs.length === 0) continue;
      const existing = yearBuckets.get(yearLabel) || [];
      existing.push(...(recs as ClientRecord[]));
      yearBuckets.set(yearLabel, existing);
    }
    const years: YearData[] = [...yearBuckets.entries()].map(([year, records]) => ({ year, records }));
    const raw = result.rootData as { updatedAt?: { toDate?: () => Date } | null; version?: number; schemaVersion?: number } | null;
    return {
      data: canonicalizeYearData(years),
      updatedAt: raw?.updatedAt?.toDate?.() ?? null,
      version: typeof raw?.schemaVersion === 'number' ? raw.schemaVersion : typeof raw?.version === 'number' ? raw.version : SCHEMA_VERSION,
      usingShards: result.usingShards,
      fromCache: result.fromCache,
    };
  }

  const raw = result.rootData as {
    years?: YearData[];
    updatedAt?: { toDate?: () => Date } | null;
    version?: number;
  } | null;

  return {
    data: canonicalizeYearData(raw?.years ?? []),
    updatedAt: raw?.updatedAt?.toDate?.() ?? null,
    version: typeof raw?.version === 'number' ? raw.version : 0,
    usingShards: result.usingShards,
    fromCache: result.fromCache,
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

      // If jamkandorna has no data yet, fall back once to legacy 'primary' if present
      if (assembled.data.length === 0 && !result.rootData && (ns === 'jamkandorna' || !namespace)) {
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

  if ((!result || (assembled && assembled.data.length === 0 && !result.rootData)) && (ns === 'jamkandorna' || !namespace)) {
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

export const uploadRemoteYearData = async (yearData: YearData[], namespace?: string): Promise<void> => {
  const docRef = getDocumentRef(namespace);
  if (!docRef || !firebaseFirestore) {
    throw new Error('Firestore is not configured.');
  }
  const ns = namespace || resolveNamespace();
  const canonical = canonicalizeYearData(yearData);

  // Safety guard against accidental data wipe on new devices / uninitialized states:
  const totalRecords = canonical.reduce((sum, y) => sum + (y.records?.length ?? 0), 0);
  if (totalRecords === 0) {
    const existing = await readAdaptiveDocument(DATA_COLLECTION, ns);
    if (existing) {
      const existingPayload = assembleYearDataFromResult(existing);
      const existingCount = existingPayload.data.reduce((sum, y) => sum + (y.records?.length ?? 0), 0);
      if (existingCount > 0) {
        console.warn('[sync] Prevented overwriting remote records with empty dataset');
        return;
      }
    }
  }

  const compacted = compactYearDataForCloud(canonical);
  const chunks = buildChunkMap<ClientRecord>(
    compacted.map((y) => ({
      key: y.year,
      items: y.records,
      toPayload: (slice) => ({ year: y.year, records: slice }),
    })),
  );

  const approxBytes = estimateYearDataCloudBytes(canonical);
  const legacyPayload = cleanFirestoreValue({
    years: compacted,
    version: 1,
    totalRecords,
  });

  await writeAdaptiveDocument({
    collectionName: DATA_COLLECTION,
    docId: ns,
    chunks,
    manifestMeta: {
      version: SCHEMA_VERSION,
      totalRecords,
      approxBytes,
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
