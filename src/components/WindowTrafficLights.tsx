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
        <svg
          viewBox="0 0 8 8"
          fill="none"
          stroke="currentColor"
          shapeRendering="geometricPrecision"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M2 2L6 6M6 2L2 6" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
      </button>
      <button
        type="button"
        className="window-traffic-light window-traffic-minimize"
        onClick={() => controls.minimize()}
        aria-label="Minimize"
        title="Minimize"
      >
        <svg
          viewBox="0 0 8 8"
          fill="none"
          stroke="currentColor"
          shapeRendering="geometricPrecision"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M1.5 4H6.5" strokeWidth="1.2" strokeLinecap="round" />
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
          <svg
            viewBox="0 0 8 8"
            fill="currentColor"
            shapeRendering="geometricPrecision"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M4.4 3.6H6.9L4.4 1.1V3.6Z" />
            <path d="M3.6 4.4H1.1L3.6 6.9V4.4Z" />
          </svg>
        ) : (
          <svg
            viewBox="0 0 8 8"
            fill="currentColor"
            shapeRendering="geometricPrecision"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M2.75 1.15H6.85V5.25L2.75 1.15Z" />
            <path d="M1.15 2.75V6.85H5.25L1.15 2.75Z" />
          </svg>
        )}
      </button>
    </div>
  );
};

export default WindowTrafficLights;
