import { useCallback, useEffect, useRef, useState } from 'react';
import { ensureSharedUser, hasSharedAuthCredentials } from '../services/firebaseAuth';
import { subscribeToRemoteYearData, uploadRemoteYearData, fetchRemoteYearData } from '../services/yearDataRemote';
import { hashString } from '../services/firestoreShards';
import type { TrashRecordItem, YearData } from '../types';
import { canonicalizeYearData, computeYearDataHash } from '../utils/yearData';
import { canonicalizeTrashItems } from '../utils/trash';
import { firebaseAuth, isFirebaseConfigured } from '../lib/firebase';

export type SyncStatus = 'offline' | 'connecting' | 'syncing' | 'online' | 'error';

const getStorageKey = (branch: string) => `clientYearData_${branch}`;
const getTrashStorageKey = (branch: string) => `clientTrashData_${branch}`;
const getDirtyStorageKey = (branch: string) => `clientYearDataDirty_${branch}`;

const computeTrashHash = (trash: TrashRecordItem[]): string =>
  trash.length === 0 ? 'empty' : `${trash.length}:${hashString(JSON.stringify(trash))}`;

const computeSyncStateHash = (years: YearData[], trash: TrashRecordItem[]): string =>
  `${computeYearDataHash(years)}::${computeTrashHash(trash)}`;

const readDirtyHash = (branch: string): string | null => {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(getDirtyStorageKey(branch));
  } catch {
    return null;
  }
};

const writeDirtyHash = (branch: string, hash: string | null) => {
  if (typeof window === 'undefined') return;
  try {
    if (hash) {
      window.localStorage.setItem(getDirtyStorageKey(branch), hash);
    } else {
      window.localStorage.removeItem(getDirtyStorageKey(branch));
    }
  } catch {
    // ignore storage quota failures on dirty marker
  }
};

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

const loadTrashFromLocalStorage = (branch: string): TrashRecordItem[] => {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(getTrashStorageKey(branch));
    if (!raw) {
      return [];
    }
    return canonicalizeTrashItems(JSON.parse(raw));
  } catch (error) {
    console.error('Failed to read cached trash data', error);
    return [];
  }
};

const persistToLocalStorage = (branch: string, value: YearData[], trash?: TrashRecordItem[]) => {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(getStorageKey(branch), JSON.stringify(value));
    if (trash !== undefined) {
      window.localStorage.setItem(getTrashStorageKey(branch), JSON.stringify(trash));
    }
  } catch (error) {
    console.error('Failed to persist year data cache', error);
  }
};

const branchMemoryCache = new Map<
  string,
  { data: YearData[]; trash: TrashRecordItem[]; hash: string; remoteHash: string | null; serverConfirmed: boolean }
>();

let pendingLocalPersist: { branch: string; value: YearData[]; trash: TrashRecordItem[]; timer: number | null } | null = null;
let flushListenersAttached = false;

const flushPendingLocalPersist = () => {
  if (!pendingLocalPersist) return;
  const { branch, value, trash, timer } = pendingLocalPersist;
  pendingLocalPersist = null;
  if (timer !== null) window.clearTimeout(timer);
  persistToLocalStorage(branch, value, trash);
};

const schedulePersistToLocalStorage = (branch: string, value: YearData[], trash: TrashRecordItem[]) => {
  if (typeof window === 'undefined') return;
  if (!flushListenersAttached) {
    flushListenersAttached = true;
    window.addEventListener('pagehide', flushPendingLocalPersist);
    window.addEventListener('beforeunload', flushPendingLocalPersist);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
          flushPendingLocalPersist();
        }
      });
    }
  }
  if (pendingLocalPersist && pendingLocalPersist.branch !== branch) {
    flushPendingLocalPersist();
  }
  if (pendingLocalPersist?.timer !== null && pendingLocalPersist?.timer !== undefined) {
    window.clearTimeout(pendingLocalPersist.timer);
  }
  const timer = window.setTimeout(() => {
    flushPendingLocalPersist();
  }, 0);
  pendingLocalPersist = { branch, value, trash, timer };
};

const getBranchInitialState = (branch: string) => {
  const mem = branchMemoryCache.get(branch);
  if (mem) {
    const prunedTrash = canonicalizeTrashItems(mem.trash);
    if (prunedTrash.length !== mem.trash.length) {
      mem.trash = prunedTrash;
      mem.hash = computeSyncStateHash(mem.data, prunedTrash);
    }
    return mem;
  }
  const data = loadFromLocalStorage(branch);
  const trash = loadTrashFromLocalStorage(branch);
  const hash = computeSyncStateHash(data, trash);
  const entry = { data, trash, hash, remoteHash: null, serverConfirmed: false };
  branchMemoryCache.set(branch, entry);
  return entry;
};

export interface YearAndTrashState {
  years: YearData[];
  trash: TrashRecordItem[];
}

interface UseYearDataSyncResult {
  yearDataList: YearData[];
  setYearDataList: (value: YearData[] | ((prev: YearData[]) => YearData[])) => void;
  trashItems: TrashRecordItem[];
  setTrashItems: (value: TrashRecordItem[] | ((prev: TrashRecordItem[]) => TrashRecordItem[])) => void;
  commitYearAndTrash: (updater: (prev: YearAndTrashState) => YearAndTrashState) => void;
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
  const initialBranchState = getBranchInitialState(branchId);
  const [yearDataList, setYearDataListState] = useState<YearData[]>(initialBranchState.data);
  const [trashItems, setTrashItemsState] = useState<TrashRecordItem[]>(initialBranchState.trash);
  const [status, setStatus] = useState<SyncStatus>(() => (isRemoteEnabled ? 'connecting' : 'offline'));
  const [error, setError] = useState<Error | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [isInitialSyncComplete, setInitialSyncComplete] = useState<boolean>(() => !isRemoteEnabled);

  const currentData = useRef(yearDataList);
  const currentTrash = useRef(trashItems);
  const currentHashRef = useRef<string>(initialBranchState.hash);
  const ready = useRef(!isRemoteEnabled);
  const hasReceivedInitialRemoteData = useRef(!isRemoteEnabled);
  const hasServerConfirmedRef = useRef(!isRemoteEnabled);
  const pushLatest = useRef<(data: YearData[], trash: TrashRecordItem[], hash: string) => Promise<void>>(async () => {});
  const remoteHashRef = useRef<string | null>(initialBranchState.remoteHash);
  const lastPushedHashRef = useRef<string | null>(null);
  const isSyncingRef = useRef<boolean>(false);
  const activePushPromiseRef = useRef<Promise<void> | null>(null);
  const pendingPushRef = useRef<{ data: YearData[]; trash: TrashRecordItem[]; hash: string } | null>(null);
  const [authUid, setAuthUid] = useState<string | null>(() => firebaseAuth?.currentUser?.uid ?? null);

  useEffect(() => {
    if (!isRemoteEnabled || !firebaseAuth) return;
    return firebaseAuth.onAuthStateChanged((user) => {
      setAuthUid(user?.uid ?? null);
    });
  }, [isRemoteEnabled]);

  // When branchId changes, swap instantaneously from in-memory cache (or localStorage once per branch)
  useEffect(() => {
    flushPendingLocalPersist();
    const cachedState = getBranchInitialState(branchId);
    const cached = cachedState.data;
    const cachedTrash = cachedState.trash;
    const cachedHash = cachedState.hash;
    const dirtyHash = readDirtyHash(branchId);
    currentData.current = cached;
    currentTrash.current = cachedTrash;
    currentHashRef.current = cachedHash;
    setYearDataListState(cached);
    setTrashItemsState(cachedTrash);
    ready.current = !isRemoteEnabled || cachedState.serverConfirmed;
    hasReceivedInitialRemoteData.current = !isRemoteEnabled || cached.length > 0 || cachedState.serverConfirmed;
    hasServerConfirmedRef.current = !isRemoteEnabled;
    setInitialSyncComplete(!isRemoteEnabled || cached.length > 0 || cachedState.serverConfirmed);
    if (isRemoteEnabled && cached.length > 0) {
      setStatus('online');
    }
    remoteHashRef.current = cachedState.remoteHash;
    lastPushedHashRef.current = null;
    pendingPushRef.current =
      isRemoteEnabled && dirtyHash && dirtyHash === cachedHash
        ? { data: cached, trash: cachedTrash, hash: cachedHash }
        : null;
  }, [branchId, isRemoteEnabled]);

  useEffect(() => {
    if (!isRemoteEnabled) {
      return;
    }

    let unsubscribe: (() => void) | null = null;
    let cancelled = false;
    let retryTimer: number | undefined;
    let fallbackVerifyTimer: number | undefined;
    let attached = false;
    let serverVerifyTriggered = false;
    let hiddenAt = 0;

    const clearFallbackVerifyTimer = () => {
      if (fallbackVerifyTimer !== undefined) {
        clearTimeout(fallbackVerifyTimer);
        fallbackVerifyTimer = undefined;
      }
    };

    const applyDownloadedPayload = (
      canonical: YearData[],
      remoteTrash: TrashRecordItem[],
      updatedAt: Date | null,
      options?: { fromServer?: boolean },
    ) => {
      const fromServer = Boolean(options?.fromServer);
      if (fromServer) {
        hasServerConfirmedRef.current = true;
        clearFallbackVerifyTimer();
      }
      const isInitialDownload = !hasReceivedInitialRemoteData.current;
      const canonicalTrash = canonicalizeTrashItems(remoteTrash);
      const serverHash = computeSyncStateHash(canonical, canonicalTrash);
      hasReceivedInitialRemoteData.current = true;
      remoteHashRef.current = serverHash;
      ready.current = true;
      setInitialSyncComplete(true);
      setStatus('online');
      setLastSyncedAt(updatedAt ?? new Date());
      setError(null);

      // Preserve any explicit un-uploaded local mutation made offline or before cloud sync finished.
      const pending = pendingPushRef.current;
      if (pending) {
        if (pending.hash === serverHash) {
          pendingPushRef.current = null;
          lastPushedHashRef.current = serverHash;
          writeDirtyHash(branchId, null);
        } else {
          void pushLatest.current(pending.data, pending.trash, pending.hash);
          return;
        }
      }

      lastPushedHashRef.current = serverHash;
      writeDirtyHash(branchId, null);

      const memEntry = branchMemoryCache.get(branchId);
      if (memEntry) {
        memEntry.remoteHash = serverHash;
        memEntry.serverConfirmed = memEntry.serverConfirmed || fromServer;
      }

      // On initial download or remote change (when not locally pushing): update state if hash changed.
      if ((isInitialDownload || !isSyncingRef.current) && currentHashRef.current !== serverHash) {
        currentData.current = canonical;
        currentTrash.current = canonicalTrash;
        currentHashRef.current = serverHash;
        branchMemoryCache.set(branchId, {
          data: canonical,
          trash: canonicalTrash,
          hash: serverHash,
          remoteHash: serverHash,
          serverConfirmed: hasServerConfirmedRef.current,
        });
        schedulePersistToLocalStorage(branchId, canonical, canonicalTrash);
        setYearDataListState(canonical);
        setTrashItemsState(canonicalTrash);
      }
    };

    const verifyFromServer = () => {
      if (cancelled || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      void fetchRemoteYearData(branchId, { fromServer: true })
        .then((serverPayload) => {
          if (cancelled || !serverPayload) return;
          const serverCanonical = canonicalizeYearData(serverPayload.data ?? []);
          const serverTrash = canonicalizeTrashItems(serverPayload.trash ?? []);
          applyDownloadedPayload(serverCanonical, serverTrash, serverPayload.updatedAt ?? null, { fromServer: true });
        })
        .catch(() => {
          /* Leave live onSnapshot listener active to resolve once online */
        });
    };

    const start = async () => {
      if (cancelled || attached) return;
      try {
        if (!firebaseAuth?.currentUser && !hasSharedAuthCredentials()) {
          setStatus('offline');
          setInitialSyncComplete(true);
          return;
        }

        if (!firebaseAuth?.currentUser) {
          setStatus((prev) => (prev === 'offline' || prev === 'error' ? 'connecting' : prev));
          await ensureSharedUser();
        }
        if (cancelled || attached) {
          return;
        }

        attached = true;
        unsubscribe = subscribeToRemoteYearData(
          (payload) => {
            if (cancelled) return;
            const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
            // Ignore local uncommitted write echoes while online so optimistic UI state never ping-pongs.
            if (payload.hasPendingWrites && isOnline) {
              return;
            }
            const canonical = canonicalizeYearData(payload.data);
            const canonicalTrash = canonicalizeTrashItems(payload.trash ?? []);

            if (payload.fromCache && isOnline) {
              if (!hasServerConfirmedRef.current) {
                if (canonical.length === 0 && canonicalTrash.length === 0 && currentData.current.length === 0) {
                  // True empty cache on fresh install: fetch from server without flashing empty state.
                  if (!serverVerifyTriggered) {
                    serverVerifyTriggered = true;
                    verifyFromServer();
                  }
                  return;
                }
                // Apply cached data immediately for instant UI / branch switching while live onSnapshot deltas connect;
                // only fall back to explicit getDocsFromServer if server onSnapshot hasn't confirmed within 3.5s.
                applyDownloadedPayload(canonical, canonicalTrash, payload.updatedAt, { fromServer: false });
                if (!serverVerifyTriggered && fallbackVerifyTimer === undefined) {
                  fallbackVerifyTimer = window.setTimeout(() => {
                    fallbackVerifyTimer = undefined;
                    if (!cancelled && !hasServerConfirmedRef.current && !serverVerifyTriggered) {
                      serverVerifyTriggered = true;
                      verifyFromServer();
                    }
                  }, 3500);
                }
              }
              return;
            }

            applyDownloadedPayload(canonical, canonicalTrash, payload.updatedAt, { fromServer: !payload.fromCache });
          },
          (listenerError) => {
            if (cancelled) return;
            attached = false;
            console.error('Remote sync listener error', listenerError);
            setError(listenerError);
            setStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
            setInitialSyncComplete(true);
          },
          branchId,
        );
      } catch (authError) {
        if (cancelled) {
          return;
        }
        attached = false;
        const normalized = authError instanceof Error ? authError : new Error(String(authError));
        setError(normalized);
        setStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
        if (!hasSharedAuthCredentials()) {
          setInitialSyncComplete(true);
        } else if (retryTimer === undefined) {
          retryTimer = window.setTimeout(() => {
            retryTimer = undefined;
            void start();
          }, 4000);
        }
      }
    };

    const onOnline = () => {
      if (!attached) {
        void start();
      } else if (hasReceivedInitialRemoteData.current && !isSyncingRef.current) {
        verifyFromServer();
      }
    };

    const onVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      if (document.visibilityState === 'visible') {
        const awayMs = hiddenAt > 0 ? Date.now() - hiddenAt : 0;
        if (awayMs >= 8000 && !isSyncingRef.current && !pendingPushRef.current) {
          if (!attached) {
            void start();
          } else {
            verifyFromServer();
          }
        }
      }
    };

    void start();
    if (typeof window !== 'undefined') {
      window.addEventListener('online', onOnline);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      cancelled = true;
      if (retryTimer !== undefined) clearTimeout(retryTimer);
      clearFallbackVerifyTimer();
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', onOnline);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      unsubscribe?.();
    };
  }, [isRemoteEnabled, branchId, authUid]);

  const pushRemote = useCallback(
    async (
      data: YearData[],
      trash: TrashRecordItem[],
      hash: string,
      options?: { force?: boolean; throwOnError?: boolean },
    ) => {
      if (!isRemoteEnabled) return;
      // Never push to server before initial remote resolution, EXCEPT queue explicit user edit cleanly
      if (!hasReceivedInitialRemoteData.current) {
        pendingPushRef.current = { data, trash, hash };
        if (options?.throwOnError) {
          throw new Error('Waiting for initial cloud sync. Try Refresh first.');
        }
        return;
      }
      if (!ready.current || isSyncingRef.current) {
        pendingPushRef.current = { data, trash, hash };
        return;
      }
      if (!options?.force && (hash === remoteHashRef.current || hash === lastPushedHashRef.current)) {
        if (pendingPushRef.current?.hash === hash) pendingPushRef.current = null;
        writeDirtyHash(branchId, null);
        return;
      }
      let succeeded = false;
      let runUpload: Promise<void> | null = null;
      runUpload = (async () => {
        try {
          isSyncingRef.current = true;
          setStatus((prev) => (prev === 'online' ? 'syncing' : prev));
          await uploadRemoteYearData(data, branchId, {
            allowEmptyOverwrite: hasReceivedInitialRemoteData.current,
            alreadyCanonical: true,
            trash,
          });
          succeeded = true;
          remoteHashRef.current = hash;
          lastPushedHashRef.current = hash;
          const memEntry = branchMemoryCache.get(branchId);
          if (memEntry) {
            memEntry.remoteHash = hash;
          }
          if (pendingPushRef.current && pendingPushRef.current.hash === hash) {
            pendingPushRef.current = null;
          }
          if (currentHashRef.current === hash) {
            writeDirtyHash(branchId, null);
          }
          setStatus('online');
          setLastSyncedAt(new Date());
          setError(null);
        } catch (uploadError) {
          const normalized = uploadError instanceof Error ? uploadError : new Error(String(uploadError));
          setError(normalized);
          setStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
          lastPushedHashRef.current = null;
          pendingPushRef.current ??= { data, trash, hash };
          console.error('[sync] upload failed', normalized);
          if (options?.throwOnError) {
            throw normalized;
          }
        } finally {
          isSyncingRef.current = false;
          if (runUpload && activePushPromiseRef.current === runUpload) {
            activePushPromiseRef.current = null;
          }
          if (succeeded && pendingPushRef.current && pendingPushRef.current.hash !== hash) {
            const pending = pendingPushRef.current;
            void pushLatest.current(pending.data, pending.trash, pending.hash);
          }
        }
      })();
      activePushPromiseRef.current = runUpload;
      await runUpload;
    },
    [isRemoteEnabled, branchId],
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
        await pushRemote(pending.data, pending.trash, pending.hash);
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

  const commitYearAndTrash = useCallback(
    (updater: (prev: YearAndTrashState) => YearAndTrashState) => {
      const prevState: YearAndTrashState = {
        years: currentData.current,
        trash: currentTrash.current,
      };
      const nextRaw = updater(prevState);
      const canonicalYears = canonicalizeYearData(nextRaw.years);
      const canonicalTrash = canonicalizeTrashItems(nextRaw.trash);
      const hash = computeSyncStateHash(canonicalYears, canonicalTrash);
      if (hash === currentHashRef.current) return;

      currentData.current = canonicalYears;
      currentTrash.current = canonicalTrash;
      currentHashRef.current = hash;
      branchMemoryCache.set(branchId, {
        data: canonicalYears,
        trash: canonicalTrash,
        hash,
        remoteHash: remoteHashRef.current,
        serverConfirmed: hasServerConfirmedRef.current,
      });
      schedulePersistToLocalStorage(branchId, canonicalYears, canonicalTrash);
      if (isRemoteEnabled) {
        writeDirtyHash(branchId, hash);
      }
      setYearDataListState(canonicalYears);
      setTrashItemsState(canonicalTrash);
      void pushRemote(canonicalYears, canonicalTrash, hash);
    },
    [pushRemote, branchId, isRemoteEnabled],
  );

  const setYearDataList = useCallback(
    (value: YearData[] | ((prev: YearData[]) => YearData[])) => {
      commitYearAndTrash((prev) => ({
        years: typeof value === 'function' ? value(prev.years) : value,
        trash: prev.trash,
      }));
    },
    [commitYearAndTrash],
  );

  const setTrashItems = useCallback(
    (value: TrashRecordItem[] | ((prev: TrashRecordItem[]) => TrashRecordItem[])) => {
      commitYearAndTrash((prev) => ({
        years: prev.years,
        trash: typeof value === 'function' ? value(prev.trash) : value,
      }));
    },
    [commitYearAndTrash],
  );

  const triggerSync = useCallback(async () => {
    if (!isRemoteEnabled) {
      return;
    }
    if (activePushPromiseRef.current) {
      try {
        await activePushPromiseRef.current;
      } catch {
        // Continue to force-push latest snapshot below
      }
    }
    const canonical = currentData.current;
    const canonicalTrash = canonicalizeTrashItems(currentTrash.current);
    const hash = computeSyncStateHash(canonical, canonicalTrash);
    await pushRemote(canonical, canonicalTrash, hash, { force: true, throwOnError: true });
  }, [isRemoteEnabled, pushRemote]);

  useEffect(() => {
    if (!isRemoteEnabled) {
      setInitialSyncComplete(true);
    }
  }, [isRemoteEnabled]);

  return {
    yearDataList,
    setYearDataList,
    trashItems,
    setTrashItems,
    commitYearAndTrash,
    status,
    lastSyncedAt,
    error,
    isRemoteEnabled,
    isInitialSyncComplete,
    triggerSync,
    refreshFromRemote: async () => {
      if (!isRemoteEnabled) return;
      setStatus('syncing');
      try {
        await ensureSharedUser();
        const payload = await fetchRemoteYearData(branchId, { fromServer: true });
        if (!payload) {
          hasReceivedInitialRemoteData.current = true;
          hasServerConfirmedRef.current = true;
          writeDirtyHash(branchId, null);
          ready.current = true;
          setInitialSyncComplete(true);
          setLastSyncedAt(new Date());
          setStatus('online');
          setError(null);
          return;
        }
        const canonical = canonicalizeYearData(payload.data ?? []);
        const canonicalTrash = canonicalizeTrashItems(payload.trash ?? []);
        const canonicalHash = computeSyncStateHash(canonical, canonicalTrash);
        remoteHashRef.current = canonicalHash;
        lastPushedHashRef.current = canonicalHash;
        pendingPushRef.current = null;
        writeDirtyHash(branchId, null);
        hasReceivedInitialRemoteData.current = true;
        hasServerConfirmedRef.current = true;
        currentData.current = canonical;
        currentTrash.current = canonicalTrash;
        currentHashRef.current = canonicalHash;
        branchMemoryCache.set(branchId, {
          data: canonical,
          trash: canonicalTrash,
          hash: canonicalHash,
          remoteHash: canonicalHash,
          serverConfirmed: true,
        });
        ready.current = true;
        flushPendingLocalPersist();
        persistToLocalStorage(branchId, canonical, canonicalTrash);
        setYearDataListState(canonical);
        setTrashItemsState(canonicalTrash);
        setInitialSyncComplete(true);
        setStatus('online');
        setLastSyncedAt(payload.updatedAt ?? new Date());
        setError(null);
      } catch (err) {
        const normalized = err instanceof Error ? err : new Error(String(err));
        setError(normalized);
        setStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
        throw normalized;
      }
    },
  };
};