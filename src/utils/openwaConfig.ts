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
