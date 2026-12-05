export const DEFAULT_OPENWA_SERVER_URL = 'http://localhost:2785';
export const DEFAULT_DEV_OPENWA_API_KEY =
  (import.meta as any).env?.VITE_OPENWA_API_KEY || '';

export interface OpenWAConfigSnapshot {
  apiKey: string;
  serverUrl: string;
  sessionId: string;
}

export interface ElectronSystemInfo {
  platform: string;
  arch: string;
  osRelease: string;
  electronVersion: string;
  isWin7: boolean;
  supportsLocalOpenWA: boolean;
}

const DEFAULT_OPENWA_CONFIG: OpenWAConfigSnapshot = {
  apiKey: DEFAULT_DEV_OPENWA_API_KEY,
  serverUrl: DEFAULT_OPENWA_SERVER_URL,
  sessionId: 'default',
};

const DEFAULT_SYSTEM_INFO: ElectronSystemInfo = {
  platform: 'unknown',
  arch: 'x64',
  osRelease: '',
  electronVersion: '',
  isWin7: false,
  supportsLocalOpenWA: true,
};

export const getElectronOpenWAConfig = (): OpenWAConfigSnapshot => {
  if (typeof window === 'undefined') {
    return DEFAULT_OPENWA_CONFIG;
  }

  const electronConfig = (window as any).electronAPI?.openwaConfig;
  return {
    apiKey: electronConfig?.apiKey || DEFAULT_DEV_OPENWA_API_KEY,
    serverUrl: electronConfig?.serverUrl || DEFAULT_OPENWA_SERVER_URL,
    sessionId: electronConfig?.sessionId || 'default',
  };
};

const LOCAL_OPENWA_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export function isLocalOpenWAUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return LOCAL_OPENWA_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Resolves the effective OpenWA base URL, ensuring desktop Electron always tracks
 * the active local OpenWA listener port even if a fallback port (2786+) was allocated.
 */
export function resolveDesktopOpenWAServerUrl(configuredUrl?: string): string {
  const cleaned = (configuredUrl || '').trim().replace(/\/+$/, '');
  const desktopConfig = getElectronOpenWAConfig();
  const runtimeUrl = desktopConfig.serverUrl.replace(/\/+$/, '') || DEFAULT_OPENWA_SERVER_URL;
  const hasElectronRuntime = typeof window !== 'undefined' && Boolean((window as any).electronAPI);

  if (!cleaned || cleaned.includes('railway.app') || cleaned.includes('localhost:8080')) {
    return runtimeUrl;
  }

  if (hasElectronRuntime && isLocalOpenWAUrl(cleaned)) {
    return runtimeUrl;
  }

  return cleaned;
}

/**
 * Resolves the API key for OpenWA calls, preferring Electron's live local key over
 * potentially stale cloud-synced settings when targeting the local OpenWA server.
 */
export function resolveDesktopOpenWAApiKey(configuredKey?: string, resolvedServerUrl?: string): string {
  const trimmed = (configuredKey || '').trim();
  const desktopKey = getElectronOpenWAConfig().apiKey;
  if (isLocalOpenWAUrl(resolvedServerUrl) && desktopKey) {
    return desktopKey;
  }
  return trimmed || desktopKey || '';
}

export const getElectronSystemInfo = (): ElectronSystemInfo => {
  if (typeof window === 'undefined') {
    return DEFAULT_SYSTEM_INFO;
  }
  const sys = (window as any).electronAPI?.systemInfo;
  if (!sys) {
    return DEFAULT_SYSTEM_INFO;
  }
  return {
    platform: String(sys.platform || 'win32'),
    arch: String(sys.arch || 'x64'),
    osRelease: String(sys.osRelease || ''),
    electronVersion: String(sys.electronVersion || ''),
    isWin7: Boolean(sys.isWin7),
    supportsLocalOpenWA: sys.supportsLocalOpenWA !== false,
  };
};
