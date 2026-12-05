import {
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  onSnapshot,
  serverTimestamp,
  runTransaction,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { firebaseFirestore, isFirebaseConfigured } from '../lib/firebase';
import { RecordType, SentReminderEntry } from '../types';
import { ensureSharedUser } from './firebaseAuth';
import { cleanFirestoreValue } from './firestoreShards';
import { entryKey, blocksDispatch } from '../utils/reminderDispatch';

const DATA_COLLECTION = 'sharedSentReminders';
const DEFAULT_NAMESPACE = 'primary';
const SCHEMA_VERSION = 1;
const MAX_HISTORY = 100;
const SIXTY_DAYS_MS = 60 * 24 * 60 * 60 * 1000;

/** Prunes stale or finished dispatch claims to prevent cloud document bloat */
const pruneStaleClaims = (claims: Record<string, any> = {}): Record<string, any> => {
  const pruned: Record<string, any> = {};
  const now = Date.now();
  const oneHourAgo = now - 3600000;
  for (const [k, v] of Object.entries(claims)) {
    if (!v) continue;
    // Retain only active sends or active retries
    if (v.state === 'sending' && (v.startedAt || 0) > oneHourAgo) {
      pruned[k] = v;
    } else if (v.state === 'retryable' && (v.retryAt || 0) > now && (v.retryAt || 0) < now + 60000) {
      pruned[k] = v;
    }
  }
  return pruned;
};

const resolveNamespace = () => {
  const raw = import.meta.env.VITE_FIREBASE_DATA_NAMESPACE;
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed || DEFAULT_NAMESPACE;
};

export const getDocumentRef = (namespace?: string): DocumentReference<DocumentData> | null => {
  if (!firebaseFirestore || !isFirebaseConfigured) {
    return null;
  }
  const ns = namespace || resolveNamespace();
  return doc(firebaseFirestore, DATA_COLLECTION, ns);
};

/** A shared claim prevents two office devices from dispatching the same renewal. */
export async function claimReminderDispatch(key: string, token: string, namespace?: string): Promise<boolean> {
  const ref = getDocumentRef(namespace);
  if (!ref || !firebaseFirestore) return true;
  await ensureSharedUser();
  return runTransaction(firebaseFirestore, async (transaction) => {
    const data = (await transaction.get(ref)).data() || {};
    const history = canonicalizeSentReminders(data.reminders);
    if (history.some((entry) => entry.channel === 'whatsapp' && entryKey(entry) === key && blocksDispatch(entry)))
      return false;
    const claims = data.dispatchClaims || {};
    const claim = claims[key];
    // An interrupted send has unknown delivery. Never take over and blindly resend it.
    if (claim && (claim.state !== 'retryable' || Date.now() < claim.retryAt)) return false;
    transaction.set(
      ref,
      { dispatchClaims: { [key]: { token, state: 'sending', startedAt: Date.now() } } },
      { merge: true },
    );
    return true;
  });
}

export async function finishReminderDispatch(key: string, token: string, entry: SentReminderEntry, namespace?: string) {
  const ref = getDocumentRef(namespace);
  if (!ref || !firebaseFirestore) return;
  await runTransaction(firebaseFirestore, async (transaction) => {
    const data = (await transaction.get(ref)).data() || {};
    if (data.dispatchClaims?.[key]?.token !== token) throw new Error('The shared dispatch reservation changed.');
    const prunedClaims = pruneStaleClaims(data.dispatchClaims || {});
    if (!blocksDispatch(entry)) {
      prunedClaims[key] = { token, state: 'retryable', retryAt: Date.now() + 10000 };
    } else {
      delete prunedClaims[key];
    }
    transaction.set(
      ref,
      {
        reminders: JSON.parse(JSON.stringify(canonicalizeSentReminders([entry, ...(data.reminders || [])]))),
        dispatchClaims: prunedClaims,
        updatedAt: serverTimestamp(),
        version: SCHEMA_VERSION,
      },
      { merge: false },
    );
  });
}

export async function cancelReminderDispatch(key: string, token: string) {
  const ref = getDocumentRef();
  if (!ref || !firebaseFirestore) return;
  await runTransaction(firebaseFirestore, async (transaction) => {
    const data = (await transaction.get(ref)).data() || {};
    if (data.dispatchClaims?.[key]?.token !== token) return;
    const claims = { ...data.dispatchClaims };
    delete claims[key];
    transaction.update(ref, { dispatchClaims: claims });
  });
}

const isRecordType = (value: string): value is RecordType =>
  ['insurance', 'puc', 'fitness', 'registration', 'pending'].includes(value);

const sanitizeReminder = (value?: Partial<SentReminderEntry> | null): SentReminderEntry | null => {
  if (!value || typeof value.id !== 'string') {
    return null;
  }

  const sentAt = typeof value.sentAt === 'number' ? value.sentAt : Number(value.sentAt ?? Date.now());
  if (!Number.isFinite(sentAt) || Number.isNaN(new Date(sentAt).getTime())) {
    return null;
  }

  const recordType = isRecordType(String(value.recordType)) ? (value.recordType as RecordType) : 'insurance';
  const status = ['expired', 'today', 'tomorrow', 'in2days', 'inweek'].includes(String(value.status))
    ? (value.status as SentReminderEntry['status'])
    : 'inweek';
  const channel = value.channel === 'sms' ? 'sms' : 'whatsapp';

  const entry: SentReminderEntry = {
    id: value.id,
    vehicleNumber: (value.vehicleNumber ?? '').toString().trim().toUpperCase(),
    clientName: (value.clientName ?? '').toString().trim(),
    documentType: (value.documentType ?? '').toString().trim(),
    recordType,
    status,
    sentAt,
    channel,
    expiryDateISO: (value.expiryDateISO ?? '').toString().trim(),
  };

  if (value.amount && String(value.amount).trim()) entry.amount = String(value.amount).trim();
  if (value.notes && String(value.notes).trim()) entry.notes = String(value.notes).trim();
  if (value.phoneNumber && String(value.phoneNumber).trim()) entry.phoneNumber = String(value.phoneNumber).trim();
  if (value.deliveryStatus) entry.deliveryStatus = value.deliveryStatus as any;
  if (value.deliveryError && String(value.deliveryError).trim()) entry.deliveryError = String(value.deliveryError).trim();
  if (value.deliveryUncertain === true) entry.deliveryUncertain = true;

  return entry;
};

export const canonicalizeSentReminders = (entries?: SentReminderEntry[] | null): SentReminderEntry[] => {
  if (!entries || !Array.isArray(entries)) {
    return [];
  }
  const minSentAt = Date.now() - SIXTY_DAYS_MS;
  const sanitized = entries
    .map((entry) => sanitizeReminder(entry))
    .filter((entry): entry is SentReminderEntry => Boolean(entry) && (entry?.sentAt ?? 0) >= minSentAt)
    .sort((a, b) => b.sentAt - a.sentAt);
  const seen = new Set<string>();
  return sanitized
    .filter((entry) => {
      if (seen.has(entry.id)) return false;
      seen.add(entry.id);
      return true;
    })
    .slice(0, MAX_HISTORY);
};

export interface RemoteSentRemindersPayload {
  reminders: SentReminderEntry[];
  updatedAt: Date | null;
  version: number;
}

export const subscribeToRemoteSentReminders = (
  onData: (payload: RemoteSentRemindersPayload) => void,
  onError?: (error: Error) => void,
  namespace?: string,
): Unsubscribe | null => {
  const docRef = getDocumentRef(namespace);
  if (!docRef) {
    return null;
  }

  return onSnapshot(
    docRef,
    async (snapshot: DocumentSnapshot<DocumentData>) => {
      // If jamkandorna doesn't exist yet, check if primary exists to migrate smoothly
      if (!snapshot.exists() && (namespace === 'jamkandorna' || !namespace)) {
        try {
          const primaryRef = doc(firebaseFirestore!, DATA_COLLECTION, 'primary');
          const primarySnap = await getDoc(primaryRef);
          if (primarySnap.exists()) {
            const raw = primarySnap.data() as any;
            const reminders = canonicalizeSentReminders(raw?.reminders ?? []);
            const updatedAt = raw?.updatedAt?.toDate?.() ?? null;
            const version = typeof raw?.version === 'number' ? raw.version : 0;
            onData({ reminders, updatedAt, version });
            if (docRef.id !== 'primary') {
              await setDoc(docRef, raw, { merge: true });
            }
            return;
          }
        } catch (e) {
          console.warn('Fallback to primary sent reminders failed', e);
        }
      }

      const raw = snapshot.data() as unknown as {
        reminders?: SentReminderEntry[];
        updatedAt?: { toDate?: () => Date } | null;
        version?: number;
      } | null;

      const reminders = canonicalizeSentReminders(raw?.reminders ?? []);
      const updatedAt = raw?.updatedAt?.toDate?.() ?? null;
      const version = typeof raw?.version === 'number' ? raw.version : 0;

      onData({ reminders, updatedAt, version });
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        console.error('Remote sent reminders listener failed', error);
      }
    },
  );
};

export const fetchRemoteSentReminders = async (
  namespace?: string,
  options?: { fromServer?: boolean },
): Promise<RemoteSentRemindersPayload | null> => {
  const docRef = getDocumentRef(namespace);
  if (!docRef) {
    return null;
  }

  let snapshot = options?.fromServer ? await getDocFromServer(docRef) : await getDoc(docRef);
  if (!snapshot.exists() && (namespace === 'jamkandorna' || !namespace)) {
    const primaryRef = doc(firebaseFirestore!, DATA_COLLECTION, 'primary');
    const primarySnap = await (options?.fromServer ? getDocFromServer(primaryRef) : getDoc(primaryRef)).catch(() => null);
    if (primarySnap?.exists()) {
      snapshot = primarySnap;
    }
  }

  if (!snapshot.exists()) {
    return { reminders: [], updatedAt: null, version: 0 };
  }

  const raw = snapshot.data() as unknown as {
    reminders?: SentReminderEntry[];
    updatedAt?: { toDate?: () => Date } | null;
    version?: number;
  } | null;

  const reminders = canonicalizeSentReminders(raw?.reminders ?? []);
  const updatedAt = raw?.updatedAt?.toDate?.() ?? null;
  const version = typeof raw?.version === 'number' ? raw.version : 0;

  return { reminders, updatedAt, version };
};

export interface ReminderChange {
  id: string;
  upserts: SentReminderEntry[];
  removedIds: string[];
}

export const applyReminderChanges = (entries: SentReminderEntry[], changes: ReminderChange[]) => {
  const result = new Map(entries.map((entry) => [entry.id, entry]));
  for (const change of changes) {
    change.removedIds.forEach((id) => result.delete(id));
    change.upserts.forEach((entry) => result.set(entry.id, entry));
  }
  return canonicalizeSentReminders([...result.values()]);
};

export const uploadReminderChanges = async (changes: ReminderChange[], namespace?: string): Promise<SentReminderEntry[]> => {
  const docRef = getDocumentRef(namespace);
  if (!docRef) {
    throw new Error('Firestore is not configured.');
  }

  // Read and merge in one transaction so other PCs' new sends survive a clear
  // or an offline upload from this device. Clear actions remove observed IDs only.
  return runTransaction(firebaseFirestore!, async (transaction) => {
    const snapshot = await transaction.get(docRef);
    const canonical = applyReminderChanges(canonicalizeSentReminders(snapshot.data()?.reminders), changes);
    const rawClaims = snapshot.data()?.dispatchClaims || {};
    const dispatchClaims: Record<string, unknown> = pruneStaleClaims(rawClaims);
    for (const entry of changes.flatMap((change) => change.upserts)) {
      const key = entryKey(entry);
      const claim = rawClaims[key];
      if (claim?.token && entry.id === `dispatch-${claim.token}`) {
        if (!blocksDispatch(entry)) {
          dispatchClaims[key] = {
            ...claim,
            state: 'retryable',
            retryAt: entry.sentAt + 10000,
          };
        } else {
          // Complete: remove from dispatchClaims to save cloud storage
          delete dispatchClaims[key];
        }
      }
    }
    transaction.set(
      docRef,
      {
        reminders: cleanFirestoreValue(canonical),
        updatedAt: serverTimestamp(),
        version: SCHEMA_VERSION,
        dispatchClaims,
      },
      { merge: false },
    );
    return canonical;
  });
};
