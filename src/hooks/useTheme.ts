import { useEffect, useMemo, useState } from 'react';
import { useLocalStorage } from './useLocalStorage';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Capacitor } from '@capacitor/core';

export function useTheme() {
  const [theme, setTheme] = useLocalStorage<'light' | 'dark' | 'system'>('theme', 'system');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return 'light';
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  const prefersDarkQuery = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return null;
    }
    return window.matchMedia('(prefers-color-scheme: dark)');
  }, []);

  useEffect(() => {
    const root = window.document.documentElement;
  const pendingTimeouts: number[] = []; // Track retries to cancel on cleanup
    const notifyAndroid = (mode: 'light' | 'dark', attempt = 0) => {
      const bridge = (window as any)?.AndroidThemeBridge as { setTheme?: (value: string) => void } | undefined;
      const setter = bridge?.setTheme;
      if (typeof setter === 'function') {
        try {
          setter(mode);
          if (pendingTimeouts.length) {
            pendingTimeouts.forEach(timeoutId => window.clearTimeout(timeoutId));
            pendingTimeouts.length = 0;
          }
        } catch {
          if (attempt < 20) {
            const timeout = attempt < 6 ? 120 : attempt < 12 ? 180 : 260;
            const timeoutId = window.setTimeout(() => notifyAndroid(mode, attempt + 1), timeout);
            pendingTimeouts.push(timeoutId);
          }
        }
        return;
      }
      if (attempt < 20) {
        const timeout = attempt < 6 ? 120 : attempt < 12 ? 180 : 260;
        const timeoutId = window.setTimeout(() => notifyAndroid(mode, attempt + 1), timeout);
        pendingTimeouts.push(timeoutId);
      }
    };

    const computeResolvedTheme = () => {
      if (theme === 'system') {
        const prefersDark = prefersDarkQuery?.matches ?? false;
        return prefersDark ? 'dark' : 'light';
      }
      return theme;
    };

    const applyTheme = (mode: 'light' | 'dark') => {
      root.classList.remove('light', 'dark');
      root.classList.add(mode);
      root.dataset.colorsMode = mode;
      const faviconEl = document.getElementById('dynamic-favicon');
      if (faviconEl) {
        faviconEl.setAttribute('href', mode === 'dark' ? './favicon-dark.png' : './favicon-light.png');
      }
      try {
        window.electronAPI?.setThemeMode?.({ theme, resolvedTheme: mode });
      } catch {
        // Ignore when running outside Electron
      }
      notifyAndroid(mode);

      // Directly update Capacitor StatusBar text/icon appearance:
      // Style.Dark: light/white text on dark backgrounds
      // Style.Light: dark/black text on light backgrounds
      try {
        if (Capacitor.isPluginAvailable('StatusBar')) {
          StatusBar.setStyle({
            style: mode === 'dark' ? Style.Dark : Style.Light,
          }).catch(() => {});
        }
      } catch {
        // Ignore if running on web without Capacitor
      }
    };

    const nextResolved = computeResolvedTheme();
    setResolvedTheme(nextResolved);
    applyTheme(nextResolved);

    if (theme !== 'system' || !prefersDarkQuery) {
      return () => {
        pendingTimeouts.forEach(timeoutId => window.clearTimeout(timeoutId));
      };
    }

    const handleChange = (event: MediaQueryListEvent) => {
      const mode = event.matches ? 'dark' : 'light';
      setResolvedTheme(mode);
      applyTheme(mode);
    };

    prefersDarkQuery.addEventListener('change', handleChange);
    return () => {
      prefersDarkQuery.removeEventListener('change', handleChange);
      pendingTimeouts.forEach(timeoutId => window.clearTimeout(timeoutId));
    };
  }, [theme, prefersDarkQuery]);

  return { theme, setTheme, resolvedTheme };
}
