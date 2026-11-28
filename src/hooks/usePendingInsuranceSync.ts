import { useCallback, useEffect, useRef, useState } from 'react';
import { PendingInsuranceRecord, BranchId, DEFAULT_BRANCH_ID } from '../types';
import {
  canonicalizePendingRecords,
  subscribeToRemotePendingInsurance,
  uploadRemotePendingInsurance,
  fetchRemotePendingInsurance,
} from '../services/pendingInsuranceRemote';
import { isFirebaseConfigured } from '../lib/firebase';
import { ensureSharedUser } from '../services/firebaseAuth';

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

  // Push local updates to remote & persist
  const pushUpdate = useCallback(
    async (records: PendingInsuranceRecord[]) => {
      setPendingRecords(records);
      currentRecordsRef.current = records;
      persistToLocalStorage(branchId, records);

      if (isRemoteEnabled) {
        try {
          setStatus('syncing');
          await uploadRemotePendingInsurance(branchId, records);
          setStatus('online');
        } catch (err) {
          console.error('[PendingSync] Failed to upload remote records:', err);
          setStatus('error');
        }
      }
    },
    [branchId, isRemoteEnabled],
  );

  // Subscribe to remote changes
  useEffect(() => {
    if (!isRemoteEnabled) {
      setStatus('offline');
      return;
    }

    let isSubscribed = true;
    setStatus('connecting');

    ensureSharedUser().catch((err) => {
      console.warn('[PendingSync] Shared user auth error:', err);
    });

    const unsubscribe = subscribeToRemotePendingInsurance(
      (payload) => {
        if (!isSubscribed) return;
        setPendingRecords(payload.records);
        currentRecordsRef.current = payload.records;
        persistToLocalStorage(branchId, payload.records);
        setStatus('online');
      },
      (error) => {
        if (!isSubscribed) return;
        console.error('[PendingSync] Remote listener error:', error);
        setStatus('error');
      },
      branchId,
    );

    return () => {
      isSubscribed = false;
      unsubscribe?.();
    };
  }, [branchId, isRemoteEnabled]);

  // Add new scanned records (deduplicating by vehicleNumber + year)
  const addPendingRecords = useCallback(
    async (newRecords: PendingInsuranceRecord[]): Promise<number> => {
      const existing = currentRecordsRef.current;
      const existingKeys = new Set(
        existing.map((r) => `${r.vehicleNumber.toUpperCase()}_${r.year}`),
      );

      const toAdd: PendingInsuranceRecord[] = [];
      for (const rec of newRecords) {
        const key = `${rec.vehicleNumber.toUpperCase()}_${rec.year}`;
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

  // Refresh from remote
  const refreshFromRemote = useCallback(async () => {
    if (!isRemoteEnabled) return;
    setStatus('connecting');
    try {
      const payload = await fetchRemotePendingInsurance(branchId);
      if (payload) {
        setPendingRecords(payload.records);
        currentRecordsRef.current = payload.records;
        persistToLocalStorage(branchId, payload.records);
        setStatus('online');
      }
    } catch (err) {
      console.error('[PendingSync] Refresh error:', err);
      setStatus('error');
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
