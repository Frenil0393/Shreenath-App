import { useCallback, useEffect, useRef, useState } from 'react';
import { ensureSharedUser, hasSharedAuthCredentials } from '../services/firebaseAuth';
import {
  applyReminderChanges,
  canonicalizeSentReminders,
  fetchRemoteSentReminders,
  subscribeToRemoteSentReminders,
  uploadReminderChanges,
  type ReminderChange,
} from '../services/sentRemindersRemote';
import type { SentReminderEntry } from '../types';
import { firebaseAuth, isFirebaseConfigured } from '../lib/firebase';

export type SyncStatus = 'offline' | 'connecting' | 'syncing' | 'online' | 'error';

const getStorageKey = (branch: string) => `sentReminderHistory_${branch}`;
const getQueueKey = (branch: string) => `sentReminderChanges.v1_${branch}`;

function readBranch(branch: string): unknown {
  try {
    const key = getStorageKey(branch);
    let raw = localStorage.getItem(key);
    if (!raw && branch === 'jamkandorna') {
      raw = localStorage.getItem('sentReminderHistory');
    }
    return JSON.parse(raw || 'null');
  } catch {
    return null;
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error('Could not cache reminder changes', error);
  }
}

function loadQueue(branch: string): ReminderChange[] {
  const key = getQueueKey(branch);
  let value: unknown = null;
  try {
    value = JSON.parse(localStorage.getItem(key) || 'null');
    if (!value && branch === 'jamkandorna') {
      value = JSON.parse(localStorage.getItem('sentReminderChanges.v1') || 'null');
    }
  } catch {
    value = null;
  }
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (change) =>
        change && typeof change.id === 'string' && Array.isArray(change.upserts) && Array.isArray(change.removedIds),
    )
    .map((change) => ({
      ...change,
      upserts: canonicalizeSentReminders(change.upserts),
      removedIds: change.removedIds.filter((id: unknown) => typeof id === 'string'),
    }));
}

export const useSentRemindersSync = (branchId: string = 'jamkandorna') => {
  const isRemoteEnabled = isFirebaseConfigured;
  const [sentReminders, setState] = useState<SentReminderEntry[]>(() =>
    canonicalizeSentReminders(readBranch(branchId) as SentReminderEntry[]),
  );
  const [status, setStatus] = useState<SyncStatus>(isRemoteEnabled ? 'connecting' : 'offline');
  const [error, setError] = useState<Error | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [isInitialSyncComplete, setInitialSyncComplete] = useState(!isRemoteEnabled);
  const current = useRef(sentReminders);
  const [initialQueue] = useState(() => loadQueue(branchId));
  const queue = useRef<ReminderChange[]>(initialQueue);
  const syncing = useRef(false);
  const ready = useRef(!isRemoteEnabled);
  const mounted = useRef(true);
  const [authUid, setAuthUid] = useState<string | null>(() => firebaseAuth?.currentUser?.uid ?? null);

  useEffect(() => {
    if (!isRemoteEnabled || !firebaseAuth) return;
    return firebaseAuth.onAuthStateChanged((user) => {
      setAuthUid(user?.uid ?? null);
    });
  }, [isRemoteEnabled]);

  // When branchId changes, update state and queue
  useEffect(() => {
    const cached = canonicalizeSentReminders(readBranch(branchId) as SentReminderEntry[]);
    current.current = cached;
    setState(cached);
    queue.current = loadQueue(branchId);
    ready.current = !isRemoteEnabled;
    setInitialSyncComplete(!isRemoteEnabled);
  }, [branchId, isRemoteEnabled]);

function sentReminderEqual(a: SentReminderEntry, b: SentReminderEntry): boolean {
  if (a === b) return true;
  return (
    a.id === b.id &&
    a.sentAt === b.sentAt &&
    a.vehicleNumber === b.vehicleNumber &&
    a.clientName === b.clientName &&
    a.phoneNumber === b.phoneNumber &&
    a.documentType === b.documentType &&
    a.recordType === b.recordType &&
    a.status === b.status &&
    a.channel === b.channel &&
    a.expiryDateISO === b.expiryDateISO &&
    a.deliveryStatus === b.deliveryStatus &&
    a.deliveryError === b.deliveryError &&
    a.deliveryUncertain === b.deliveryUncertain &&
    a.amount === b.amount &&
    a.notes === b.notes
  );
}

function areSentReminderListsEqual(a: SentReminderEntry[], b: SentReminderEntry[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!sentReminderEqual(a[i], b[i])) return false;
  }
  return true;
}

  const publish = useCallback((entries: SentReminderEntry[]) => {
    if (areSentReminderListsEqual(current.current, entries)) return;
    current.current = entries;
    save(getStorageKey(branchId), entries);
    if (mounted.current) setState(entries);
  }, [branchId]);

  const flush = useCallback(async () => {
    if (!isRemoteEnabled || !ready.current || syncing.current || !queue.current.length) return;
    syncing.current = true;
    try {
      await ensureSharedUser();
      while (queue.current.length && mounted.current) {
        setStatus('syncing');
        const batch = [...queue.current];
        const result = await uploadReminderChanges(batch, branchId);
        const committed = new Set(batch.map((change) => change.id));
        queue.current = queue.current.filter((change) => !committed.has(change.id));
        save(getQueueKey(branchId), queue.current);
        publish(applyReminderChanges(result, queue.current));
        if (mounted.current) {
          setLastSyncedAt(new Date());
          setError(null);
          setStatus(queue.current.length ? 'syncing' : 'online');
        }
      }
    } catch (cause) {
      if (mounted.current) {
        setError(cause instanceof Error ? cause : new Error(String(cause)));
        setStatus(navigator.onLine ? 'error' : 'offline');
      }
    } finally {
      syncing.current = false;
    }
  }, [isRemoteEnabled, publish, branchId]);

  useEffect(() => {
    mounted.current = true;
    if (!isRemoteEnabled)
      return () => {
        mounted.current = false;
      };
    let disposed = false;
    let unsubscribe: ReturnType<typeof subscribeToRemoteSentReminders>;
    const connect = async () => {
      try {
        if (!firebaseAuth?.currentUser && !hasSharedAuthCredentials()) {
          if (!disposed) setStatus('offline');
          return;
        }
        if (!firebaseAuth?.currentUser) {
          await ensureSharedUser();
        }
        if (disposed) return;
        unsubscribe?.();
        unsubscribe = subscribeToRemoteSentReminders(
          (payload) => {
            if (disposed) return;
            ready.current = true;
            setInitialSyncComplete(true);
            publish(applyReminderChanges(payload.reminders, queue.current));
            setLastSyncedAt(payload.updatedAt ?? new Date());
            setError(null);
            setStatus(queue.current.length ? 'syncing' : 'online');
            void flush();
          },
          (cause) => {
            if (!disposed) {
              setError(cause);
              setStatus('error');
              ready.current = false;
            }
          },
          branchId,
        );
      } catch (cause) {
        if (!disposed) {
          setError(cause instanceof Error ? cause : new Error(String(cause)));
          setStatus(navigator.onLine ? 'error' : 'offline');
        }
      }
    };
    const retry = () => {
      if (!ready.current && (firebaseAuth?.currentUser || hasSharedAuthCredentials())) void connect();
      else if (ready.current) void flush();
    };
    const offline = () => {
      ready.current = false;
      setStatus('offline');
    };
    void connect();
    window.addEventListener('online', retry);
    window.addEventListener('offline', offline);
    const interval = window.setInterval(() => {
      if (!navigator.onLine) return;
      if (!ready.current || queue.current.length > 0) {
        retry();
      }
    }, 15000);
    return () => {
      disposed = true;
      mounted.current = false;
      unsubscribe?.();
      clearInterval(interval);
      window.removeEventListener('online', retry);
      window.removeEventListener('offline', offline);
    };
  }, [isRemoteEnabled, flush, publish, branchId, authUid]);

  const setSentReminders = useCallback(
    (value: SentReminderEntry[] | ((previous: SentReminderEntry[]) => SentReminderEntry[])) => {
      const previous = current.current;
      const next = canonicalizeSentReminders(typeof value === 'function' ? value(previous) : value);
      const before = new Map(previous.map((entry) => [entry.id, entry]));
      const after = new Set(next.map((entry) => entry.id));
      const upserts = next.filter((entry) => {
        const prev = before.get(entry.id);
        return !prev || !sentReminderEqual(prev, entry);
      });
      const removedIds = previous.filter((entry) => !after.has(entry.id)).map((entry) => entry.id);
      if (!upserts.length && !removedIds.length) return;
      if (isRemoteEnabled) {
        queue.current = [
          ...queue.current,
          { id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, upserts, removedIds },
        ];
        save(getQueueKey(branchId), queue.current);
      }
      publish(next);
      void flush();
    },
    [isRemoteEnabled, publish, flush, branchId],
  );

  const refreshFromRemote = useCallback(async () => {
    if (!isRemoteEnabled) return;
    if (mounted.current) setStatus('syncing');
    try {
      await ensureSharedUser();
      const payload = await fetchRemoteSentReminders(branchId, { fromServer: true });
      if (!payload || !mounted.current) return;
      ready.current = true;
      setInitialSyncComplete(true);
      publish(applyReminderChanges(payload.reminders, queue.current));
      setLastSyncedAt(payload.updatedAt ?? new Date());
      setStatus('online');
      setError(null);
      await flush();
    } catch (cause) {
      const normalized = cause instanceof Error ? cause : new Error(String(cause));
      if (mounted.current) {
        setError(normalized);
        setStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
      }
      throw normalized;
    }
  }, [isRemoteEnabled, publish, flush, branchId]);

  const triggerSync = useCallback(async () => {
    if (!ready.current) await refreshFromRemote();
    else await flush();
  }, [refreshFromRemote, flush]);

  return {
    sentReminders,
    setSentReminders,
    status,
    lastSyncedAt,
    error,
    isRemoteEnabled,
    isInitialSyncComplete,
    triggerSync,
    refreshFromRemote,
  };
};
