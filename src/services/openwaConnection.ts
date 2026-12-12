import { isLocalOpenWAUrl, resolveDesktopOpenWAApiKey, resolveDesktopOpenWAServerUrl } from '../utils/openwaConfig';

export interface OpenWAConnectionConfig {
  url?: string;
  apiKey?: string;
  sessionId?: string;
  autoStart?: boolean;
}

export interface OpenWASession {
  id: string;
  name?: string;
  status: string;
  lastError?: string | null;
}

const lastStartAttempt = new Map<string, number>();

export async function startOpenWASession(config: OpenWAConnectionConfig, sessionId: string): Promise<void> {
  const last = lastStartAttempt.get(sessionId) || 0;
  if (Date.now() - last < 15000) return;
  lastStartAttempt.set(sessionId, Date.now());

  try {
    await openWARequest(config, `/sessions/${encodeURIComponent(sessionId)}/start`, { method: 'POST' });
  } catch (error) {
    console.warn(`[OpenWA] Failed to start session ${sessionId}:`, error);
  }
}

export async function createAndStartOpenWASession(config: OpenWAConnectionConfig, sessionName = 'default'): Promise<void> {
  const last = lastStartAttempt.get(sessionName) || 0;
  if (Date.now() - last < 15000) return;
  lastStartAttempt.set(sessionName, Date.now());

  try {
    const { response, data } = await openWARequest<OpenWASession>(config, '/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: sessionName }),
    });
    let sessionId = (data as OpenWASession)?.id;
    if (response.status === 409) {
      // Session already exists — query session list to recover its ID and start it
      const { response: listRes, data: listData } = await openWARequest<OpenWASession[] | { value: OpenWASession[] }>(
        config,
        '/sessions',
      );
      if (listRes.ok) {
        const list = Array.isArray(listData) ? listData : listData?.value;
        const existing = list?.find((s) => s.name === sessionName || s.id === sessionName);
        if (existing?.id) sessionId = existing.id;
      }
    }
    if (sessionId) {
      await openWARequest(config, `/sessions/${encodeURIComponent(sessionId)}/start`, { method: 'POST' });
    }
  } catch (error) {
    console.warn(`[OpenWA] Failed to create and start session ${sessionName}:`, error);
  }
}

export async function getOpenWAQRCode(config: OpenWAConnectionConfig, sessionId: string): Promise<string | null> {
  try {
    const { response, data } = await openWARequest<{ qr?: string; qrCode?: string }>(
      config,
      `/sessions/${encodeURIComponent(sessionId)}/qr`,
    );
    if (!response.ok) return null;
    return data?.qr || data?.qrCode || null;
  } catch {
    return null;
  }
}

export function openWAEndpoint(config: OpenWAConnectionConfig, path: string) {
  const base = resolveDesktopOpenWAServerUrl(config.url);
  const address = new URL(base);
  const local = ['localhost', '127.0.0.1', '[::1]'];
  // Keep the local key on the dev server and avoid cross-origin browser requests.
  if (
    import.meta.env.DEV &&
    local.includes(address.hostname) &&
    address.port === '2785' &&
    local.includes(window.location.hostname) &&
    !address.pathname.replace(/\//g, '')
  ) {
    return '/__openwa/api' + path;
  }
  return base + '/api' + path;
}

export async function openWARequest<T>(
  config: OpenWAConnectionConfig,
  path: string,
  init: RequestInit = {},
  timeout = 20000,
): Promise<{ response: Response; data: T }> {
  const headers = new Headers(init.headers);
  const resolvedBase = resolveDesktopOpenWAServerUrl(config.url);
  const key = resolveDesktopOpenWAApiKey(config.apiKey, resolvedBase);
  const endpoint = openWAEndpoint({ ...config, url: resolvedBase }, path);
  if (key && !endpoint.startsWith('/__openwa/')) headers.set('X-API-Key', key);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(endpoint, { ...init, headers, signal: controller.signal, cache: 'no-store' });
    // Keep the deadline active until the response body finishes too.
    const data = await response.json().catch((error) => {
      if (controller.signal.aborted) throw error;
      return null;
    });
    return { response, data };
  } finally {
    clearTimeout(timer);
  }
}

export function openWAError(response: Response, data: unknown): string {
  if (response.status === 401 || response.status === 403)
    return 'OpenWA authentication failed. Check the API key for this server.';
  const body = data as { message?: string | string[]; error?: string } | null;
  const message = body?.message || body?.error;
  return (
    (Array.isArray(message) ? message.join(', ') : typeof message === 'string' ? message : '') ||
    `OpenWA returned ${response.status}. Check the connection and session.`
  );
}

export const sessionReady = (session: OpenWASession) =>
  ['ready', 'connected', 'online'].includes(session.status?.toLowerCase());

export function selectOpenWASession(sessions: OpenWASession[], configuredId = 'default') {
  const id = configuredId.trim() || 'default';
  if (id === 'default') return sessions.find(sessionReady) || sessions[0];
  return sessions.find((session) => session.id === id) || sessions.find((session) => session.name === id);
}

export interface OpenWAConnectionResult {
  session: OpenWASession | undefined;
  ready: boolean;
  message: string;
}

const CONNECTION_CACHE_TTL_MS = 2500;
const openwaConnectionCache = new Map<string, { expiresAt: number; value: OpenWAConnectionResult }>();
const openwaConnectionInFlight = new Map<string, Promise<OpenWAConnectionResult>>();

function connectionCacheKey(config: OpenWAConnectionConfig): string {
  const url = resolveDesktopOpenWAServerUrl(config.url);
  const sessionId = (config.sessionId || 'default').trim() || 'default';
  return `${url}::${sessionId}::${config.autoStart !== false ? '1' : '0'}`;
}

export async function getOpenWAConnection(
  config: OpenWAConnectionConfig,
  timeout = 8000,
  forceRefresh = false,
): Promise<OpenWAConnectionResult> {
  const cacheKey = connectionCacheKey(config);
  const now = Date.now();
  if (!forceRefresh) {
    const cached = openwaConnectionCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    const existingFlight = openwaConnectionInFlight.get(cacheKey);
    if (existingFlight) {
      return existingFlight;
    }
  }

  const run = (async (): Promise<OpenWAConnectionResult> => {
    const { response, data } = await openWARequest<OpenWASession[] | { value: OpenWASession[] }>(
      config,
      '/sessions',
      {},
      timeout,
    );
    if (!response.ok) throw new Error(openWAError(response, data));
    const sessions = Array.isArray(data) ? data : data?.value;
    if (!Array.isArray(sessions)) throw new Error('OpenWA returned an invalid session list.');
    let session = selectOpenWASession(sessions, config.sessionId);
    // A recreated local session gets a new UUID/name. Recover only when there is
    // exactly one account on this PC; never choose between accounts or remote servers.
    if (!session && sessions.length === 1 && sessionReady(sessions[0])) {
      if (isLocalOpenWAUrl(resolveDesktopOpenWAServerUrl(config.url))) session = sessions[0];
    }

    const shouldAutoStart = config.autoStart !== false;
    if (sessions.length === 0 && shouldAutoStart) {
      const targetName = config.sessionId && config.sessionId !== 'default' ? config.sessionId : 'default';
      void createAndStartOpenWASession(config, targetName);
    } else if (session && shouldAutoStart) {
      const st = session.status?.toLowerCase();
      const loggedOut = (session.lastError || '').toUpperCase().includes('LOGOUT');
      if (st === 'created' || st === 'disconnected' || st === 'stopped' || (st === 'failed' && !loggedOut)) {
        void startOpenWASession(config, session.id);
      }
    }

    const ready = !!session && sessionReady(session);
    const waitingForQr = session?.status?.toLowerCase() === 'qr_ready';
    const isInitializing = session?.status?.toLowerCase() === 'initializing';
    const message = ready && session
      ? `WhatsApp connected · ${session.name || session.id}`
      : waitingForQr
        ? 'Scan the QR code in OpenWA → Sessions to connect WhatsApp.'
        : isInitializing
          ? 'WhatsApp session is starting…'
          : session
            ? session.lastError || `WhatsApp session is ${session.status}. Reconnect it in OpenWA.`
            : config.sessionId && config.sessionId !== 'default'
              ? 'The configured WhatsApp session was not found. Check its ID or name.'
              : 'Starting WhatsApp session…';
    const result = { session, ready, message };
    openwaConnectionCache.set(cacheKey, { expiresAt: Date.now() + CONNECTION_CACHE_TTL_MS, value: result });
    return result;
  })();

  openwaConnectionInFlight.set(cacheKey, run);
  try {
    return await run;
  } finally {
    if (openwaConnectionInFlight.get(cacheKey) === run) {
      openwaConnectionInFlight.delete(cacheKey);
    }
  }
}
