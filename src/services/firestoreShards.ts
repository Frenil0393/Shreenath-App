import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  serverTimestamp,
  setDoc,
  writeBatch,
  type DocumentData,
  type Unsubscribe,
} from 'firebase/firestore';
import { firebaseFirestore } from '../lib/firebase';

export const CHUNK_RECORD_LIMIT = 400;
export const FIRESTORE_FREE_TIER_BYTES = 1024 * 1024 * 1024; // 1 GiB
export const FIRESTORE_SINGLE_DOC_LIMIT_BYTES = 1048576; // 1 MiB

export type CloudStorageMode = 'sharded' | 'single-doc' | 'unknown';

let detectedShardSupport: boolean | null = null;
const shardModeListeners = new Set<(mode: CloudStorageMode) => void>();
const knownServerChunkHashes = new Map<string, Map<string, string>>();

function docCacheKey(collectionName: string, docId: string): string {
  return `${collectionName}/${docId}`;
}

function recordKnownChunkHashes(collectionName: string, docId: string, chunks: Map<string, DocumentData>) {
  const next = new Map<string, string>();
  chunks.forEach((data, id) => {
    const h = data?.hash;
    next.set(id, typeof h === 'string' ? h : '');
  });
  knownServerChunkHashes.set(docCacheKey(collectionName, docId), next);
}

export function getCloudStorageMode(): CloudStorageMode {
  if (detectedShardSupport === true) return 'sharded';
  if (detectedShardSupport === false) return 'single-doc';
  return 'unknown';
}

export function onCloudStorageModeChange(listener: (mode: CloudStorageMode) => void): () => void {
  shardModeListeners.add(listener);
  return () => {
    shardModeListeners.delete(listener);
  };
}

function setShardSupport(supported: boolean) {
  if (detectedShardSupport === supported) return;
  detectedShardSupport = supported;
  const mode = getCloudStorageMode();
  shardModeListeners.forEach((cb) => cb(mode));
}

export function isPermissionDeniedError(error: unknown): boolean {
  const code = (error as { code?: string; message?: string } | null)?.code;
  const message = (error as { message?: string } | null)?.message || '';
  return code === 'permission-denied' || /missing or insufficient permissions/i.test(message);
}

/**
 * Strips `undefined` values recursively so Firestore writes never reject optional fields.
 */
export function cleanFirestoreValue<T>(value: T): T {
  if (value === undefined) return undefined as T;
  if (value === null) return null as T;
  if (Array.isArray(value)) {
    return value.map((item) => (item === undefined ? null : cleanFirestoreValue(item))) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>)) {
      const v = (value as Record<string, unknown>)[key];
      if (v === undefined) continue;
      const cleaned = cleanFirestoreValue(v);
      if (cleaned !== undefined) {
        out[key] = cleaned;
      }
    }
    return out as T;
  }
  return value;
}

/**
 * Fast deterministic FNV-1a 32-bit hex digest for chunk diffing (avoids full rewrites on small edits).
 */
export function hashString(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export interface ShardChunkInput {
  id: string;
  payload: Record<string, unknown>;
}

/**
 * Splits items into fixed-size deterministic shard entries keyed `${prefix}__${index}`.
 */
export function buildChunkMap<T>(
  buckets: { key: string; items: T[]; toPayload: (slice: T[], chunkIndex: number) => Record<string, unknown> }[],
  chunkSize = CHUNK_RECORD_LIMIT,
): Map<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  for (const bucket of buckets) {
    const safeKey = bucket.key.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'bucket';
    const items = bucket.items || [];
    for (let i = 0, idx = 0; i < items.length; i += chunkSize, idx++) {
      const slice = items.slice(i, i + chunkSize);
      const id = `${safeKey}__${idx}`;
      const raw = cleanFirestoreValue(bucket.toPayload(slice, idx));
      const hash = hashString(JSON.stringify(raw));
      map.set(id, { ...raw, hash });
    }
  }
  return map;
}

export interface AdaptiveReadResult {
  chunks: Map<string, DocumentData>;
  rootData: DocumentData | null;
  usingShards: boolean;
  fromCache?: boolean;
  hasPendingWrites?: boolean;
}

function isOfflineFetchError(error: unknown): boolean {
  const code = (error as { code?: string; message?: string } | null)?.code;
  const message = (error as { message?: string } | null)?.message || '';
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    /client is offline|failed to get document.*offline|network|unavailable/i.test(message)
  );
}

/**
 * Reads subcollection `chunks` when rules permit, gracefully falling back to root doc otherwise.
 */
export async function readAdaptiveDocument(
  collectionName: string,
  docId: string,
  options?: { fromServer?: boolean },
): Promise<AdaptiveReadResult | null> {
  if (!firebaseFirestore) return null;
  const rootRef = doc(firebaseFirestore, collectionName, docId);
  const chunksRef = collection(firebaseFirestore, collectionName, docId, 'chunks');

  const rootSnap = options?.fromServer ? await getDocFromServer(rootRef) : await getDoc(rootRef);
  const rootData = rootSnap.exists() ? rootSnap.data() : null;

  if (detectedShardSupport === false) {
    return {
      chunks: new Map(),
      rootData,
      usingShards: false,
      fromCache: rootSnap.metadata.fromCache,
      hasPendingWrites: rootSnap.metadata.hasPendingWrites,
    };
  }

  try {
    const chunksSnap = options?.fromServer ? await getDocsFromServer(chunksRef) : await getDocs(chunksRef);
    setShardSupport(true);
    const chunks = new Map<string, DocumentData>();
    chunksSnap.forEach((d) => chunks.set(d.id, d.data()));
    const fromCache = rootSnap.metadata.fromCache || chunksSnap.metadata.fromCache;
    if (options?.fromServer || !fromCache) {
      recordKnownChunkHashes(collectionName, docId, chunks);
    }
    return {
      chunks,
      rootData,
      usingShards: true,
      fromCache,
      hasPendingWrites: rootSnap.metadata.hasPendingWrites || chunksSnap.metadata.hasPendingWrites,
    };
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      setShardSupport(false);
      return {
        chunks: new Map(),
        rootData,
        usingShards: false,
        fromCache: rootSnap.metadata.fromCache,
        hasPendingWrites: rootSnap.metadata.hasPendingWrites,
      };
    }
    throw err;
  }
}

/**
 * Subscribes to both chunk subcollection (when permitted) and root document without race-condition flashes.
 */
export function subscribeAdaptiveDocument(
  collectionName: string,
  docId: string,
  onResolve: (result: AdaptiveReadResult) => void,
  onError?: (error: Error) => void,
): Unsubscribe | null {
  if (!firebaseFirestore) return null;
  const rootRef = doc(firebaseFirestore, collectionName, docId);
  const chunksRef = collection(firebaseFirestore, collectionName, docId, 'chunks');

  let disposed = false;
  let rootResolved = false;
  let rootFromCache = false;
  let rootHasPendingWrites = false;
  let rootData: DocumentData | null = null;
  let chunksResolved = detectedShardSupport === false;
  let chunksFromCache = false;
  let chunksHasPendingWrites = false;
  let chunksBlocked = detectedShardSupport === false;
  const chunkMap = new Map<string, DocumentData>();
  let unsubChunks: Unsubscribe | null = null;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  const isManifestInSyncWithChunks = (): boolean => {
    if (chunksBlocked || !rootData || rootData.schemaVersion !== 2) return true;
    const expectedIds = Array.isArray(rootData.chunkIds) ? (rootData.chunkIds as unknown[]) : null;
    if (expectedIds) {
      if (chunkMap.size !== expectedIds.length) return false;
      for (const rawId of expectedIds) {
        if (typeof rawId !== 'string' || !chunkMap.has(rawId)) return false;
      }
      return true;
    }
    if (typeof rootData.chunkCount === 'number') {
      return chunkMap.size === rootData.chunkCount;
    }
    return true;
  };

  const emitNow = () => {
    flushTimer = null;
    if (disposed || !rootResolved || (!chunksResolved && !chunksBlocked)) return;
    const fromCache = rootFromCache || chunksFromCache;
    const hasPendingWrites = rootHasPendingWrites || chunksHasPendingWrites;
    if (!chunksBlocked && !fromCache && !hasPendingWrites) {
      recordKnownChunkHashes(collectionName, docId, chunkMap);
    }
    onResolve({
      chunks: new Map(chunkMap),
      rootData,
      usingShards: !chunksBlocked,
      fromCache,
      hasPendingWrites,
    });
  };

  const scheduleEmit = () => {
    if (disposed || !rootResolved || (!chunksResolved && !chunksBlocked)) return;
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
    }
    // Emit immediately (0ms) when manifest and chunks match, or wait 35ms for sibling listener during mid-commit transitions.
    const delayMs = isManifestInSyncWithChunks() ? 0 : 35;
    flushTimer = setTimeout(emitNow, delayMs);
  };

  const unsubRoot = onSnapshot(
    rootRef,
    { includeMetadataChanges: true },
    (snap) => {
      rootResolved = true;
      rootFromCache = snap.metadata.fromCache;
      rootHasPendingWrites = snap.metadata.hasPendingWrites;
      rootData = snap.exists() ? snap.data() : null;
      scheduleEmit();
    },
    (err) => {
      onError?.(err instanceof Error ? err : new Error(String(err)));
    },
  );

  if (!chunksBlocked) {
    unsubChunks = onSnapshot(
      chunksRef,
      { includeMetadataChanges: true },
      (snap) => {
        setShardSupport(true);
        chunksResolved = true;
        chunksFromCache = snap.metadata.fromCache;
        chunksHasPendingWrites = snap.metadata.hasPendingWrites;
        chunkMap.clear();
        snap.forEach((d) => chunkMap.set(d.id, d.data()));
        scheduleEmit();
      },
      (err) => {
        if (isPermissionDeniedError(err)) {
          setShardSupport(false);
          chunksBlocked = true;
          chunksFromCache = false;
          chunksHasPendingWrites = false;
          chunksResolved = true;
          chunkMap.clear();
          scheduleEmit();
          return;
        }
        onError?.(err instanceof Error ? err : new Error(String(err)));
      },
    );
  }

  return () => {
    disposed = true;
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    unsubRoot();
    unsubChunks?.();
  };
}

/**
 * Writes chunked documents (diff-only batches + lightweight root manifest) atomically when rules permit,
 * or falls back cleanly to writing the legacy single-document payload under older Firestore rules.
 */
export async function writeAdaptiveDocument(options: {
  collectionName: string;
  docId: string;
  chunks: Map<string, Record<string, unknown>>;
  manifestMeta: Record<string, unknown>;
  legacyPayload: Record<string, unknown>;
}): Promise<'sharded' | 'single-doc'> {
  if (!firebaseFirestore) {
    throw new Error('Firestore is not configured.');
  }

  const { collectionName, docId, chunks, manifestMeta, legacyPayload } = options;
  const rootRef = doc(firebaseFirestore, collectionName, docId);

  if (detectedShardSupport !== false) {
    try {
      const chunksRef = collection(firebaseFirestore, collectionName, docId, 'chunks');
      const cacheKey = docCacheKey(collectionName, docId);
      let existingHashes = knownServerChunkHashes.get(cacheKey);
      if (!existingHashes) {
        // Cold write before live listener/read settled: fetch authoritative server chunks once so stale cache cannot skip deletes.
        let existingSnap;
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          try {
            existingSnap = await getDocsFromServer(chunksRef);
          } catch (serverErr) {
            if (!isOfflineFetchError(serverErr)) {
              throw serverErr;
            }
            existingSnap = await getDocs(chunksRef);
          }
        } else {
          existingSnap = await getDocs(chunksRef);
        }
        setShardSupport(true);

        existingHashes = new Map<string, string>();
        existingSnap.forEach((d) => {
          const h = d.data()?.hash;
          existingHashes!.set(d.id, typeof h === 'string' ? h : '');
        });
      }

      const ops: { type: 'set' | 'delete'; id: string; data?: Record<string, unknown> }[] = [];
      chunks.forEach((data, id) => {
        if (existingHashes!.get(id) !== data.hash) {
          ops.push({ type: 'set', id, data });
        }
      });
      existingHashes.forEach((_h, id) => {
        if (!chunks.has(id)) {
          ops.push({ type: 'delete', id });
        }
      });

      const manifestDoc = {
        ...cleanFirestoreValue(manifestMeta),
        schemaVersion: 2,
        chunkCount: chunks.size,
        chunkIds: Array.from(chunks.keys()),
        updatedAt: serverTimestamp(),
      };

      const BATCH_MAX = 400; // Firestore hard batch limit is 500; reserving room for rootRef keeps final commit <= 401 ops.
      if (ops.length === 0) {
        await setDoc(rootRef, manifestDoc, { merge: false });
      } else {
        for (let i = 0; i < ops.length; i += BATCH_MAX) {
          const isFinalBatch = i + BATCH_MAX >= ops.length;
          const batch = writeBatch(firebaseFirestore);
          const slice = ops.slice(i, i + BATCH_MAX);
          for (const op of slice) {
            const ref = doc(firebaseFirestore, collectionName, docId, 'chunks', op.id);
            if (op.type === 'set' && op.data) {
              batch.set(ref, op.data);
            } else {
              batch.delete(ref);
            }
          }
          if (isFinalBatch) {
            batch.set(rootRef, manifestDoc, { merge: false });
          }
          await batch.commit();
        }
      }

      recordKnownChunkHashes(collectionName, docId, chunks);
      return 'sharded';
    } catch (err) {
      if (!isPermissionDeniedError(err)) {
        throw err;
      }
      setShardSupport(false);
      console.info(
        `[sync] Subcollection writes on ${collectionName}/${docId}/chunks blocked by deployed Firestore rules; using compact single-doc fallback.`,
      );
    }
  }

  await setDoc(rootRef, cleanFirestoreValue({ ...legacyPayload, updatedAt: serverTimestamp() }), {
    merge: false,
  });
  return 'single-doc';
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(3)} GB`;
}
