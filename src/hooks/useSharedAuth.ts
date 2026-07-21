import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { firebaseAuth, isFirebaseConfigured } from '../lib/firebase';
import { ensureSharedUser, signOutSharedUser } from '../services/firebaseAuth';

export type SharedAuthStatus = 'disabled' | 'loading' | 'signed-in' | 'signed-out' | 'error';

interface SharedAuthState {
  user: User | null;
  status: SharedAuthStatus;
  error: Error | null;
  isConfigured: boolean;
  isBusy: boolean;
  signIn: () => Promise<User>;
  signOut: () => Promise<void>;
  refresh: () => Promise<User | null>;
}

const normalizeError = (error: unknown): Error => {
  if (error instanceof Error) {
    return error;
  }
  return new Error(typeof error === 'string' ? error : 'Unexpected authentication error');
};

export const useSharedAuth = (): SharedAuthState => {
  const [user, setUser] = useState<User | null>(() => firebaseAuth?.currentUser ?? null);
  const [status, setStatus] = useState<SharedAuthStatus>(() => {
    if (!isFirebaseConfigured || !firebaseAuth) {
      return 'disabled';
    }
    return firebaseAuth.currentUser ? 'signed-in' : 'loading';
  });
  const [error, setError] = useState<Error | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (!isFirebaseConfigured || !firebaseAuth) {
      setStatus('disabled');
      setUser(null);
      return;
    }

    setStatus(prev => (prev === 'disabled' ? 'loading' : prev));

    const unsubscribe = firebaseAuth.onAuthStateChanged(
      current => {
        setUser(current);
        setError(null);
        setStatus(current ? 'signed-in' : 'signed-out');
      },
      authError => {
        const normalized = normalizeError(authError);
        setError(normalized);
        setStatus('error');
      },
    );

    return () => unsubscribe();
  }, []);

  const signIn = useCallback(async () => {
    if (!isFirebaseConfigured || !firebaseAuth) {
      const disabledError = new Error('Cloud sync is not configured yet.');
      setError(disabledError);
      setStatus('disabled');
      throw disabledError;
    }

    setBusyAction('sign-in');
    setError(null);
    try {
      setStatus(prev => (prev === 'disabled' ? 'loading' : prev));
      const signedInUser = await ensureSharedUser();
      setUser(signedInUser);
      setStatus('signed-in');
      return signedInUser;
    } catch (signInError) {
      const normalized = normalizeError(signInError);
      setError(normalized);
      setStatus('error');
      throw normalized;
    } finally {
      setBusyAction(null);
    }
  }, []);

  const signOut = useCallback(async () => {
    if (!isFirebaseConfigured || !firebaseAuth) {
      return;
    }

    setBusyAction('sign-out');
    setError(null);
    try {
      await signOutSharedUser();
      setUser(null);
      setStatus('signed-out');
    } catch (signOutError) {
      const normalized = normalizeError(signOutError);
      setError(normalized);
      setStatus('error');
      throw normalized;
    } finally {
      setBusyAction(null);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!isFirebaseConfigured || !firebaseAuth) {
      setStatus('disabled');
      return null;
    }

    setBusyAction(prev => (prev ?? 'refresh'));
    setError(null);
    try {
      if (firebaseAuth.currentUser) {
        await firebaseAuth.currentUser.reload();
        setUser(firebaseAuth.currentUser);
        setStatus('signed-in');
        return firebaseAuth.currentUser;
      }
      const refreshedUser = await ensureSharedUser();
      setUser(refreshedUser);
      setStatus('signed-in');
      return refreshedUser;
    } catch (refreshError) {
      const normalized = normalizeError(refreshError);
      setError(normalized);
      setStatus('error');
      throw normalized;
    } finally {
      setBusyAction(null);
    }
  }, []);

  const isBusy = useMemo(() => busyAction !== null, [busyAction]);

  return {
    user,
    status,
    error,
    isConfigured: isFirebaseConfigured && Boolean(firebaseAuth),
    isBusy,
    signIn,
    signOut,
    refresh,
  };
};
