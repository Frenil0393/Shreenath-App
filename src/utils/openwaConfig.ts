export const DEFAULT_OPENWA_SERVER_URL = 'http://localhost:2785';

export interface OpenWAConfigSnapshot {
  apiKey: string;
  serverUrl: string;
  sessionId: string;
}

const DEFAULT_OPENWA_CONFIG: OpenWAConfigSnapshot = {
  apiKey: '',
  serverUrl: DEFAULT_OPENWA_SERVER_URL,
  sessionId: 'default',
};

export const getElectronOpenWAConfig = (): OpenWAConfigSnapshot => {
  if (typeof window === 'undefined') {
    return DEFAULT_OPENWA_CONFIG;
  }

  return (window as any).electronAPI?.openwaConfig ?? DEFAULT_OPENWA_CONFIG;
};