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
import { YearData } from '../types';
import { canonicalizeYearData } from '../utils/yearData';

const DATA_COLLECTION = 'sharedYearData';
const DEFAULT_NAMESPACE = 'primary';
const SCHEMA_VERSION = 1;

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

export interface RemoteYearDataPayload {
  data: YearData[];
  updatedAt: Date | null;
  version: number;
}

export const subscribeToRemoteYearData = (
  onData: (payload: RemoteYearDataPayload) => void,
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
        years?: YearData[];
        updatedAt?: { toDate?: () => Date } | null;
        version?: number;
      } | null;

      const canonical = canonicalizeYearData(raw?.years ?? []);
      const updatedAt = raw?.updatedAt?.toDate?.() ?? null;
      const version = typeof raw?.version === 'number' ? raw.version : 0;

      onData({ data: canonical, updatedAt, version });
    },
  (error: Error) => {
      if (onError) {
        onError(error);
      } else {
        console.error('Remote sync listener failed', error);
      }
    },
  );
};

export const fetchRemoteYearData = async (): Promise<RemoteYearDataPayload | null> => {
  const docRef = getDocumentRef();
  if (!docRef) return null;
  const snap = await getDoc(docRef);
  if (!snap.exists()) {
    return { data: [], updatedAt: null, version: 0 };
  }
  const raw = snap.data() as unknown as {
    years?: YearData[];
    updatedAt?: { toDate?: () => Date } | null;
    version?: number;
  } | null;

  const canonical = canonicalizeYearData(raw?.years ?? []);
  const updatedAt = raw?.updatedAt?.toDate?.() ?? null;
  const version = typeof raw?.version === 'number' ? raw.version : 0;

  return { data: canonical, updatedAt, version };
};

export const uploadRemoteYearData = async (yearData: YearData[]): Promise<void> => {
  const docRef = getDocumentRef();
  if (!docRef) {
    throw new Error('Firestore is not configured.');
  }
  const canonical = canonicalizeYearData(yearData);
  // Clean the payload to remove any `undefined` values which Firestore rejects.
  const cleanValue = (value: any): any => {
    if (value === undefined) return undefined; // caller will omit
    if (value === null) return null;
    if (Array.isArray(value)) {
      return value.map(item => (item === undefined ? null : cleanValue(item)));
    }
    if (typeof value === 'object') {
      const out: Record<string, any> = {};
      Object.keys(value).forEach(key => {
        const v = value[key];
        if (v === undefined) return; // omit undefined properties
        const cleaned = cleanValue(v);
        // Only set property if cleaned is not undefined
        if (cleaned !== undefined) {
          out[key] = cleaned;
        }
      });
      return out;
    }
    return value;
  };

  const payload = {
    years: cleanValue(canonical),
    updatedAt: serverTimestamp(),
    version: SCHEMA_VERSION,
  } as any;

  await setDoc(docRef, payload, { merge: true });
};
