import { Capacitor } from '@capacitor/core';

// Native mobile and compact browser layouts use WhatsApp links, never OpenWA.
// Check again at send time so a responsive layout change cannot use stale state.
export function supportsOpenWA() {
  if (Capacitor.isNativePlatform() || typeof window === 'undefined') return false;
  const mobileBrowser = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  return !mobileBrowser && window.matchMedia('(min-width: 1024px)').matches;
}
