import {
  doc,
  type DocumentData,
  type DocumentReference,
  type Unsubscribe,
} from 'firebase/firestore';
import { firebaseFirestore, isFirebaseConfigured } from '../lib/firebase';
import { PendingInsuranceRecord, BranchId, DEFAULT_BRANCH_ID } from '../types';
import { ensureSharedUser } from './firebaseAuth';
import {
  buildChunkMap,
  cleanFirestoreValue,
  readAdaptiveDocument,
  subscribeAdaptiveDocument,
  writeAdaptiveDocument,
  type AdaptiveReadResult,
} from './firestoreShards';

const DATA_COLLECTION = 'sharedPendingInsurance';
const SCHEMA_VERSION = 2;

export const getPendingDocumentRef = (branchId?: string): DocumentReference<DocumentData> | null => {
  if (!firebaseFirestore || !isFirebaseConfigured) {
    return null;
  }
  const branch = (branchId || DEFAULT_BRANCH_ID).toLowerCase();
  return doc(firebaseFirestore, DATA_COLLECTION, branch);
};

export interface RemotePendingPayload {
  branchId: BranchId;
  records: PendingInsuranceRecord[];
  updatedAt: Date | null;
  version: number;
  fromCache?: boolean;
  hasPendingWrites?: boolean;
}

const FORTY_FIVE_DAYS_MS = 45 * 24 * 60 * 60 * 1000;

export const canonicalizePendingRecords = (raw: unknown): PendingInsuranceRecord[] => {
  if (!Array.isArray(raw)) return [];
  const minScannedAt = Date.now() - FORTY_FIVE_DAYS_MS;
  return raw
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => {
      const scannedAt = typeof item.scannedAt === 'number' ? item.scannedAt : Date.now();
      const rec: PendingInsuranceRecord = {
        id: String(item.id || `pending_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`),
        branchId: (item.branchId === 'dhoraji' ? 'dhoraji' : 'jamkandorna') as BranchId,
        year: String(item.year || new Date().getFullYear().toString()),
        vehicleNumber: String(item.vehicleNumber || '').trim().toUpperCase(),
        clientName: String(item.clientName || '').trim(),
        phoneNumber: String(item.phoneNumber || '').trim(),
        expiryDate: String(item.expiryDate || '').trim(),
        insuranceCompany: String(item.insuranceCompany || '').trim(),
        scannedAt: Math.round(scannedAt),
      };

      if (item.policyNumber && String(item.policyNumber).trim()) {
        rec.policyNumber = String(item.policyNumber).trim();
      }
      if (item.vehicleDetails && String(item.vehicleDetails).trim()) {
        rec.vehicleDetails = String(item.vehicleDetails).trim();
      }
      if (item.notes && String(item.notes).trim()) {
        rec.notes = String(item.notes).trim();
      } else if (rec.vehicleDetails && rec.policyNumber) {
        rec.notes = `${rec.vehicleDetails} • Policy: ${rec.policyNumber}`;
      } else if (rec.vehicleDetails) {
        rec.notes = rec.vehicleDetails;
      } else if (rec.policyNumber) {
        rec.notes = `Policy: ${rec.policyNumber}`;
      }
      if (item.sourceFileName && String(item.sourceFileName).trim()) {
        const full = String(item.sourceFileName).trim();
        rec.sourceFileName = full.split(/[\\/]/).pop() || full;
      }
      return rec;
    })
    .filter((record) => record.vehicleNumber.length > 0 && record.scannedAt >= minScannedAt);
};

/**
 * Strips empty optional fields and redundant auto-generated notes to minimize Firestore bytes.
 */
export const compactPendingRecordsForCloud = (records: PendingInsuranceRecord[]): Record<string, unknown>[] => {
  return canonicalizePendingRecords(records).map((r) => {
    const out: Record<string, unknown> = {
      id: r.id,
      branchId: r.branchId,
      year: r.year,
      vehicleNumber: r.vehicleNumber,
      expiryDate: r.expiryDate,
      insuranceCompany: r.insuranceCompany,
      scannedAt: r.scannedAt,
    };
    if (r.clientName) out.clientName = r.clientName;
    if (r.phoneNumber) out.phoneNumber = r.phoneNumber;
    if (r.policyNumber) out.policyNumber = r.policyNumber;
    if (r.vehicleDetails) out.vehicleDetails = r.vehicleDetails;
    const derivedNote =
      r.vehicleDetails && r.policyNumber
        ? `${r.vehicleDetails} • Policy: ${r.policyNumber}`
        : r.vehicleDetails || (r.policyNumber ? `Policy: ${r.policyNumber}` : '');
    if (r.notes && r.notes !== derivedNote) {
      out.notes = r.notes;
    }
    if (r.sourceFileName) out.sourceFileName = r.sourceFileName;
    return out;
  });
};

function assemblePendingFromResult(result: AdaptiveReadResult, branchId: BranchId): RemotePendingPayload {
  if (result.chunks.size > 0) {
    const entries = [...result.chunks.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const raw = result.rootData as { updatedAt?: { toDate?: () => Date } | null; schemaVersion?: number; chunkIds?: unknown[] } | null;
    const allowedIds =
      raw?.schemaVersion && raw.schemaVersion >= 2 && Array.isArray(raw?.chunkIds)
        ? new Set((raw.chunkIds as unknown[]).filter((id): id is string => typeof id === 'string'))
        : null;
    const combined: unknown[] = [];
    for (const [chunkId, chunkData] of entries) {
      if (allowedIds && !allowedIds.has(chunkId)) continue;
      if (Array.isArray(chunkData?.records)) {
        combined.push(...chunkData.records);
      }
    }
    const updatedAt =
      raw?.updatedAt && typeof raw.updatedAt.toDate === 'function' ? raw.updatedAt.toDate() : null;
    return {
      branchId,
      records: canonicalizePendingRecords(combined),
      updatedAt,
      version: typeof raw?.schemaVersion === 'number' ? raw.schemaVersion : SCHEMA_VERSION,
      fromCache: result.fromCache,
      hasPendingWrites: result.hasPendingWrites,
    };
  }

  const data = result.rootData;
  const updatedAtRaw = data?.updatedAt;
  const updatedAt =
    updatedAtRaw && typeof updatedAtRaw.toDate === 'function' ? updatedAtRaw.toDate() : null;
  return {
    branchId,
    records: canonicalizePendingRecords(data?.records),
    updatedAt,
    version: typeof data?.version === 'number' ? data.version : 1,
    fromCache: result.fromCache,
    hasPendingWrites: result.hasPendingWrites,
  };
}

export const subscribeToRemotePendingInsurance = (
  onData: (payload: RemotePendingPayload) => void,
  onError?: (error: Error) => void,
  branchId?: string,
): Unsubscribe | null => {
  if (!firebaseFirestore || !isFirebaseConfigured) return null;
  const branch = ((branchId || DEFAULT_BRANCH_ID).toLowerCase() === 'dhoraji' ? 'dhoraji' : 'jamkandorna') as BranchId;

  return subscribeAdaptiveDocument(
    DATA_COLLECTION,
    branch,
    (result) => {
      onData(assemblePendingFromResult(result, branch));
    },
    (error) => {
      console.error('[PendingInsuranceRemote] Snapshot listener error:', error);
      onError?.(error);
    },
  );
};

export const uploadRemotePendingInsurance = async (
  branchId: string,
  records: PendingInsuranceRecord[],
): Promise<void> => {
  const branch = (branchId || DEFAULT_BRANCH_ID).toLowerCase();
  if (!firebaseFirestore || !isFirebaseConfigured) return;

  await ensureSharedUser();

  const compacted = compactPendingRecordsForCloud(records);
  const chunks = buildChunkMap([
    {
      key: 'pending',
      items: compacted,
      toPayload: (slice) => ({ branchId: branch, records: slice }),
    },
  ]);

  await writeAdaptiveDocument({
    collectionName: DATA_COLLECTION,
    docId: branch,
    chunks,
    manifestMeta: {
      branchId: branch,
      version: SCHEMA_VERSION,
      totalRecords: compacted.length,
    },
    legacyPayload: cleanFirestoreValue({
      branchId: branch,
      records: compacted,
      version: 1,
    }),
  });
};

export const fetchRemotePendingInsurance = async (
  branchId?: string,
  options?: { fromServer?: boolean },
): Promise<RemotePendingPayload | null> => {
  if (!firebaseFirestore || !isFirebaseConfigured) return null;
  const branch = ((branchId || DEFAULT_BRANCH_ID).toLowerCase() === 'dhoraji' ? 'dhoraji' : 'jamkandorna') as BranchId;

  await ensureSharedUser();
  const result = await readAdaptiveDocument(DATA_COLLECTION, branch, options);
  if (!result) return null;
  return assemblePendingFromResult(result, branch);
};
