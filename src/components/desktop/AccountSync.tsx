import { Cloud, HardDrive, RefreshCw, UploadCloud, LogOut, UserRound } from 'lucide-react';
import IosSpinner from '../icons/IosSpinner';
import { CollapsibleProgress } from '../ProgressBar';
import type { RemoteAccountDetails } from '../Settings';
import {
  FIRESTORE_FREE_TIER_BYTES,
  FIRESTORE_SINGLE_DOC_LIMIT_BYTES,
  formatStorageBytes,
} from '../../services/firestoreShards';

interface Props {
  account: RemoteAccountDetails;
  action: 'idle' | 'sign-in' | 'sign-out' | 'refresh' | 'sync';
  error: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onSync: () => void;
  onRefresh: () => void;
}

export default function AccountSync({ account: a, action, error, onSignIn, onSignOut, onSync, onRefresh }: Props) {
  const signedIn = a.authStatus === 'signed-in';
  const busy = action !== 'idle' || a.authStatus === 'loading';
  const syncing = a.syncStatus === 'syncing' || a.syncStatus === 'connecting';
  const accountName = signedIn ? a.authDisplayName || a.authEmail || 'Connected account' : 'Connect your account';
  return (
    <section className="settings-section account-sync" data-tour-id="tour-settings-account">
      <div className="settings-section-label">
        <h2>Account & sync</h2>
        <p>Manage your account and database connection.</p>
      </div>
      <div className="settings-section-content">
        <div className="account-sync-identity">
          <span className="account-sync-icon">
            {a.isConfigured ? <UserRound size={21} /> : <HardDrive size={21} />}
          </span>
          <div>
            <strong>{a.isConfigured ? accountName : 'On this device'}</strong>
            <p>
              {!a.isConfigured
                ? 'Cloud sync is not configured in this installation.'
                : signedIn
                  ? a.authEmail || 'Signed in'
                  : 'Sign in to sync records across your devices.'}
            </p>
          </div>
          <span className="glass-badge">
            {!a.isConfigured
              ? 'Local only'
              : signedIn
                ? 'Signed in'
                : a.authStatus === 'loading'
                  ? 'Connecting…'
                  : a.authStatus === 'error'
                    ? 'Sign-in issue'
                    : 'Signed out'}
          </span>
        </div>
        <div className="account-sync-status" role="status" aria-live="polite">
          <Cloud size={18} />
          <div>
            <strong>{a.isConfigured ? a.syncStatusLabel : 'Cloud connection unavailable'}</strong>
            <p>
              {a.lastSyncedAt
                ? 'Last synced ' +
                  a.lastSyncedAt.toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : 'No completed cloud sync yet.'}
            </p>
            {a.isConfigured && typeof a.storageBytes === 'number' && (
              <p className="text-[11px] opacity-80 mt-0.5">
                Cloud storage: {formatStorageBytes(a.storageBytes)} / 1 GB (
                {((a.storageBytes / FIRESTORE_FREE_TIER_BYTES) * 100).toFixed(3)}%)
                {typeof a.totalRecords === 'number' ? ` · ${a.totalRecords} records (Both branches)` : ''}
                {a.storageMode === 'sharded'
                  ? ' · Sharded (Unlimited)'
                  : a.storageMode === 'single-doc'
                    ? a.storageBytes > FIRESTORE_SINGLE_DOC_LIMIT_BYTES * 0.75
                      ? ' · Near 1 MB single-doc limit (Deploy firestore.rules)'
                      : ' · Single-doc mode (Deploy firestore.rules for sharding)'
                    : ''}
              </p>
            )}
          </div>
        </div>
        <CollapsibleProgress
          show={a.isConfigured && (busy || syncing)}
          className="account-progress-wrap"
          marginBottom={12}
          label={
            action === 'refresh'
              ? 'Refreshing from server'
              : action === 'sync'
                ? 'Syncing records to cloud'
                : syncing
                  ? 'Syncing records'
                  : 'Updating account'
          }
        />
        {a.isConfigured ? (
          <div className="account-sync-actions" aria-busy={busy}>
            {signedIn ? (
              <>
                <button className="glass-button primary" disabled={busy} onClick={onSync}>
                  {action === 'sync' ? <IosSpinner size={15} color="#ffffff" /> : <UploadCloud size={16} />}
                  {action === 'sync' ? 'Syncing…' : 'Sync now'}
                </button>
                <button className="glass-button secondary" disabled={busy} onClick={onRefresh}>
                  {action === 'refresh' ? <IosSpinner size={16} /> : <RefreshCw size={16} />}
                  {action === 'refresh' ? 'Refreshing…' : 'Refresh'}
                </button>
                <button className="glass-button secondary" disabled={busy} onClick={onSignOut}>
                  {action === 'sign-out' ? <IosSpinner size={16} /> : <LogOut size={16} />}
                  {action === 'sign-out' ? 'Signing out…' : 'Sign out'}
                </button>
              </>
            ) : (
              <button className="glass-button primary" disabled={busy} onClick={onSignIn}>
                {action === 'sign-in' && <IosSpinner size={15} color="#ffffff" />}
                {action === 'sign-in' ? 'Connecting…' : 'Sign in with Google'}
              </button>
            )}
          </div>
        ) : (
          <p className="account-sync-note">
            Records remain on this device. A configured installation is needed to connect to the shared database.
          </p>
        )}
        <p className="account-sync-error" role="status" aria-live="polite">
          {error}
        </p>
      </div>
    </section>
  );
}
