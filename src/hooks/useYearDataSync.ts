import { useCallback, useEffect, useRef, useState } from 'react';
import { ensureSharedUser } from '../services/firebaseAuth';
import { subscribeToRemoteYearData, uploadRemoteYearData } from '../services/yearDataRemote';
import { fetchRemoteYearData } from '../services/yearDataRemote';
import { YearData } from '../types';
import { canonicalizeYearData, computeYearDataHash } from '../utils/yearData';
import { isFirebaseConfigured } from '../lib/firebase';

export type SyncStatus = 'offline' | 'connecting' | 'syncing' | 'online' | 'error';

const getStorageKey = (branch: string) => `clientYearData_${branch}`;

const loadFromLocalStorage = (branch: string): YearData[] => {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const key = getStorageKey(branch);
    let raw = window.localStorage.getItem(key);
    // If jamkandorna and not yet cached under branch key, fallback to legacy key
    if (!raw && branch === 'jamkandorna') {
      raw = window.localStorage.getItem('clientYearData');
    }
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return canonicalizeYearData(parsed);
  } catch (error) {
    console.error('Failed to read cached year data', error);
    return [];
  }
};

const persistToLocalStorage = (branch: string, value: YearData[]) => {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(getStorageKey(branch), JSON.stringify(value));
  } catch (error) {
    console.error('Failed to persist year data cache', error);
  }
};

interface UseYearDataSyncResult {
  yearDataList: YearData[];
  setYearDataList: (value: YearData[] | ((prev: YearData[]) => YearData[])) => void;
  status: SyncStatus;
  lastSyncedAt: Date | null;
  error: Error | null;
  isRemoteEnabled: boolean;
  isInitialSyncComplete: boolean;
  triggerSync: () => Promise<void>;
  refreshFromRemote: () => Promise<void>;
}

export const useYearDataSync = (branchId: string = 'jamkandorna'): UseYearDataSyncResult => {
  const isRemoteEnabled = isFirebaseConfigured;
  const [yearDataList, setYearDataListState] = useState<YearData[]>(() => loadFromLocalStorage(branchId));
  const [status, setStatus] = useState<SyncStatus>(() => (isRemoteEnabled ? 'connecting' : 'offline'));
  const [error, setError] = useState<Error | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [isInitialSyncComplete, setInitialSyncComplete] = useState<boolean>(() => !isRemoteEnabled);

  const currentData = useRef(yearDataList);
  const ready = useRef(!isRemoteEnabled);
  const hasReceivedInitialRemoteData = useRef(!isRemoteEnabled);
  const pushLatest = useRef<(data: YearData[], hash: string) => Promise<void>>(async () => {});
  const remoteHashRef = useRef<string | null>(null);
  const lastPushedHashRef = useRef<string | null>(null);
  const isSyncingRef = useRef<boolean>(false);
  const pendingPushRef = useRef<{ data: YearData[]; hash: string } | null>(null);

  // When branchId changes, switch local cache and reset sync markers
  useEffect(() => {
    const cached = loadFromLocalStorage(branchId);
    currentData.current = cached;
    setYearDataListState(cached);
    ready.current = !isRemoteEnabled;
    hasReceivedInitialRemoteData.current = !isRemoteEnabled;
    setInitialSyncComplete(!isRemoteEnabled);
    remoteHashRef.current = null;
    lastPushedHashRef.current = null;
    pendingPushRef.current = null;
  }, [branchId, isRemoteEnabled]);
  useEffect(() => {
    if (!isRemoteEnabled) {
      return;
    }

    let unsubscribe: (() => void) | null = null;
    let cancelled = false;

    const start = async () => {
      try {
        setStatus((prev) => (prev === 'offline' ? 'connecting' : prev));
        await ensureSharedUser();
        if (cancelled) {
          return;
        }

        unsubscribe = subscribeToRemoteYearData(
          (payload) => {
            // Debug: incoming remote payload
            // eslint-disable-next-line no-console
            console.debug('[sync] remote payload received', {
              yearsCount: payload.data?.length ?? 0,
              updatedAt: payload.updatedAt,
            });
            const canonical = canonicalizeYearData(payload.data);
            const isInitialDownload = !hasReceivedInitialRemoteData.current;
            hasReceivedInitialRemoteData.current = true;
            remoteHashRef.current = computeYearDataHash(canonical);
            lastPushedHashRef.current = remoteHashRef.current;
            ready.current = true;
            setInitialSyncComplete(true);
            setStatus('online');
            if (payload.updatedAt) {
              setLastSyncedAt(payload.updatedAt);
            }
            setError(null);

            // On initial download (e.g. fresh install / new device):
            // Always prioritize and display downloaded server data first.
            // Clear any pending push that may have been triggered before downloading.
            if (isInitialDownload) {
              pendingPushRef.current = null;
              currentData.current = canonical;
              persistToLocalStorage(branchId, canonical);
              setYearDataListState(canonical);
              return;
            }

            // If we have a pending push from user edits made after initial sync:
            if (pendingPushRef.current) {
              const p = pendingPushRef.current;
              // eslint-disable-next-line no-console
              console.debug('[sync] remote available - attempting pending push', { hash: p.hash });
              void pushLatest.current(p.data, p.hash);
            } else if (!isSyncingRef.current) {
              if (computeYearDataHash(currentData.current) !== computeYearDataHash(canonical)) {
                currentData.current = canonical;
                persistToLocalStorage(branchId, canonical);
                setYearDataListState(canonical);
              }
            }
          },
          (listenerError) => {
            // eslint-disable-next-line no-console
            console.error('Remote sync listener error', listenerError);
            setError(listenerError);
            setStatus('error');
          },
          branchId,
        );
      } catch (authError) {
        if (cancelled) {
          return;
        }
        const normalized = authError instanceof Error ? authError : new Error(String(authError));
        setError(normalized);
        setStatus('error');
        setInitialSyncComplete(true);
      }
    };

    void start();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [isRemoteEnabled, branchId]);

  const pushRemote = useCallback(
    async (data: YearData[], hash: string) => {
      if (!isRemoteEnabled) return;
      // Never push to server until initial download from server is complete
      if (!hasReceivedInitialRemoteData.current) {
        // eslint-disable-next-line no-console
        console.debug('[sync] pushRemote blocked: waiting for initial server download');
        return;
      }
      if (!ready.current || isSyncingRef.current) {
        pendingPushRef.current = { data, hash };
        return;
      }
      // Debug: check why we might skip pushing
      // eslint-disable-next-line no-console
      console.debug('[sync] pushRemote called', {
        hash,
        remoteHash: remoteHashRef.current,
        lastPushedHash: lastPushedHashRef.current,
      });
      if (hash === remoteHashRef.current || hash === lastPushedHashRef.current) {
        if (pendingPushRef.current?.hash === hash) pendingPushRef.current = null;
        // eslint-disable-next-line no-console
        console.debug('[sync] pushRemote skipped: hash matches remote/lastPushed', { hash });
        return;
      }
      let succeeded = false;
      try {
        isSyncingRef.current = true;
        setStatus((prev) => (prev === 'online' ? 'syncing' : prev));
        // Debug: starting upload
        // eslint-disable-next-line no-console
        console.debug('[sync] uploading remote year data', { yearsCount: data?.length ?? 0 });
        await uploadRemoteYearData(data, branchId);
        succeeded = true;
        lastPushedHashRef.current = hash;
        // clear any pending push that matches what we just pushed
        if (pendingPushRef.current && pendingPushRef.current.hash === hash) {
          pendingPushRef.current = null;
        }
        setStatus('online');
        setLastSyncedAt(new Date());
        setError(null);
        // eslint-disable-next-line no-console
        console.debug('[sync] upload successful', { hash });
      } catch (uploadError) {
        const normalized = uploadError instanceof Error ? uploadError : new Error(String(uploadError));
        setError(normalized);
        // mark offline so UI shows not-connected state and store pending push for retry
        setStatus('offline');
        lastPushedHashRef.current = null;
        // Preserve a more recent edit queued while this request was in flight.
        pendingPushRef.current ??= { data, hash };
        // eslint-disable-next-line no-console
        console.error('[sync] upload failed', normalized);
      } finally {
        isSyncingRef.current = false;
        if (succeeded && pendingPushRef.current && pendingPushRef.current.hash !== hash) {
          const pending = pendingPushRef.current;
          void pushLatest.current(pending.data, pending.hash);
        }
      }
    },
    [isRemoteEnabled, isInitialSyncComplete, branchId],
  );

  pushLatest.current = pushRemote;

  // when the browser/device regains network connectivity, try to push any pending changes
  useEffect(() => {
    if (!isRemoteEnabled) return;

    const tryPending = async () => {
      const pending = pendingPushRef.current;
      if (!pending) return;
      // eslint-disable-next-line no-console
      console.debug('[sync] network online - attempting pending push', { hash: pending.hash });
      try {
        await pushRemote(pending.data, pending.hash);
      } catch (e) {
        // keep pending for later
        // eslint-disable-next-line no-console
        console.debug('[sync] pending push retry failed', e);
      }
    };

    const onOnline = () => {
      void tryPending();
    };

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('online', onOnline);
    }

    return () => {
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('online', onOnline);
      }
    };
  }, [isRemoteEnabled, pushRemote]);

  const setYearDataList = useCallback(
    (value: YearData[] | ((prev: YearData[]) => YearData[])) => {
      const previous = currentData.current;
      const next = typeof value === 'function' ? value(previous) : value;
      const canonical = canonicalizeYearData(next);
      const hash = computeYearDataHash(canonical);
      if (hash === computeYearDataHash(previous)) return;
      currentData.current = canonical;
      persistToLocalStorage(branchId, canonical);
      setYearDataListState(canonical);
      void pushRemote(canonical, hash);
    },
    [pushRemote, branchId],
  );

  const triggerSync = useCallback(async () => {
    if (!isRemoteEnabled) {
      return;
    }
    if (isSyncingRef.current) {
      return;
    }
    const canonical = canonicalizeYearData(currentData.current);
    const hash = computeYearDataHash(canonical);
    await pushRemote(canonical, hash);
  }, [isRemoteEnabled, pushRemote, yearDataList]);

  useEffect(() => {
    persistToLocalStorage(branchId, yearDataList);
  }, [branchId, yearDataList]);

  useEffect(() => {
    if (!isRemoteEnabled) {
      setInitialSyncComplete(true);
    }
  }, [isRemoteEnabled]);

  return {
    yearDataList,
    setYearDataList,
    status,
    lastSyncedAt,
    error,
    isRemoteEnabled,
    isInitialSyncComplete,
    triggerSync,
    refreshFromRemote: async () => {
      if (!isRemoteEnabled) return;
      try {
        setStatus((prev) => (prev === 'offline' ? 'connecting' : prev));
        // fetch remote snapshot once
        const payload = await fetchRemoteYearData(branchId);
        if (!payload) {
          // nothing available remotely
          setInitialSyncComplete(true);
          setStatus('online');
          return;
        }
        // apply remote data to local state
        const canonical = canonicalizeYearData(payload.data ?? []);
        remoteHashRef.current = computeYearDataHash(canonical);
        lastPushedHashRef.current = remoteHashRef.current;
        pendingPushRef.current = null;
        currentData.current = canonical;
        ready.current = true;
        persistToLocalStorage(branchId, canonical);
        setYearDataListState(canonical);
        setInitialSyncComplete(true);
        setStatus('online');
        if (payload.updatedAt) setLastSyncedAt(payload.updatedAt);
        setError(null);
      } catch (err) {
        const normalized = err instanceof Error ? err : new Error(String(err));
        setError(normalized);
        setStatus('error');
      }
    },
  };
};


1008154