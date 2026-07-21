import { useCallback, useEffect, useRef, useState } from 'react';
import { ensureSharedUser } from '../services/firebaseAuth';
import { subscribeToRemoteYearData, uploadRemoteYearData } from '../services/yearDataRemote';
import { fetchRemoteYearData } from '../services/yearDataRemote';
import { YearData } from '../types';
import { canonicalizeYearData, computeYearDataHash } from '../utils/yearData';
import { isFirebaseConfigured } from '../lib/firebase';

const STORAGE_KEY = 'clientYearData';

export type SyncStatus = 'offline' | 'connecting' | 'syncing' | 'online' | 'error';

const loadFromLocalStorage = (): YearData[] => {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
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

const persistToLocalStorage = (value: YearData[]) => {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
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

export const useYearDataSync = (): UseYearDataSyncResult => {
  const isRemoteEnabled = isFirebaseConfigured;
  const [yearDataList, setYearDataListState] = useState<YearData[]>(() => loadFromLocalStorage());
  const [status, setStatus] = useState<SyncStatus>(() => (isRemoteEnabled ? 'connecting' : 'offline'));
  const [error, setError] = useState<Error | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [isInitialSyncComplete, setInitialSyncComplete] = useState<boolean>(() => !isRemoteEnabled);

  const remoteHashRef = useRef<string | null>(null);
  const lastPushedHashRef = useRef<string | null>(null);
  const isSyncingRef = useRef<boolean>(false);
  const pendingPushRef = useRef<{ data: YearData[]; hash: string } | null>(null);
  useEffect(() => {
    if (!isRemoteEnabled) {
      return;
    }

    let unsubscribe: (() => void) | null = null;
    let cancelled = false;

    const start = async () => {
      try {
        setStatus(prev => (prev === 'offline' ? 'connecting' : prev));
        await ensureSharedUser();
        if (cancelled) {
          return;
        }

        unsubscribe = subscribeToRemoteYearData(
          payload => {
            // Debug: incoming remote payload
            // eslint-disable-next-line no-console
            console.debug('[sync] remote payload received', { yearsCount: payload.data?.length ?? 0, updatedAt: payload.updatedAt });
            remoteHashRef.current = computeYearDataHash(payload.data);
            lastPushedHashRef.current = remoteHashRef.current;
            setInitialSyncComplete(true);
            setStatus('online');
            if (payload.updatedAt) {
              setLastSyncedAt(payload.updatedAt);
            }
            setError(null);

            // if we have a pending push (failed earlier while offline), try to push it now that remote is reachable
            if (pendingPushRef.current) {
              const p = pendingPushRef.current;
              // eslint-disable-next-line no-console
              console.debug('[sync] remote available - attempting pending push', { hash: p.hash });
              void pushRemote(p.data, p.hash);
            }

            setYearDataListState(prev => {
              const canonical = canonicalizeYearData(payload.data);
              const incomingHash = computeYearDataHash(canonical);
              const previousHash = computeYearDataHash(prev);
              if (incomingHash === previousHash) {
                return prev;
              }
              // Debug: remote -> local update
              // eslint-disable-next-line no-console
              console.debug('[sync] applying remote -> local update', { incomingHash, previousHash });
              persistToLocalStorage(canonical);
              return canonical;
            });
          },
          listenerError => {
            // eslint-disable-next-line no-console
            console.error('Remote sync listener error', listenerError);
            setError(listenerError);
            setStatus('error');
          },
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
  }, [isRemoteEnabled]);

  const pushRemote = useCallback(
    async (data: YearData[], hash: string) => {
      if (!isRemoteEnabled || !isInitialSyncComplete) {
        return;
      }
      // Debug: check why we might skip pushing
      // eslint-disable-next-line no-console
      console.debug('[sync] pushRemote called', { hash, remoteHash: remoteHashRef.current, lastPushedHash: lastPushedHashRef.current });
      if (hash === remoteHashRef.current || hash === lastPushedHashRef.current) {
        // eslint-disable-next-line no-console
        console.debug('[sync] pushRemote skipped: hash matches remote/lastPushed', { hash });
        return;
      }
      try {
        isSyncingRef.current = true;
        setStatus(prev => (prev === 'online' ? 'syncing' : prev));
        // Debug: starting upload
        // eslint-disable-next-line no-console
        console.debug('[sync] uploading remote year data', { yearsCount: data?.length ?? 0 });
        await uploadRemoteYearData(data);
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
        pendingPushRef.current = { data, hash };
        // eslint-disable-next-line no-console
        console.error('[sync] upload failed', normalized);
      } finally {
        isSyncingRef.current = false;
      }
    },
    [isRemoteEnabled, isInitialSyncComplete],
  );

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
      let canonicalForPush: YearData[] | null = null;
      let hashForPush: string | null = null;

      setYearDataListState(prev => {
        const nextValue = typeof value === 'function' ? (value as (current: YearData[]) => YearData[])(prev) : value;
        const canonical = canonicalizeYearData(nextValue);
        persistToLocalStorage(canonical);
        canonicalForPush = canonical;
        hashForPush = computeYearDataHash(canonical);
        // eslint-disable-next-line no-console
        console.debug('[sync] setYearDataList local update', { hashForPush, yearsCount: canonical?.length ?? 0 });
        return canonical;
      });

      if (canonicalForPush && hashForPush) {
        void pushRemote(canonicalForPush, hashForPush);
      }
    },
    [pushRemote],
  );

  const triggerSync = useCallback(async () => {
    if (!isRemoteEnabled) {
      return;
    }
    if (isSyncingRef.current) {
      return;
    }
    const canonical = canonicalizeYearData(yearDataList);
    const hash = computeYearDataHash(canonical);
    await pushRemote(canonical, hash);
  }, [isRemoteEnabled, pushRemote, yearDataList]);

  useEffect(() => {
    persistToLocalStorage(yearDataList);
  }, [yearDataList]);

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
        setStatus(prev => (prev === 'offline' ? 'connecting' : prev));
        // fetch remote snapshot once
        const payload = await fetchRemoteYearData();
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
        setYearDataListState(() => {
          persistToLocalStorage(canonical);
          return canonical;
        });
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
