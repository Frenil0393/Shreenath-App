import { Capacitor } from '@capacitor/core';
import {
  GoogleAuthProvider,
  User,
  browserLocalPersistence,
  indexedDBLocalPersistence,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import { firebaseAuth, isFirebaseConfigured } from '../lib/firebase';

let signInPromise: Promise<User> | null = null;

const getSharedCredentials = () => {
  const email = import.meta.env.VITE_FIREBASE_SHARED_EMAIL?.trim();
  const password = import.meta.env.VITE_FIREBASE_SHARED_PASSWORD?.trim();
  if (email && password) {
    return { email, password };
  }
  return null;
};

const configurePersistence = async () => {
  if (!firebaseAuth) {
    return;
  }
  try {
    await setPersistence(
      firebaseAuth,
      Capacitor.isNativePlatform() ? indexedDBLocalPersistence : browserLocalPersistence,
    );
  } catch (error) {
    console.warn('Failed to set Firebase auth persistence, using default session.', error);
  }
};

export const ensureSharedUser = async (): Promise<User> => {
  if (!isFirebaseConfigured || !firebaseAuth) {
    throw new Error('Firebase is not configured. Please provide Firebase credentials in the environment.');
  }

  if (firebaseAuth.currentUser) {
    return firebaseAuth.currentUser;
  }

  if (!signInPromise) {
    signInPromise = (async () => {
      await configurePersistence();

      const sharedCredentials = getSharedCredentials();
      if (sharedCredentials) {
        const { email, password } = sharedCredentials;
        const credential = await signInWithEmailAndPassword(firebaseAuth, email, password);
        return credential.user;
      }

      if (Capacitor.isNativePlatform()) {
        throw new Error(
          'Automatic Google sign-in is not available on native builds. Provide VITE_FIREBASE_SHARED_EMAIL and VITE_FIREBASE_SHARED_PASSWORD.',
        );
      }

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const result = await signInWithPopup(firebaseAuth, provider);
      return result.user;
    })()
      .catch(error => {
        throw error instanceof Error ? error : new Error(String(error));
      })
      .finally(() => {
        signInPromise = null;
      });
  }

  return signInPromise;
};

export const signOutSharedUser = async () => {
  if (!firebaseAuth) {
    return;
  }
  await firebaseAuth.signOut();
};
