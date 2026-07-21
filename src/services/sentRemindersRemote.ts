import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { firebaseFirestore, isFirebaseConfigured } from '../lib/firebase';
import { RecordType, SentReminderEntry } from '../types';

const DATA_COLLECTION = 'sharedSentReminders';
const DEFAULT_NAMESPACE = 'primary';
const SCHEMA_VERSION = 1;
const MAX_HISTORY = 300;

const resolveNamespace = () => {
  const raw = import.meta.env.VITE_FIREBASE_DATA_NAMESPACE;
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return trimmed || DEFAULT_NAMESPACE;
};

const getDocumentRef = (): DocumentReference<DocumentData> | null => {
  if (!firebaseFirestore || !isFirebaseConfigured) {
    return null;
  }
  const namespace = resolveNamespace();
  return doc(firebaseFirestore, DATA_COLLECTION, namespace);
};

const isRecordType = (value: string): value is RecordType =>
  ['insurance', 'puc', 'fitness', 'registration', 'pending'].includes(value);

const sanitizeReminder = (value?: Partial<SentReminderEntry> | null): SentReminderEntry | null => {
  if (!value || typeof value.id !== 'string') {
    return null;
  }

  const sentAt = typeof value.sentAt === 'number' ? value.sentAt : Number(value.sentAt ?? Date.now());
  if (!Number.isFinite(sentAt)) {
    return null;
  }

  const recordType = isRecordType(String(value.recordType)) ? (value.recordType as RecordType) : 'insurance';
  const status = ['expired', 'today', 'tomorrow', 'in2days', 'inweek'].includes(String(value.status))
    ? (value.status as SentReminderEntry['status'])
    : 'inweek';
  const channel = value.channel === 'sms' ? 'sms' : 'whatsapp';

  return {
    id: value.id,
    vehicleNumber: (value.vehicleNumber ?? '').toString().trim().toUpperCase(),
    clientName: (value.clientName ?? '').toString().trim(),
    documentType: (value.documentType ?? '').toString().trim(),
    recordType,
    status,
    sentAt,
    channel,
    expiryDateISO: (value.expiryDateISO ?? '').toString().trim(),
    amount: typeof value.amount === 'string' ? value.amount : value.amount !== undefined ? String(value.amount) : undefined,
    notes: typeof value.notes === 'string' ? value.notes : undefined,
    phoneNumber: typeof value.phoneNumber === 'string' ? value.phoneNumber : undefined,
    deliveryStatus: typeof value.deliveryStatus === 'string' ? value.deliveryStatus as any : undefined,
    deliveryError: typeof value.deliveryError === 'string' ? value.deliveryError : undefined,
  } satisfies SentReminderEntry;
};

export const canonicalizeSentReminders = (entries?: SentReminderEntry[] | null): SentReminderEntry[] => {
  if (!entries || !Array.isArray(entries)) {
    return [];
  }
  const sanitized = entries
    .map(entry => sanitizeReminder(entry))
    .filter((entry): entry is SentReminderEntry => Boolean(entry))
    .sort((a, b) => b.sentAt - a.sentAt);
  return sanitized.slice(0, MAX_HISTORY);
};

export interface RemoteSentRemindersPayload {
  reminders: SentReminderEntry[];
  updatedAt: Date | null;
  version: number;
}

export const subscribeToRemoteSentReminders = (
  onData: (payload: RemoteSentRemindersPayload) => void,
  onError?: (error: Error) => void,
): Unsubscribe | null => {
  const docRef = getDocumentRef();
  if (!docRef) {
    return null;
  }

  return onSnapshot(
    docRef,
    (snapshot: DocumentSnapshot<DocumentData>) => {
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
    error => {
      if (onError) {
        onError(error);
      } else {
        console.error('Remote sent reminders listener failed', error);
      }
    },
  );
};

export const fetchRemoteSentReminders = async (): Promise<RemoteSentRemindersPayload | null> => {
  const docRef = getDocumentRef();
  if (!docRef) {
    return null;
  }

  const snapshot = await getDoc(docRef);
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

export const uploadRemoteSentReminders = async (entries: SentReminderEntry[]): Promise<void> => {
  const docRef = getDocumentRef();
  if (!docRef) {
    throw new Error('Firestore is not configured.');
  }

  const canonical = canonicalizeSentReminders(entries);

  const cleanValue = (value: any): any => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (Array.isArray(value)) {
      return value.map(item => (item === undefined ? null : cleanValue(item)));
    }
    if (typeof value === 'object') {
      const out: Record<string, any> = {};
      Object.keys(value).forEach(key => {
        const v = value[key];
        if (v === undefined) {
          return;
        }
        const cleaned = cleanValue(v);
        if (cleaned !== undefined) {
          out[key] = cleaned;
        }
      });
      return out;
    }
    return value;
  };

  const payload = {
    reminders: cleanValue(canonical),
    updatedAt: serverTimestamp(),
    version: SCHEMA_VERSION,
  } as const;

  await setDoc(docRef, payload, { merge: true });
};
