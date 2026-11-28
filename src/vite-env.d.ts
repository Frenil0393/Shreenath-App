/// <reference types="vite/client" />

type ElectronOpenWAConfig = {
	apiKey: string;
	serverUrl: string;
	sessionId: string;
};

type ElectronBackupResult = {
	success: boolean;
	folder?: string;
	filePath?: string;
	fileName?: string;
	deletedCount?: number;
	json?: string;
	canceled?: boolean;
};

interface Window {
	electronAPI?: {
		platform?: string;
		saveShreenathFiles?: (payload: unknown) => Promise<unknown>;
		promptSavePdf?: (fileName: string, data: number[]) => Promise<{ success?: boolean; filePath?: string; fileName?: string; targetFolder?: string; canceled?: boolean }>;
		openwaConfig?: ElectronOpenWAConfig;
		pdfIntake?: {
			selectFolder: () => Promise<string | null>;
			scanFolder: (folderPath: string) => Promise<{ name: string; fullPath: string; buffer: ArrayBuffer }[]>;
			startWatcher: (folderPath: string) => Promise<boolean>;
			stopWatcher: () => Promise<boolean>;
			onNewFile: (callback: (file: { name: string; fullPath: string; buffer: ArrayBuffer }) => void) => () => void;
		};
		backup?: {
			saveDaily: (json: string) => Promise<ElectronBackupResult>;
			getAutoFolder: () => Promise<string>;
			promptSaveManual: (json: string) => Promise<ElectronBackupResult>;
			promptRestore: () => Promise<ElectronBackupResult>;
		};
	};
}

declare const __APP_VERSION__: string;
