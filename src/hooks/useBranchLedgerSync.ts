import { useCallback, useEffect, useRef, useState } from 'react';
import { firebaseAuth, isFirebaseConfigured } from '../lib/firebase';
import { ensureSharedUser, hasSharedAuthCredentials } from '../services/firebaseAuth';
import {
  fetchRemoteBranchLedger,
  subscribeToRemoteBranchLedger,
  uploadRemoteBranchLedger,
} from '../services/branchLedgerRemote';
import type { BranchLedgerEntry } from '../types';
import { canonicalizeBranchLedgerEntries } from '../utils/branchLedger';
import type { SyncStatus } from './useYearDataSync';

export const BRANCH_LEDGER_STORAGE_KEY = 'branchLedgerEntries_v1';

function loadFromLocalStorage(): BranchLedgerEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(BRANCH_LEDGER_STORAGE_KEY);
    if (!raw) return [];
    return canonicalizeBranchLedgerEntries(JSON.parse(raw));
  } catch (err) {
    console.warn('[BranchLedgerSync] Failed to read local ledger cache:', err);
    return [];
  }
}

function persistToLocalStorage(entries: BranchLedgerEntry[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BRANCH_LEDGER_STORAGE_KEY, JSON.stringify(entries));
  } catch (err) {
    console.warn('[BranchLedgerSync] Failed to write local ledger cache:', err);
  }
}

function computeEntriesSignature(entries: BranchLedgerEntry[]): string {
  const canonical = canonicalizeBranchLedgerEntries(entries);
  if (!canonical.length) return 'empty';
  const raw = JSON.stringify(canonical);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${canonical.length}:${(h1 >>> 0).toString(36)}:${(h2 >>> 0).toString(36)}`;
}

export interface UseBranchLedgerSyncResult {
  entries: BranchLedgerEntry[];
  setEntries: (
    value: BranchLedgerEntry[] | ((prev: BranchLedgerEntry[]) => BranchLedgerEntry[]),
  ) => void;
  status: SyncStatus;
  lastSyncedAt: Date | null;
  error: Error | null;
  isRemoteEnabled: boolean;
  isInitialSyncComplete: boolean;
  triggerSync: () => Promise<void>;
  refreshFromRemote: () => Promise<void>;
}

export const useBranchLedgerSync = (): UseBranchLedgerSyncResult => {
  const isRemoteEnabled = isFirebaseConfigured;
  const [entries, setEntriesState] = useState<BranchLedgerEntry[]>(loadFromLocalStorage);
  const [status, setStatus] = useState<SyncStatus>(() => (isRemoteEnabled ? 'connecting' : 'offline'));
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [isInitialSyncComplete, setInitialSyncComplete] = useState<boolean>(() => !isRemoteEnabled);
  const [authUid, setAuthUid] = useState<string | null>(() => firebaseAuth?.currentUser?.uid ?? null);

  const currentRef = useRef<BranchLedgerEntry[]>(entries);
  const hasInitialCloudRef = useRef(!isRemoteEnabled);
  const readyRef = useRef(!isRemoteEnabled);
  const remoteSigRef = useRef<string | null>(null);
  const lastPushedSigRef = useRef<string | null>(null);
  const syncingRef = useRef(false);
  const pendingRef = useRef<{ entries: BranchLedgerEntry[]; sig: string } | null>(null);

  currentRef.current = entries;

  useEffect(() => {
    if (!isRemoteEnabled || !firebaseAuth) return;
    return firebaseAuth.onAuthStateChanged((user) => {
      setAuthUid(user?.uid ?? null);
    });
  }, [isRemoteEnabled]);

  const pushLatest = useCallback(
    async (nextEntries: BranchLedgerEntry[], nextSig: string) => {
      if (!isRemoteEnabled) return;
      if (syncingRef.current) {
        pendingRef.current = { entries: nextEntries, sig: nextSig };
        return;
      }

      syncingRef.current = true;
      setStatus('syncing');
      try {
        await uploadRemoteBranchLedger(nextEntries);
        remoteSigRef.current = nextSig;
        lastPushedSigRef.current = nextSig;
        setLastSyncedAt(new Date());
        setStatus('online');
        setError(null);
      } catch (err) {
        console.error('[BranchLedgerSync] Failed to upload ledger entries:', err);
        setStatus('error');
        setError(err instanceof Error ? err : new Error(String(err)));
      } finally {
        syncingRef.current = false;
        const queued = pendingRef.current;
        if (queued && queued.sig !== remoteSigRef.current) {
          pendingRef.current = null;
          void pushLatest(queued.entries, queued.sig);
        }
      }
    },
    [isRemoteEnabled],
  );

  useEffect(() => {
    const handleRestored = () => {
      const restored = loadFromLocalStorage();
      const restoredSig = computeEntriesSignature(restored);
      currentRef.current = restored;
      setEntriesState(restored);
      if (isRemoteEnabled && readyRef.current) {
        void pushLatest(restored, restoredSig);
      }
    };

    window.addEventListener('shreenath-data-restored', handleRestored);
    return () => {
      window.removeEventListener('shreenath-data-restored', handleRestored);
    };
  }, [isRemoteEnabled, pushLatest]);

  useEffect(() => {
    if (!isRemoteEnabled) return;

    let cancelled = false;
    let unsub: (() => void) | null = null;
    let retryTimer: number | undefined;
    let serverVerifyStarted = false;

    const applyRemote = (remoteEntries: BranchLedgerEntry[], updatedAt: Date | null, hasCloudDoc: boolean) => {
      if (cancelled) return;
      const isInitial = !hasInitialCloudRef.current;
      hasInitialCloudRef.current = true;
      readyRef.current = true;
      setInitialSyncComplete(true);
      setStatus('online');
      setLastSyncedAt(updatedAt ?? new Date());
      setError(null);

      const canonicalRemote = canonicalizeBranchLedgerEntries(remoteEntries);
      const remoteSig = computeEntriesSignature(canonicalRemote);
      remoteSigRef.current = remoteSig;

      // If no cloud ledger exists yet and this device has local entries, push them smoothly.
      if (!hasCloudDoc && canonicalRemote.length === 0 && currentRef.current.length > 0) {
        const localSig = computeEntriesSignature(currentRef.current);
        void pushLatest(currentRef.current, localSig);
        return;
      }

      if (isInitial || remoteSig !== computeEntriesSignature(currentRef.current)) {
        lastPushedSigRef.current = remoteSig;
        currentRef.current = canonicalRemote;
        persistToLocalStorage(canonicalRemote);
        setEntriesState(canonicalRemote);
      }
    };

    const connect = async () => {
      try {
        setStatus((prev) => (prev === 'online' ? 'online' : 'connecting'));
        await ensureSharedUser();
      } catch (err) {
        if (cancelled) return;
        console.warn('[BranchLedgerSync] Shared auth skipped/failed:', err);
        if (!hasSharedAuthCredentials()) {
          setStatus('offline');
          return;
        }
        setStatus('error');
        setError(err instanceof Error ? err : new Error(String(err)));
        retryTimer = window.setTimeout(connect, 5000);
        return;
      }

      if (cancelled) return;

      unsub = subscribeToRemoteBranchLedger(
        (payload) => {
          const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
          if (payload.hasPendingWrites && isOnline) {
            return;
          }
          if (payload.fromCache && isOnline) {
            if (!serverVerifyStarted) {
              serverVerifyStarted = true;
              void fetchRemoteBranchLedger({ fromServer: true })
                .then((fresh) => {
                  if (fresh && !cancelled) {
                    applyRemote(fresh.entries, fresh.updatedAt, fresh.hasCloudDoc);
                  }
                })
                .catch(() => {});
            }
            if (payload.entries.length === 0 && !hasInitialCloudRef.current) return;
          }
          applyRemote(payload.entries, payload.updatedAt, payload.hasCloudDoc);
        },
        (err) => {
          if (cancelled) return;
          console.error('[BranchLedgerSync] Snapshot listener error:', err);
          setStatus('error');
          setError(err);
        },
      );
    };

    void connect();

    return () => {
      cancelled = true;
      unsub?.();
      if (retryTimer !== undefined) {
        window.clearTimeout(retryTimer);
      }
    };
  }, [isRemoteEnabled, authUid, pushLatest]);

  const setEntries = useCallback(
    (value: BranchLedgerEntry[] | ((prev: BranchLedgerEntry[]) => BranchLedgerEntry[])) => {
      const rawNext = typeof value === 'function' ? value(currentRef.current) : value;
      const next = canonicalizeBranchLedgerEntries(rawNext);
      const nextSig = computeEntriesSignature(next);

      currentRef.current = next;
      persistToLocalStorage(next);
      setEntriesState(next);

      if (isRemoteEnabled && readyRef.current && nextSig !== lastPushedSigRef.current) {
        void pushLatest(next, nextSig);
      }
    },
    [isRemoteEnabled, pushLatest],
  );

  const triggerSync = useCallback(async () => {
    if (!isRemoteEnabled) return;
    const latest = currentRef.current;
    await pushLatest(latest, computeEntriesSignature(latest));
  }, [isRemoteEnabled, pushLatest]);

  const refreshFromRemote = useCallback(async () => {
    if (!isRemoteEnabled) return;
    setStatus('syncing');
    try {
      const fresh = await fetchRemoteBranchLedger({ fromServer: true });
      if (fresh) {
        const canonical = canonicalizeBranchLedgerEntries(fresh.entries);
        const sig = computeEntriesSignature(canonical);
        remoteSigRef.current = sig;
        lastPushedSigRef.current = sig;
        hasInitialCloudRef.current = true;
        readyRef.current = true;
        setInitialSyncComplete(true);
        currentRef.current = canonical;
        persistToLocalStorage(canonical);
        setEntriesState(canonical);
        setLastSyncedAt(fresh.updatedAt ?? new Date());
        setStatus('online');
        setError(null);
      }
    } catch (err) {
      console.error('[BranchLedgerSync] Manual refresh failed:', err);
      setStatus('error');
      setError(err instanceof Error ? err : new Error(String(err)));
    }
  }, [isRemoteEnabled]);

  return {
    entries,
    setEntries,
    status,
    lastSyncedAt,
    error,
    isRemoteEnabled,
    isInitialSyncComplete,
    triggerSync,
    refreshFromRemote,
  };
};
