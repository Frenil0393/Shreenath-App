import type { Unsubscribe } from 'firebase/firestore';
import { firebaseFirestore, isFirebaseConfigured } from '../lib/firebase';
import type { BranchLedgerEntry } from '../types';
import { canonicalizeBranchLedgerEntries } from '../utils/branchLedger';
import { ensureSharedUser } from './firebaseAuth';
import {
  buildChunkMap,
  cleanFirestoreValue,
  isPermissionDeniedError,
  readAdaptiveDocument,
  subscribeAdaptiveDocument,
  writeAdaptiveDocument,
  type AdaptiveReadResult,
} from './firestoreShards';

const PRIMARY_COLLECTION = 'sharedBranchLedger';
const FALLBACK_COLLECTION = 'sharedPendingInsurance';
const LEDGER_DOC_ID = 'primary';
const SCHEMA_VERSION = 2;

let resolvedCollection: string | null = null;

async function resolveLedgerCollection(): Promise<string> {
  if (resolvedCollection) return resolvedCollection;
  if (!firebaseFirestore) return PRIMARY_COLLECTION;

  try {
    await readAdaptiveDocument(PRIMARY_COLLECTION, LEDGER_DOC_ID);
    resolvedCollection = PRIMARY_COLLECTION;
    return resolvedCollection;
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      resolvedCollection = FALLBACK_COLLECTION;
      return resolvedCollection;
    }
    throw err;
  }
}

export interface RemoteBranchLedgerPayload {
  entries: BranchLedgerEntry[];
  updatedAt: Date | null;
  version: number;
  hasCloudDoc: boolean;
  usingShards?: boolean;
  fromCache?: boolean;
  hasPendingWrites?: boolean;
}

export const compactBranchLedgerForCloud = (entries: BranchLedgerEntry[]): Record<string, unknown>[] => {
  return canonicalizeBranchLedgerEntries(entries).map((entry) => {
    const out: Record<string, unknown> = {
      id: entry.id,
      date: entry.date,
      direction: entry.direction,
      amount: entry.amount,
      loggedByBranch: entry.loggedByBranch,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    };
    if (entry.settledDate) out.settledDate = entry.settledDate;
    const note = entry.note?.trim();
    if (note) out.note = note;
    return out;
  });
};

function assembleLedgerFromResult(result: AdaptiveReadResult): RemoteBranchLedgerPayload {
  if (result.chunks.size > 0) {
    const entries = [...result.chunks.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    const raw = result.rootData;
    const allowedIds =
      raw?.schemaVersion && raw.schemaVersion >= 2 && Array.isArray(raw?.chunkIds)
        ? new Set((raw.chunkIds as unknown[]).filter((id): id is string => typeof id === 'string'))
        : null;
    const combined: unknown[] = [];
    for (const [chunkId, chunkData] of entries) {
      if (allowedIds && !allowedIds.has(chunkId)) continue;
      if (Array.isArray(chunkData?.entries)) {
        combined.push(...chunkData.entries);
      }
    }
    const updatedAt =
      raw?.updatedAt && typeof raw.updatedAt.toDate === 'function' ? raw.updatedAt.toDate() : null;
    return {
      entries: canonicalizeBranchLedgerEntries(combined),
      updatedAt,
      version: typeof raw?.schemaVersion === 'number' ? raw.schemaVersion : SCHEMA_VERSION,
      hasCloudDoc: true,
      usingShards: result.usingShards,
      fromCache: result.fromCache,
      hasPendingWrites: result.hasPendingWrites,
    };
  }

  const raw = result.rootData;
  const updatedAt =
    raw?.updatedAt && typeof raw.updatedAt.toDate === 'function' ? raw.updatedAt.toDate() : null;
  const hasCloudDoc = Boolean(raw && (raw.kind === 'branchLedger' || Array.isArray(raw.entries) || typeof raw.schemaVersion === 'number'));

  return {
    entries: canonicalizeBranchLedgerEntries(raw?.entries),
    updatedAt,
    version: typeof raw?.schemaVersion === 'number' ? raw.schemaVersion : typeof raw?.version === 'number' ? raw.version : 1,
    hasCloudDoc,
    usingShards: result.usingShards,
    fromCache: result.fromCache,
    hasPendingWrites: result.hasPendingWrites,
  };
}

export function subscribeToRemoteBranchLedger(
  onData: (payload: RemoteBranchLedgerPayload) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  if (!firebaseFirestore || !isFirebaseConfigured) {
    return () => {};
  }

  let activeUnsub: Unsubscribe | null = null;
  let cancelled = false;

  const attach = (collectionName: string) => {
    if (cancelled) return;
    activeUnsub?.();
    activeUnsub = subscribeAdaptiveDocument(
      collectionName,
      LEDGER_DOC_ID,
      (result) => {
        if (!cancelled) {
          onData(assembleLedgerFromResult(result));
        }
      },
      (error) => {
        if (cancelled) return;
        if (collectionName === PRIMARY_COLLECTION && isPermissionDeniedError(error)) {
          resolvedCollection = FALLBACK_COLLECTION;
          attach(FALLBACK_COLLECTION);
          return;
        }
        onError?.(error);
      },
    );
  };

  if (resolvedCollection) {
    attach(resolvedCollection);
  } else {
    void resolveLedgerCollection()
      .then((collectionName) => attach(collectionName))
      .catch((error) => {
        if (!cancelled) {
          onError?.(error instanceof Error ? error : new Error(String(error)));
        }
      });
  }

  return () => {
    cancelled = true;
    activeUnsub?.();
    activeUnsub = null;
  };
}

export async function fetchRemoteBranchLedger(
  options?: { fromServer?: boolean },
): Promise<RemoteBranchLedgerPayload | null> {
  if (!firebaseFirestore || !isFirebaseConfigured) return null;
  await ensureSharedUser();
  const collectionName = await resolveLedgerCollection();
  const result = await readAdaptiveDocument(collectionName, LEDGER_DOC_ID, options);
  if (!result) return null;
  return assembleLedgerFromResult(result);
}

export async function uploadRemoteBranchLedger(entries: BranchLedgerEntry[]): Promise<void> {
  if (!firebaseFirestore || !isFirebaseConfigured) {
    throw new Error('Firestore is not configured.');
  }

  await ensureSharedUser();
  const collectionName = await resolveLedgerCollection();
  const compacted = compactBranchLedgerForCloud(entries);

  const chunks = buildChunkMap([
    {
      key: 'ledger',
      items: compacted,
      toPayload: (slice) => ({ kind: 'branchLedger', entries: slice }),
    },
  ]);

  await writeAdaptiveDocument({
    collectionName,
    docId: LEDGER_DOC_ID,
    chunks,
    manifestMeta: {
      kind: 'branchLedger',
      version: SCHEMA_VERSION,
      totalEntries: compacted.length,
    },
    legacyPayload: cleanFirestoreValue({
      kind: 'branchLedger',
      entries: compacted,
      version: 1,
    }),
  });
}
