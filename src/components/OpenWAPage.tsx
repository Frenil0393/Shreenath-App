import { useEffect, useState } from 'react';
import { Server, RefreshCw } from 'lucide-react';
import IosSpinner from './icons/IosSpinner';
import ProgressBar from './ProgressBar';
import type { Settings as SettingsType } from '../types';
import { resolveDesktopOpenWAApiKey, resolveDesktopOpenWAServerUrl } from '../utils/openwaConfig';

interface OpenWAPageProps {
  settings: SettingsType;
  onUpdateSettings?: (settings: SettingsType) => void;
}

export default function OpenWAPage({ settings }: OpenWAPageProps) {
  const serverUrl = resolveDesktopOpenWAServerUrl(settings.whatsappAutomateUrl);
  const [ready, setReady] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [retry, setRetry] = useState(0);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [frameSlow, setFrameSlow] = useState(false);
  const [connectionIssue, setConnectionIssue] = useState('');
  let localServer = false;
  let developmentDashboard = false;
  try {
    const address = new URL(serverUrl);
    localServer = ['localhost', '127.0.0.1', '[::1]'].includes(address.hostname);
    developmentDashboard = import.meta.env.DEV && localServer && address.port === '2785';
  } catch {
    /* A malformed saved address is reported by the connection request. */
  }
  const apiKey = resolveDesktopOpenWAApiKey(settings.whatsappAutomateApiKey, serverUrl);
  const dashboardUrl = developmentDashboard
    ? `${window.location.protocol}//${window.location.hostname}:2886`
    : serverUrl;
  const dashboardIframeSrc =
    localServer && apiKey ? `${dashboardUrl}/?key=${encodeURIComponent(apiKey)}` : `${dashboardUrl}/`;
  const healthUrl = developmentDashboard ? '/__openwa/api/health' : `${serverUrl}/api/health`;
  useEffect(() => {
    setFrameSlow(false);
    if (!ready || frameLoaded) return;
    const timeout = setTimeout(() => setFrameSlow(true), 15000);
    return () => clearTimeout(timeout);
  }, [ready, frameLoaded, retry]);
  useEffect(() => {
    let disposed = false;
    let pollTimer: ReturnType<typeof setTimeout>;
    let failures = 0;
    const controller = new AbortController();
    setReady(false);
    setFrameLoaded(false);
    setAttempts(0);
    setConnectionIssue('');
    // Remote dashboards may not permit cross-origin health requests. Preserve direct loading.
    if (!localServer) {
      setReady(true);
      return () => controller.abort();
    }
    const poll = async () => {
      let apiResponded = false;
      const request = new AbortController();
      const abort = () => request.abort();
      controller.signal.addEventListener('abort', abort, { once: true });
      const timeout = setTimeout(abort, 4000);
      try {
        const response = await fetch(healthUrl, {
          headers: apiKey ? { 'x-api-key': apiKey } : {},
          signal: request.signal,
        });
        if (disposed) return;
        if (response.ok) {
          apiResponded = true;
          if (developmentDashboard) {
            const dashboard = await fetch('/__openwa-dashboard/', { signal: request.signal, cache: 'no-store' });
            const html = await dashboard.text();
            if (disposed) return;
            if (!dashboard.ok || !html.includes('id="root"')) {
              throw new Error('Development dashboard unavailable');
            }
          }
          setReady(true);
          return;
        }
        setConnectionIssue(
          `The messaging API returned status ${response.status}. Check the OpenWA development terminal.`,
        );
      } catch {
        if (!disposed)
          setConnectionIssue(
            developmentDashboard
              ? apiResponded
                ? 'The API is available, but the dashboard on port 2886 is not ready. Start the full development command: npm run dev.'
                : 'Waiting for the local OpenWA API and dashboard. Run npm run dev to start all three services.'
              : 'The messaging service is still starting or could not be reached. Click Retry connection in a moment.',
          );
      } finally {
        clearTimeout(timeout);
        controller.signal.removeEventListener('abort', abort);
      }
      if (!disposed) {
        failures += 1;
        setAttempts(failures);
        // Poll briskly right after app launch so the dashboard opens the moment OpenWA binds its port.
        const pollDelay =
          failures <= 1
            ? 500
            : failures === 2
              ? 800
              : failures === 3
                ? 1200
                : failures === 4
                  ? 1800
                  : Math.min(15000, 3000 * 2 ** Math.min(failures - 5, 3));
        pollTimer = setTimeout(poll, pollDelay);
      }
    };
    void poll();
    return () => {
      disposed = true;
      clearTimeout(pollTimer);
      controller.abort();
    };
  }, [serverUrl, healthUrl, localServer, developmentDashboard, apiKey, retry]);
  return (
    <div className="desktop-openwa relative" data-tour-id="tour-openwa">
      {(!ready || !frameLoaded) && (
        <div className="desktop-openwa-loading" role="status" aria-live="polite">
          <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-500/10 text-blue-500 mb-2">
            <Server size={28} strokeWidth={1.5} />
          </span>
          <IosSpinner size={26} className="mb-2" />
          <ProgressBar className="openwa-progress" label={ready ? 'Opening dashboard' : 'Connecting to OpenWA'} />
          <h1>
            {frameSlow
              ? 'Dashboard is taking longer'
              : ready
                ? 'Opening OpenWA'
                : attempts >= 7
                  ? 'Still waiting for OpenWA'
                  : 'Connecting to OpenWA'}
          </h1>
          <p>
            {frameSlow
              ? 'The dashboard has not finished loading. You can retry the connection.'
              : ready
                ? 'Loading your messaging dashboard.'
                : attempts >= 7
                  ? connectionIssue ||
                    'OpenWA has not responded successfully yet. Check that the messaging service is running on this PC, then retry.'
                  : 'Checking the messaging server. Your dashboard will open when the server responds.'}
          </p>
          <small>{ready && localServer ? 'Server response received' : 'Connection not yet confirmed'}</small>
          {(attempts >= 7 || frameSlow) && (
            <button className="openwa-retry" type="button" onClick={() => setRetry((value) => value + 1)}>
              <RefreshCw size={14} className="inline mr-2" />
              Retry connection
            </button>
          )}
        </div>
      )}
      {ready && (
        <iframe
          key={`${dashboardUrl}-${retry}`}
          src={dashboardIframeSrc}
          referrerPolicy="no-referrer"
          onLoad={() => setFrameLoaded(true)}
          title="OpenWA Live Dashboard"
          allow="clipboard-read; clipboard-write"
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            border: 'none',
            visibility: frameLoaded ? 'visible' : 'hidden',
            background: 'transparent',
          }}
        />
      )}
    </div>
  );
}
