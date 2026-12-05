import React, { useEffect, useState } from 'react';

interface WindowStateSnapshot {
  maximized: boolean;
  fullScreen: boolean;
  focused: boolean;
}

/**
 * Minimal 3-color window controls (Close, Minimize, Maximize/Restore)
 * rendered inside the desktop header on modern Windows (10/11) Electron windows.
 */
export const WindowTrafficLights: React.FC = () => {
  const controls = typeof window !== 'undefined' ? window.electronAPI?.windowControls : undefined;
  const [windowState, setWindowState] = useState<WindowStateSnapshot>({
    maximized: false,
    fullScreen: false,
    focused: typeof document !== 'undefined' ? document.hasFocus() : true,
  });

  useEffect(() => {
    if (!controls?.enabled) return;

    let mounted = true;
    controls
      .getState?.()
      .then((initial) => {
        if (mounted && initial) {
          setWindowState(initial);
        }
      })
      .catch(() => {});

    const unsubscribe = controls.onStateChange?.((next) => {
      if (mounted && next) {
        setWindowState(next);
      }
    });

    const handleFocus = () => setWindowState((prev) => ({ ...prev, focused: true }));
    const handleBlur = () => setWindowState((prev) => ({ ...prev, focused: false }));
    window.addEventListener('focus', handleFocus);
    window.addEventListener('blur', handleBlur);

    return () => {
      mounted = false;
      unsubscribe?.();
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('blur', handleBlur);
    };
  }, [controls]);

  if (!controls?.enabled) {
    return null;
  }

  const isExpanded = windowState.maximized || windowState.fullScreen;

  return (
    <div
      className="window-traffic-lights"
      role="group"
      aria-label="Window controls"
      data-focused={windowState.focused}
      data-maximized={isExpanded}
    >
      <button
        type="button"
        className="window-traffic-light window-traffic-close"
        onClick={() => controls.close()}
        aria-label="Close"
        title="Close"
      >
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" aria-hidden="true" focusable="false">
          <path d="M3.4 3.4L8.6 8.6M8.6 3.4L3.4 8.6" strokeWidth="1.55" strokeLinecap="round" />
        </svg>
      </button>
      <button
        type="button"
        className="window-traffic-light window-traffic-minimize"
        onClick={() => controls.minimize()}
        aria-label="Minimize"
        title="Minimize"
      >
        <svg viewBox="0 0 12 12" fill="none" stroke="currentColor" aria-hidden="true" focusable="false">
          <path d="M2.6 6H9.4" strokeWidth="1.55" strokeLinecap="round" />
        </svg>
      </button>
      <button
        type="button"
        className="window-traffic-light window-traffic-maximize"
        onClick={() => controls.toggleMaximize()}
        aria-label={isExpanded ? 'Restore' : 'Maximize'}
        title={isExpanded ? 'Restore' : 'Maximize'}
      >
        {isExpanded ? (
          <svg viewBox="0 0 12 12" fill="currentColor" aria-hidden="true" focusable="false">
            <path d="M6.5 5.5H9.6L6.5 2.4V5.5Z" />
            <path d="M5.5 6.5H2.4L5.5 9.6V6.5Z" />
          </svg>
        ) : (
          <svg viewBox="0 0 12 12" fill="currentColor" aria-hidden="true" focusable="false">
            <path d="M5.6 2.9H9.1V6.4L5.6 2.9Z" />
            <path d="M2.9 5.6V9.1H6.4L2.9 5.6Z" />
          </svg>
        )}
      </button>
    </div>
  );
};

export default WindowTrafficLights;
