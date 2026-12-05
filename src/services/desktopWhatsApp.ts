import type { SentReminderEntry, Settings } from '../types';
import { getOpenWAConnection } from './openwaConnection';
import { sendAutomatedWhatsApp } from './whatsappAutomate';
import { enqueueOpenWASend, isOpenWASafeDelayEnabled } from './reminderQueue';
import { resolveDesktopOpenWAApiKey, resolveDesktopOpenWAServerUrl } from '../utils/openwaConfig';
import { supportsOpenWA } from '../utils/platformCapabilities';
import { openWhatsAppLink, openWhatsAppWeb } from '../utils/whatsapp';

export type DesktopWhatsAppPhase = 'checking' | 'waiting_delay' | 'sending';

export interface DesktopWhatsAppResult {
  transport: 'openwa' | 'web' | 'link';
  deliveryStatus: NonNullable<SentReminderEntry['deliveryStatus']>;
  deliveryError?: string;
  deliveryUncertain?: boolean;
}

/**
 * Checks whether an OpenWA session on desktop is currently authenticated and ready.
 * Uses `autoStart: false` so offline checks fail fast and allow WhatsApp Web fallback.
 */
export async function checkDesktopOpenWAReady(settings?: Partial<Settings>, timeout = 2500): Promise<{
  enabled: boolean;
  ready: boolean;
  message: string;
  serverUrl: string;
  apiKey: string;
  sessionId: string;
  mock: boolean;
}> {
  const serverUrl = resolveDesktopOpenWAServerUrl(settings?.whatsappAutomateUrl);
  const apiKey = resolveDesktopOpenWAApiKey(settings?.whatsappAutomateApiKey, serverUrl);
  const sessionId = settings?.whatsappAutomateSessionId?.trim() || 'default';
  const mock = settings?.mockWhatsAppAutomate ?? false;

  if (!supportsOpenWA()) {
    return { enabled: false, ready: false, message: '', serverUrl, apiKey, sessionId, mock };
  }

  const isElectron = typeof window !== 'undefined' && Boolean((window as any).electronAPI);
  const rawUrl = (settings?.whatsappAutomateUrl || '').trim();
  const enabled = isElectron || Boolean(rawUrl) || Boolean(serverUrl);
  if (!enabled) {
    return { enabled: false, ready: false, message: 'OpenWA unavailable', serverUrl, apiKey, sessionId, mock };
  }
  if (mock) {
    return { enabled: true, ready: true, message: 'Mock connection enabled.', serverUrl, apiKey, sessionId, mock };
  }

  try {
    const connection = await getOpenWAConnection({ url: serverUrl, apiKey, sessionId, autoStart: false }, timeout);
    return {
      enabled: true,
      ready: Boolean(connection.ready && connection.session),
      message: connection.message,
      serverUrl,
      apiKey,
      sessionId: connection.session?.id || sessionId,
      mock,
    };
  } catch (error) {
    return {
      enabled: true,
      ready: false,
      message: error instanceof Error ? error.message : 'OpenWA is not connected.',
      serverUrl,
      apiKey,
      sessionId,
      mock,
    };
  }
}

/**
 * Unified desktop WhatsApp sender for Instant Message, Client Records, and Notifications.
 * Sends via OpenWA if connected (instantly when `immediate` is true, or through the randomized
 * anti-ban queue otherwise), and opens WhatsApp Web (`https://wa.me/...`) when disconnected.
 */
export async function sendDesktopWhatsApp({
  phoneWithCode,
  message,
  settings,
  immediate = false,
  onPhase,
}: {
  phoneWithCode: string;
  message: string;
  settings?: Partial<Settings>;
  immediate?: boolean;
  onPhase?: (phase: DesktopWhatsAppPhase, delayMs?: number) => void;
}): Promise<DesktopWhatsAppResult> {
  if (!supportsOpenWA()) {
    openWhatsAppLink(phoneWithCode, message);
    return { transport: 'link', deliveryStatus: 'opened' };
  }

  onPhase?.('checking');
  const status = await checkDesktopOpenWAReady(settings);
  if (!status.enabled || !status.ready) {
    openWhatsAppWeb(phoneWithCode, message);
    return { transport: 'web', deliveryStatus: 'opened' };
  }

  const sendDirect = async () => {
    onPhase?.('sending');
    return sendAutomatedWhatsApp(phoneWithCode, message, {
      enabled: true,
      url: status.serverUrl,
      apiKey: status.apiKey,
      sessionId: status.sessionId,
      verifiedSessionId: status.mock ? undefined : status.sessionId,
      mock: status.mock,
      skipTyping: immediate || !isOpenWASafeDelayEnabled(settings),
    });
  };

  let sendOutcome:
    | { fallbackWeb: true }
    | { fallbackWeb: false; result: Awaited<ReturnType<typeof sendAutomatedWhatsApp>> };

  if (immediate) {
    const result = await sendDirect();
    sendOutcome = { fallbackWeb: false, result };
  } else {
    const safeDelay = isOpenWASafeDelayEnabled(settings);
    sendOutcome = await enqueueOpenWASend({
      safeDelay,
      onWait: (delayMs) => onPhase?.('waiting_delay', delayMs),
      task: async () => {
        if (!status.mock) {
          const latest = await checkDesktopOpenWAReady(settings);
          if (!latest.ready) {
            return { fallbackWeb: true as const };
          }
        }
        const result = await sendDirect();
        return { fallbackWeb: false as const, result };
      },
    });
  }

  if (sendOutcome.fallbackWeb) {
    openWhatsAppWeb(phoneWithCode, message);
    return { transport: 'web', deliveryStatus: 'opened' };
  }

  const { result } = sendOutcome;
  if (result.success) {
    return { transport: 'openwa', deliveryStatus: 'success' };
  }
  if (result.status === 'failed_no_whatsapp') {
    return {
      transport: 'openwa',
      deliveryStatus: 'failed_no_whatsapp',
      deliveryError: result.error || 'No WhatsApp account. Call this client.',
    };
  }
  if (result.deliveryUncertain) {
    return {
      transport: 'openwa',
      deliveryStatus: 'failed_error',
      deliveryUncertain: true,
      deliveryError: result.error,
    };
  }

  openWhatsAppWeb(phoneWithCode, message);
  return { transport: 'web', deliveryStatus: 'opened' };
}
