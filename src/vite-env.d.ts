/// <reference types="vite/client" />

type ElectronOpenWAConfig = {
	apiKey: string;
	serverUrl: string;
	sessionId: string;
};

declare global {
	interface Window {
		electronAPI?: {
			platform?: string;
			saveShreenathFiles?: (payload: unknown) => Promise<unknown>;
			openwaConfig?: ElectronOpenWAConfig;
		};
	}
}
