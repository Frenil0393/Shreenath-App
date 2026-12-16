import { useCallback, useEffect, useRef, useState } from 'react';
import { PendingInsuranceRecord, BranchId, DEFAULT_BRANCH_ID } from '../types';
import {
  canonicalizePendingRecords,
  subscribeToRemotePendingInsurance,
  uploadRemotePendingInsurance,
  fetchRemotePendingInsurance,
} from '../services/pendingInsuranceRemote';
import { normalizeVehicleNumber } from '../utils/renewalMatcher';
import { firebaseAuth, isFirebaseConfigured } from '../lib/firebase';
import { ensureSharedUser, hasSharedAuthCredentials } from '../services/firebaseAuth';

export type PendingSyncStatus = 'offline' | 'connecting' | 'syncing' | 'online' | 'error';

const getStorageKey = (branch: string) => `pendingInsurance_${branch}`;

const loadFromLocalStorage = (branch: string): PendingInsuranceRecord[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(branch));
    if (!raw) return [];
    return canonicalizePendingRecords(JSON.parse(raw));
  } catch (err) {
    console.error('Failed to load pending records from cache', err);
    return [];
  }
};

const persistToLocalStorage = (branch: string, records: PendingInsuranceRecord[]) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(branch), JSON.stringify(records));
  } catch (err) {
    console.error('Failed to persist pending records to cache', err);
  }
};

export interface UsePendingInsuranceSyncResult {
  pendingRecords: PendingInsuranceRecord[];
  pendingCount: number;
  status: PendingSyncStatus;
  addPendingRecords: (newRecords: PendingInsuranceRecord[]) => Promise<number>;
  updatePendingRecord: (id: string, updates: Partial<PendingInsuranceRecord>) => Promise<void>;
  removePendingRecord: (id: string) => Promise<void>;
  removePendingRecords: (ids: string[]) => Promise<void>;
  clearAllPending: () => Promise<void>;
  refreshFromRemote: () => Promise<void>;
}

export const usePendingInsuranceSync = (
  branchId: BranchId = DEFAULT_BRANCH_ID,
): UsePendingInsuranceSyncResult => {
  const isRemoteEnabled = isFirebaseConfigured;
  const [pendingRecords, setPendingRecords] = useState<PendingInsuranceRecord[]>(() =>
    loadFromLocalStorage(branchId),
  );
  const [status, setStatus] = useState<PendingSyncStatus>(() =>
    isRemoteEnabled ? 'connecting' : 'offline',
  );

  const currentRecordsRef = useRef<PendingInsuranceRecord[]>(pendingRecords);
  currentRecordsRef.current = pendingRecords;
  const uploadChainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingLocalWriteCountRef = useRef(0);

  // Track active branch switch and data restore events
  useEffect(() => {
    const handleReload = () => {
      const cached = loadFromLocalStorage(branchId);
      setPendingRecords(cached);
      currentRecordsRef.current = cached;
    };

    handleReload();

    window.addEventListener('shreenath-data-restored', handleReload);
    return () => {
      window.removeEventListener('shreenath-data-restored', handleReload);
    };
  }, [branchId]);

  // Push local updates sequentially to remote & persist
  const pushUpdate = useCallback(
    async (records: PendingInsuranceRecord[]) => {
      setPendingRecords(records);
      currentRecordsRef.current = records;
      persistToLocalStorage(branchId, records);

      if (isRemoteEnabled) {
        pendingLocalWriteCountRef.current += 1;
        const nextWrite = uploadChainRef.current.then(async () => {
          try {
            setStatus('syncing');
            await uploadRemotePendingInsurance(branchId, currentRecordsRef.current);
            setStatus('online');
          } catch (err) {
            console.error('[PendingSync] Failed to upload remote records:', err);
            setStatus('error');
          } finally {
            pendingLocalWriteCountRef.current = Math.max(0, pendingLocalWriteCountRef.current - 1);
          }
        });
        uploadChainRef.current = nextWrite.catch(() => {});
        await nextWrite;
      }
    },
    [branchId, isRemoteEnabled],
  );

  const [authUid, setAuthUid] = useState<string | null>(() => firebaseAuth?.currentUser?.uid ?? null);

  useEffect(() => {
    if (!isRemoteEnabled || !firebaseAuth) return;
    return firebaseAuth.onAuthStateChanged((user) => {
      setAuthUid(user?.uid ?? null);
    });
  }, [isRemoteEnabled]);

  // Subscribe to remote changes once auth is ready; automatically resubscribe on login/reconnect
  useEffect(() => {
    if (!isRemoteEnabled) {
      setStatus('offline');
      return;
    }

    let isSubscribed = true;
    let unsubscribe: (() => void) | null = null;
    let retryTimer: number | undefined;
    let fallbackVerifyTimer: number | undefined;
    let attached = false;

    const connect = async () => {
      if (!isSubscribed || attached) return;
      try {
        if (!firebaseAuth?.currentUser && !hasSharedAuthCredentials()) {
          setStatus('offline');
          return;
        }
        if (!firebaseAuth?.currentUser) {
          setStatus('connecting');
          await ensureSharedUser();
        }
        if (!isSubscribed) return;

        unsubscribe?.();
        attached = true;
        let serverVerifyTriggered = false;
        let hasServerConfirmed = false;
        unsubscribe = subscribeToRemotePendingInsurance(
          (payload) => {
            if (!isSubscribed) return;
            const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
            if ((payload.hasPendingWrites && isOnline) || pendingLocalWriteCountRef.current > 0) {
              return;
            }
            if (payload.fromCache && isOnline) {
              if (!hasServerConfirmed) {
                if (payload.records.length === 0) {
                  if (!serverVerifyTriggered) {
                    serverVerifyTriggered = true;
                    void fetchRemotePendingInsurance(branchId, { fromServer: true })
                      .then((fresh) => {
                        if (!isSubscribed || !fresh) return;
                        hasServerConfirmed = true;
                        setPendingRecords(fresh.records);
                        currentRecordsRef.current = fresh.records;
                        persistToLocalStorage(branchId, fresh.records);
                        setStatus('online');
                      })
                      .catch(() => {});
                  }
                  return;
                }
                if (!serverVerifyTriggered && fallbackVerifyTimer === undefined) {
                  fallbackVerifyTimer = window.setTimeout(() => {
                    fallbackVerifyTimer = undefined;
                    if (isSubscribed && !hasServerConfirmed && !serverVerifyTriggered) {
                      serverVerifyTriggered = true;
                      void fetchRemotePendingInsurance(branchId, { fromServer: true })
                        .then((fresh) => {
                          if (!isSubscribed || !fresh) return;
                          hasServerConfirmed = true;
                          setPendingRecords(fresh.records);
                          currentRecordsRef.current = fresh.records;
                          persistToLocalStorage(branchId, fresh.records);
                          setStatus('online');
                        })
                        .catch(() => {});
                    }
                  }, 3500);
                }
              }
            } else {
              hasServerConfirmed = true;
              if (fallbackVerifyTimer !== undefined) {
                clearTimeout(fallbackVerifyTimer);
                fallbackVerifyTimer = undefined;
              }
            }
            setPendingRecords(payload.records);
            currentRecordsRef.current = payload.records;
            persistToLocalStorage(branchId, payload.records);
            setStatus('online');
          },
          (error) => {
            if (!isSubscribed) return;
            attached = false;
            console.error('[PendingSync] Remote listener error:', error);
            setStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
          },
          branchId,
        );
      } catch (err) {
        if (!isSubscribed) return;
        attached = false;
        console.warn('[PendingSync] Shared user auth error:', err);
        setStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
        if (hasSharedAuthCredentials() && retryTimer === undefined) {
          retryTimer = window.setTimeout(() => {
            retryTimer = undefined;
            void connect();
          }, 5000);
        }
      }
    };

    const onOnline = () => {
      if (!attached) void connect();
    };

    void connect();
    window.addEventListener('online', onOnline);

    return () => {
      isSubscribed = false;
      if (retryTimer !== undefined) clearTimeout(retryTimer);
      if (fallbackVerifyTimer !== undefined) clearTimeout(fallbackVerifyTimer);
      window.removeEventListener('online', onOnline);
      unsubscribe?.();
    };
  }, [branchId, isRemoteEnabled, authUid]);

  // Add new scanned records (deduplicating by canonical vehicleNumber + year)
  const addPendingRecords = useCallback(
    async (newRecords: PendingInsuranceRecord[]): Promise<number> => {
      const existing = currentRecordsRef.current;
      const existingKeys = new Set(
        existing.map((r) => `${normalizeVehicleNumber(r.vehicleNumber)}_${r.year}`),
      );

      const toAdd: PendingInsuranceRecord[] = [];
      for (const rec of newRecords) {
        const key = `${normalizeVehicleNumber(rec.vehicleNumber)}_${rec.year}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          toAdd.push(rec);
        }
      }

      if (toAdd.length === 0) return 0;

      const updated = [...toAdd, ...existing];
      await pushUpdate(updated);
      return toAdd.length;
    },
    [pushUpdate],
  );

  // Update a single record (e.g. user fills phone number, edits client name)
  const updatePendingRecord = useCallback(
    async (id: string, updates: Partial<PendingInsuranceRecord>) => {
      const existing = currentRecordsRef.current;
      const updated = existing.map((r) => (r.id === id ? { ...r, ...updates } : r));
      await pushUpdate(updated);
    },
    [pushUpdate],
  );

  // Remove a record (dismiss or approved)
  const removePendingRecord = useCallback(
    async (id: string) => {
      const existing = currentRecordsRef.current;
      const updated = existing.filter((r) => r.id !== id);
      await pushUpdate(updated);
    },
    [pushUpdate],
  );

  // Remove multiple records (batch approval)
  const removePendingRecords = useCallback(
    async (ids: string[]) => {
      if (!ids.length) return;
      const idSet = new Set(ids);
      const existing = currentRecordsRef.current;
      const updated = existing.filter((r) => !idSet.has(r.id));
      await pushUpdate(updated);
    },
    [pushUpdate],
  );

  // Clear all records for this branch
  const clearAllPending = useCallback(async () => {
    await pushUpdate([]);
  }, [pushUpdate]);

  // Refresh from remote server directly
  const refreshFromRemote = useCallback(async () => {
    if (!isRemoteEnabled) return;
    setStatus('syncing');
    try {
      const payload = await fetchRemotePendingInsurance(branchId, { fromServer: true });
      const records = payload?.records ?? [];
      setPendingRecords(records);
      currentRecordsRef.current = records;
      persistToLocalStorage(branchId, records);
      setStatus('online');
    } catch (err) {
      console.error('[PendingSync] Refresh error:', err);
      setStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
      throw err instanceof Error ? err : new Error(String(err));
    }
  }, [branchId, isRemoteEnabled]);

  return {
    pendingRecords,
    pendingCount: pendingRecords.length,
    status,
    addPendingRecords,
    updatePendingRecord,
    removePendingRecord,
    removePendingRecords,
    clearAllPending,
    refreshFromRemote,
  };
};
