import { Capacitor } from '@capacitor/core';
import { FirebaseApp, FirebaseOptions, getApps, initializeApp } from 'firebase/app';
import {
  Auth,
  browserLocalPersistence,
  indexedDBLocalPersistence,
  setPersistence,
  getAuth,
} from 'firebase/auth';
import {
  Firestore,
  enableIndexedDbPersistence,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';

const readEmbeddedConfig = (): Partial<FirebaseOptions> | null => {
  try {
    if (typeof document !== 'undefined') {
      const el = document.getElementById('firebase-config');
      if (el && el.textContent) {
        const parsed = JSON.parse(el.textContent);
        return parsed as Partial<FirebaseOptions>;
      }
    }
  } catch (e) {
    // ignore parse errors
  }
  return null;
};

const firebaseConfig: FirebaseOptions = {
  apiKey: import.meta.env?.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env?.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env?.VITE_FIREBASE_APP_ID || '',
  measurementId: import.meta.env?.VITE_FIREBASE_MEASUREMENT_ID || '',
};

// If build-time env is missing (common in some native build flows), try embedded config
if (!(firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId)) {
  const embedded = readEmbeddedConfig();
  if (embedded) {
    firebaseConfig.apiKey = firebaseConfig.apiKey || embedded.apiKey || '';
    firebaseConfig.authDomain = firebaseConfig.authDomain || embedded.authDomain || '';
    firebaseConfig.projectId = firebaseConfig.projectId || embedded.projectId || '';
    firebaseConfig.storageBucket = firebaseConfig.storageBucket || embedded.storageBucket || '';
    firebaseConfig.messagingSenderId = firebaseConfig.messagingSenderId || embedded.messagingSenderId || '';
    firebaseConfig.appId = firebaseConfig.appId || embedded.appId || '';
    firebaseConfig.measurementId = firebaseConfig.measurementId || embedded.measurementId || '';
  }
}

const hasMandatoryConfig = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId,
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let firestore: Firestore | null = null;
let persistenceConfigured = false;
let persistencePromise: Promise<void> | null = null;
let persistenceErrorLogged = false;

if (hasMandatoryConfig) {
  const existingApps = getApps();
  app = existingApps.length ? existingApps[0] : initializeApp(firebaseConfig);
  auth = getAuth(app);

  // Use adaptive long-polling fallback alongside WebChannel + multi-tab persistent cache so
  // live onSnapshot streams work reliably behind Windows 7 / office NATs and mobile WebViews.
  const initFirestoreWithTransport = (): Firestore => {
    try {
      return initializeFirestore(app!, {
        experimentalAutoDetectLongPolling: true,
        localCache:
          typeof window !== 'undefined'
            ? persistentLocalCache({ tabManager: persistentMultipleTabManager() })
            : memoryLocalCache(),
      });
    } catch (initError) {
      const existingFs = getFirestore(app!);
      if (typeof window !== 'undefined') {
        // Fallback if Firestore was already initialized in Vite HMR or persistent cache failed
        const msg = initError instanceof Error ? initError.message : String(initError);
        if (!/already been called/i.test(msg)) {
          void enableIndexedDbPersistence(existingFs).catch(() => undefined);
        }
      }
      return existingFs;
    }
  };
  firestore = initFirestoreWithTransport();

  if (typeof window !== 'undefined') {
    // Configure auth persistence (browser local first, fallback to IndexedDB for native web-views)
    persistencePromise = setPersistence(
      auth,
      Capacitor.isNativePlatform() ? indexedDBLocalPersistence : browserLocalPersistence,
  ).catch((error: unknown) => {
      if (!persistenceErrorLogged) {
        console.warn('Failed to set Firebase auth persistence, falling back to default.', error);
        persistenceErrorLogged = true;
      }
    });

    persistenceConfigured = true;
  }
}

export const firebaseApp = app;
export const firebaseAuth = auth;
export const firebaseFirestore = firestore;
export const isFirebaseConfigured = Boolean(app);
export const firebasePersistenceReady = (persistencePromise ?? Promise.resolve()).catch(() => undefined);
export const isPersistenceConfigured = persistenceConfigured;

/** Waits for Firebase Auth persistence setup and initial IndexedDB state restoration. */
export async function waitForAuthPersistence(): Promise<void> {
  await firebasePersistenceReady;
  if (auth && typeof (auth as Auth & { authStateReady?: () => Promise<void> }).authStateReady === 'function') {
    await (auth as Auth & { authStateReady: () => Promise<void> }).authStateReady().catch(() => undefined);
  }
}
