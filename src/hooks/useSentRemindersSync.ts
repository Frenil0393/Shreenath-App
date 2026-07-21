import { useCallback, useEffect, useRef, useState } from 'react';
import { ensureSharedUser } from '../services/firebaseAuth';
import {
  canonicalizeSentReminders,
  fetchRemoteSentReminders,
  subscribeToRemoteSentReminders,
  uploadRemoteSentReminders,
} from '../services/sentRemindersRemote';
import { SentReminderEntry } from '../types';
import { isFirebaseConfigured } from '../lib/firebase';

export type SyncStatus = 'offline' | 'connecting' | 'syncing' | 'online' | 'error';

const STORAGE_KEY = 'sentReminderHistory';

const loadFromLocalStorage = (): SentReminderEntry[] => {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return canonicalizeSentReminders(parsed);
  } catch (error) {
    console.error('Failed to read cached sent reminders', error);
    return [];
  }
};

const persistToLocalStorage = (value: SentReminderEntry[]) => {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch (error) {
    console.error('Failed to persist sent reminder history', error);
  }
};

const computeReminderHash = (entries: SentReminderEntry[]): string => {
  const payload = entries.map(entry => ({
    id: entry.id,
    sentAt: entry.sentAt,
    channel: entry.channel,
    status: entry.status,
    vehicleNumber: entry.vehicleNumber,
    clientName: entry.clientName,
    recordType: entry.recordType,
    expiryDateISO: entry.expiryDateISO,
    amount: entry.amount ?? null,
    notes: entry.notes ?? null,
    phoneNumber: entry.phoneNumber ?? null,
    deliveryStatus: entry.deliveryStatus ?? null,
    deliveryError: entry.deliveryError ?? null,
  }));
  return JSON.stringify(payload);
};

interface UseSentRemindersSyncResult {
  sentReminders: SentReminderEntry[];
  setSentReminders: (
    value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[]),
  ) => void;
  status: SyncStatus;
  lastSyncedAt: Date | null;
  error: Error | null;
  isRemoteEnabled: boolean;
  isInitialSyncComplete: boolean;
  triggerSync: () => Promise<void>;
  refreshFromRemote: () => Promise<void>;
}

export const useSentRemindersSync = (): UseSentRemindersSyncResult => {
  const isRemoteEnabled = isFirebaseConfigured;
  const [sentReminders, setSentRemindersState] = useState<SentReminderEntry[]>(() => loadFromLocalStorage());
  const [status, setStatus] = useState<SyncStatus>(() => (isRemoteEnabled ? 'connecting' : 'offline'));
  const [error, setError] = useState<Error | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [isInitialSyncComplete, setInitialSyncComplete] = useState<boolean>(() => !isRemoteEnabled);

  const remoteHashRef = useRef<string | null>(null);
  const lastPushedHashRef = useRef<string | null>(null);
  const isSyncingRef = useRef<boolean>(false);
  const pendingPushRef = useRef<{ reminders: SentReminderEntry[]; hash: string } | null>(null);

  const pushRemote = useCallback(
    async (value: SentReminderEntry[], hash: string) => {
      if (!isRemoteEnabled || !isInitialSyncComplete) {
        return;
      }
      if (hash === remoteHashRef.current || hash === lastPushedHashRef.current) {
        return;
      }
      try {
        isSyncingRef.current = true;
        setStatus(prev => (prev === 'online' ? 'syncing' : prev));
        await uploadRemoteSentReminders(value);
        lastPushedHashRef.current = hash;
        if (pendingPushRef.current && pendingPushRef.current.hash === hash) {
          pendingPushRef.current = null;
        }
        setStatus('online');
        setLastSyncedAt(new Date());
        setError(null);
      } catch (uploadError) {
        const normalized = uploadError instanceof Error ? uploadError : new Error(String(uploadError));
        setError(normalized);
        setStatus('offline');
        pendingPushRef.current = { reminders: value, hash };
        lastPushedHashRef.current = null;
      } finally {
        isSyncingRef.current = false;
      }
    },
    [isInitialSyncComplete, isRemoteEnabled],
  );

  useEffect(() => {
    if (!isRemoteEnabled) {
      setInitialSyncComplete(true);
      return undefined;
    }

    let unsubscribe: ReturnType<typeof subscribeToRemoteSentReminders> = null;
    let cancelled = false;

    const start = async () => {
      try {
        setStatus(prev => (prev === 'offline' ? 'connecting' : prev));
        await ensureSharedUser();
        if (cancelled) {
          return;
        }

        unsubscribe = subscribeToRemoteSentReminders(
          payload => {
            const canonical = canonicalizeSentReminders(payload.reminders ?? []);
            const incomingHash = computeReminderHash(canonical);
            remoteHashRef.current = incomingHash;
            lastPushedHashRef.current = incomingHash;
            setInitialSyncComplete(true);
            setStatus('online');
            if (payload.updatedAt) {
              setLastSyncedAt(payload.updatedAt);
            }
            setError(null);

            if (pendingPushRef.current) {
              const pending = pendingPushRef.current;
              pendingPushRef.current = null;
              void pushRemote(pending.reminders, pending.hash);
            }

            setSentRemindersState(prev => {
              const prevHash = computeReminderHash(prev);
              if (prevHash === incomingHash) {
                return prev;
              }
              persistToLocalStorage(canonical);
              return canonical;
            });
          },
          listenerError => {
            setError(listenerError);
            setStatus('error');
          },
        );
      } catch (err) {
        if (cancelled) {
          return;
        }
        const normalized = err instanceof Error ? err : new Error(String(err));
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
  }, [isRemoteEnabled, pushRemote]);

  useEffect(() => {
    if (!isRemoteEnabled) {
      return undefined;
    }
    const handleOnline = () => {
      if (pendingPushRef.current) {
        const pending = pendingPushRef.current;
        pendingPushRef.current = null;
        void pushRemote(pending.reminders, pending.hash);
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
    }
    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
      }
    };
  }, [isRemoteEnabled, pushRemote]);

  const setSentReminders = useCallback(
    (value: SentReminderEntry[] | ((prev: SentReminderEntry[]) => SentReminderEntry[])) => {
      let canonicalForPush: SentReminderEntry[] | null = null;
      let hashForPush: string | null = null;

      setSentRemindersState(prev => {
        const nextValue = typeof value === 'function' ? (value as (current: SentReminderEntry[]) => SentReminderEntry[])(prev) : value;
        const canonical = canonicalizeSentReminders(nextValue);
        canonicalForPush = canonical;
        hashForPush = computeReminderHash(canonical);
        persistToLocalStorage(canonical);
        return canonical;
      });

      if (canonicalForPush && hashForPush) {
        // If initial remote snapshot hasn't arrived yet, queue this push so
        // the subscription handler will attempt it once remote is reachable.
        if (!isInitialSyncComplete) {
          pendingPushRef.current = { reminders: canonicalForPush, hash: hashForPush };
          // debug
          // eslint-disable-next-line no-console
          console.debug('[sync] queued sent reminders for push after initial sync', { hash: hashForPush });
        }
        // attempt immediate push regardless; pushRemote will early-return if it's not ready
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
    const canonical = canonicalizeSentReminders(sentReminders);
    const hash = computeReminderHash(canonical);
    await pushRemote(canonical, hash);
  }, [isRemoteEnabled, pushRemote, sentReminders]);

  const refreshFromRemote = useCallback(async () => {
    if (!isRemoteEnabled) {
      return;
    }
    try {
      setStatus(prev => (prev === 'offline' ? 'connecting' : prev));
      const payload = await fetchRemoteSentReminders();
      if (!payload) {
        setInitialSyncComplete(true);
        setStatus('online');
        return;
      }
      const canonical = canonicalizeSentReminders(payload.reminders ?? []);
      remoteHashRef.current = computeReminderHash(canonical);
      lastPushedHashRef.current = remoteHashRef.current;
      pendingPushRef.current = null;
      setSentRemindersState(() => {
        persistToLocalStorage(canonical);
        return canonical;
      });
      setInitialSyncComplete(true);
      setStatus('online');
      if (payload.updatedAt) {
        setLastSyncedAt(payload.updatedAt);
      }
      setError(null);
    } catch (err) {
      const normalized = err instanceof Error ? err : new Error(String(err));
      setError(normalized);
      setStatus('error');
    }
  }, [isRemoteEnabled]);

  useEffect(() => {
    persistToLocalStorage(sentReminders);
  }, [sentReminders]);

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
