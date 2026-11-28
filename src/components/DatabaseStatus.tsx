import { Cloud, CloudOff, LoaderCircle, AlertCircle, Database } from 'lucide-react';
import IosSpinner from './icons/IosSpinner';
import type { SyncStatus } from '../hooks/useYearDataSync';

export default function DatabaseStatus({ status, enabled }: { status?: SyncStatus; enabled?: boolean }) {
  const state = enabled ? (status ?? 'connecting') : 'local';
  const details = {
    online: {
      label: 'Database synced',
      help: 'Records and reminder history are synced with the database.',
      Icon: Cloud,
    },
    syncing: { label: 'Saving to cloud', help: 'Changes are being sent to the database.', Icon: LoaderCircle },
    connecting: { label: 'Connecting', help: 'Waiting for a database connection.', Icon: LoaderCircle },
    offline: { label: 'Offline', help: 'Database connection is unavailable. Check sync in Settings.', Icon: CloudOff },
    error: {
      label: 'Sync needs attention',
      help: 'Open Settings to review the database connection and retry sync.',
      Icon: AlertCircle,
    },
    local: { label: 'Local storage', help: 'Cloud database sync is not configured on this device.', Icon: Database },
  }[state];
  return (
    <span
      className="desktop-database-status"
      data-tour-id="tour-database"
      data-state={state}
      role="status"
      title={details.help}
    >
      {state === 'syncing' || state === 'connecting' ? (
        <IosSpinner size={14} className="text-[#007aff]" />
      ) : (
        <details.Icon size={14} />
      )}
      {details.label}
    </span>
  );
}
