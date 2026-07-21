import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { Settings as SettingsType } from '../types';
import { DEFAULT_OPENWA_SERVER_URL, getElectronOpenWAConfig } from '../utils/openwaConfig';

interface OpenWAPageProps {
  settings: SettingsType;
  onUpdateSettings?: (settings: SettingsType) => void;
}

const IOS_FONT_STACK = "-apple-system, 'SF Pro Display', 'SF Pro Text', 'Helvetica Neue', Helvetica, Arial, sans-serif";

const POLL_INTERVAL_MS = 2000; // Check every 2 seconds, indefinitely

const OpenWAPage: React.FC<OpenWAPageProps> = ({ settings }) => {
  const rawUrl    = (settings.whatsappAutomateUrl || '').replace(/\/$/, '');
  const serverUrl = (rawUrl && !rawUrl.includes('railway.app')) ? rawUrl : DEFAULT_OPENWA_SERVER_URL;
  const apiKey    = settings.whatsappAutomateApiKey || getElectronOpenWAConfig().apiKey || '';

  const iframeSrc = `${serverUrl}/${apiKey ? `?key=${encodeURIComponent(apiKey)}` : ''}`;

  const [isReady, setIsReady]     = useState(false);
  const [elapsedSec, setElapsed]  = useState(0);
  const [dots, setDots]           = useState('');

  const startTimeRef  = useRef<number>(Date.now());
  const pollTimerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedRef    = useRef<ReturnType<typeof setInterval> | null>(null);
  const dotsRef       = useRef<ReturnType<typeof setInterval> | null>(null);
  const activeRef     = useRef(true);

  const cleanup = useCallback(() => {
    activeRef.current = false;
    if (pollTimerRef.current)  clearTimeout(pollTimerRef.current);
    if (elapsedRef.current)    clearInterval(elapsedRef.current);
    if (dotsRef.current)       clearInterval(dotsRef.current);
  }, []);

  const startPolling = useCallback(() => {
    cleanup();
    activeRef.current    = true;
    startTimeRef.current = Date.now();
    setIsReady(false);
    setElapsed(0);
    setDots('');

    // Animate dots
    dotsRef.current = setInterval(() => {
      setDots(d => d.length >= 3 ? '' : d + '.');
    }, 500);

    // Elapsed counter
    elapsedRef.current = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startTimeRef.current) / 1000));
    }, 1000);

    const poll = async () => {
      if (!activeRef.current) return;
      try {
        const res = await fetch(`${serverUrl}/api/health`, {
          method : 'GET',
          headers: apiKey ? { 'x-api-key': apiKey } : {},
          signal : AbortSignal.timeout(3000),
        });
        if (res.ok && activeRef.current) {
          setIsReady(true);
          cleanup();
          return;
        }
      } catch {
        // Not ready yet — keep polling indefinitely
      }
      if (activeRef.current) {
        pollTimerRef.current = setTimeout(poll, POLL_INTERVAL_MS);
      }
    };

    poll();
  }, [serverUrl, apiKey, cleanup]);

  useEffect(() => {
    if (serverUrl.includes('localhost') || serverUrl.includes('127.0.0.1')) {
      startPolling();
    } else {
      setIsReady(true);
    }
    return cleanup;
  }, [serverUrl, apiKey]);

  /* ── Ready: show iframe edge-to-edge ────────────────────────────────────── */
  if (isReady) {
    return (
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
        <iframe
          src={iframeSrc}
          style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
          title="OpenWA Live Dashboard"
          allow="clipboard-read; clipboard-write"
        />
      </div>
    );
  }

  /* ── Loading: iOS-style splash ──────────────────────────────────────────── */
  const stepLabels = ['Starting server', 'Loading database', 'Binding port 2785'];
  const stepThresholds = [0, 8, 16]; // seconds to "complete" each step

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        fontFamily: IOS_FONT_STACK,
        background: 'var(--ios-bg, #f2f2f7)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
      className="dark:[--ios-bg:#1c1c1e]"
    >
      {/* App icon style container */}
      <div style={{
        width: 80,
        height: 80,
        borderRadius: 20,
        background: 'linear-gradient(145deg, #25d366 0%, #075e54 100%)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: 24,
        boxShadow: '0 8px 24px rgba(37,211,102,0.35)',
      }}>
        {/* WhatsApp icon */}
        <svg width="44" height="44" viewBox="0 0 24 24" fill="white">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
        </svg>
      </div>

      {/* Title */}
      <h1 style={{
        fontSize: 22,
        fontWeight: 700,
        letterSpacing: '-0.4px',
        marginBottom: 6,
        color: 'inherit',
      }} className="text-gray-900 dark:text-white">
        WhatsApp Service
      </h1>

      {/* Subtitle with animated dots */}
      <p style={{
        fontSize: 15,
        fontWeight: 400,
        marginBottom: 32,
        color: 'inherit',
      }} className="text-gray-500 dark:text-gray-400">
        Starting up{dots}
      </p>

      {/* iOS-style steps list */}
      <div style={{
        width: '100%',
        maxWidth: 320,
        borderRadius: 14,
        overflow: 'hidden',
        marginBottom: 28,
      }} className="bg-white dark:bg-[#2c2c2e] shadow-sm">
        {stepLabels.map((label, i) => {
          const done = elapsedSec >= stepThresholds[i];
          const active = elapsedSec >= stepThresholds[i] && (i === stepLabels.length - 1 || elapsedSec < stepThresholds[i + 1]);
          return (
            <div
              key={label}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '12px 16px',
                borderTop: i > 0 ? '1px solid' : 'none',
              }}
              className="border-gray-100 dark:border-white/8"
            >
              {/* Status indicator */}
              <div style={{
                width: 24,
                height: 24,
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                background: done ? 'rgba(37,211,102,0.15)' : 'rgba(142,142,147,0.12)',
                transition: 'all 0.4s ease',
              }}>
                {done ? (
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#25d366" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6L9 17l-5-5"/>
                  </svg>
                ) : active ? (
                  /* Spinning indicator for the currently active step */
                  <div style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    border: '2px solid rgba(142,142,147,0.3)',
                    borderTopColor: '#007AFF',
                    animation: 'spin 0.8s linear infinite',
                  }} />
                ) : (
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'rgba(142,142,147,0.4)' }} />
                )}
              </div>

              {/* Label */}
              <span style={{
                fontSize: 15,
                fontWeight: done ? 500 : 400,
                flex: 1,
                transition: 'color 0.3s',
              }} className={done ? 'text-gray-900 dark:text-white' : 'text-gray-400 dark:text-gray-500'}>
                {label}
              </span>

              {/* Time badge */}
              {done && (
                <span style={{
                  fontSize: 12,
                  fontWeight: 500,
                  color: '#25d366',
                }}>
                  Done
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Elapsed time */}
      <p style={{ fontSize: 13, fontWeight: 400, marginBottom: 0 }}
         className="text-gray-400 dark:text-gray-600">
        {elapsedSec}s elapsed
      </p>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
};

export default OpenWAPage;
