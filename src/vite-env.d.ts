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

type ElectronAutoBackupConfig = {
	folderPath: string;
	effectiveFolder: string;
	defaultFolder: string;
	hour: number;
	minute: number;
	retentionDays: number;
	canceled?: boolean;
};

type ElectronPdfMeta = {
	name: string;
	fullPath: string;
	size: number;
	mtimeMs: number;
};

type ElectronPdfFile = ElectronPdfMeta & {
	buffer: ArrayBuffer;
};

interface Window {
	electronAPI?: {
		platform?: string;
		systemInfo?: {
			platform: string;
			arch: string;
			osRelease: string;
			electronVersion: string;
			isWin7: boolean;
			supportsLocalOpenWA: boolean;
			customWindowControls?: boolean;
		};
		windowControls?: {
			enabled: boolean;
			minimize: () => void;
			toggleMaximize: () => void;
			close: () => void;
			getState: () => Promise<{ maximized: boolean; fullScreen: boolean; focused: boolean }>;
			onStateChange: (
				callback: (state: { maximized: boolean; fullScreen: boolean; focused: boolean }) => void,
			) => () => void;
		};
		saveShreenathFiles?: (payload: unknown) => Promise<unknown>;
		promptSavePdf?: (fileName: string, data: number[]) => Promise<{ success?: boolean; filePath?: string; fileName?: string; targetFolder?: string; canceled?: boolean }>;
		openwaConfig?: ElectronOpenWAConfig;
		pdfIntake?: {
			selectFolder: () => Promise<string | null>;
			selectFile?: (defaultPath?: string) => Promise<ElectronPdfMeta | null>;
			checkFile?: (fullPath: string) => Promise<{
				exists: boolean;
				name?: string;
				fullPath?: string;
				size?: number;
				mtimeMs?: number;
			}>;
			openFile?: (fullPath: string) => Promise<{ success: boolean; error?: string }>;
			showInFolder?: (fullPath: string) => Promise<{ success: boolean; error?: string }>;
			listFolder?: (folderPath: string) => Promise<ElectronPdfMeta[]>;
			readFile?: (fullPath: string) => Promise<ElectronPdfFile | null>;
			scanFolder: (folderPath: string) => Promise<ElectronPdfFile[]>;
			startWatcher: (folderPath: string) => Promise<boolean>;
			stopWatcher: () => Promise<boolean>;
			onNewFile: (callback: (file: ElectronPdfFile) => void) => () => void;
		};
		backup?: {
			saveDaily: (
				json: string,
				options?: { folderPath?: string; hour?: number; minute?: number; retentionDays?: number },
			) => Promise<ElectronBackupResult>;
			getAutoFolder: () => Promise<string>;
			getAutoConfig: () => Promise<ElectronAutoBackupConfig>;
			setAutoConfig: (partial: {
				folderPath?: string;
				hour?: number;
				minute?: number;
				retentionDays?: number;
			}) => Promise<ElectronAutoBackupConfig>;
			selectAutoFolder: () => Promise<{ canceled?: boolean; folderPath?: string }>;
			promptSaveManual: (json: string) => Promise<ElectronBackupResult>;
			promptRestore: () => Promise<ElectronBackupResult>;
		};
		background?: {
			getSettings: () => Promise<{ openAtLogin: boolean; runInBackground: boolean; isPackaged: boolean }>;
			setSettings: (partial: { openAtLogin?: boolean; runInBackground?: boolean }) => Promise<{ openAtLogin: boolean; runInBackground: boolean; isPackaged: boolean }>;
			onSettingsChanged?: (callback: (settings: { openAtLogin: boolean; runInBackground: boolean; isPackaged: boolean }) => void) => () => void;
		};
		checkGithubRelease?: (payload: { owner: string; repo: string }) => Promise<{
			success: boolean;
			status?: number;
			release?: unknown;
			error?: string;
		}>;
		saveAndLaunchInstaller?: (payload: { fileName: string; buffer: ArrayBuffer }) => Promise<{ success: boolean; error?: string }>;
		downloadAndInstallUpdate?: (payload: { url: string; fileName: string }) => Promise<{ success: boolean; aborted?: boolean; filePath?: string; error?: string }>;
		cancelUpdateDownload?: () => Promise<{ success: boolean }>;
		onUpdateProgress?: (callback: (progress: { receivedBytes: number; totalBytes: number; percent: number }) => void) => () => void;
		openExternal?: (url: string) => Promise<{ success: boolean; error?: string }>;
		setThemeMode?: (payload: { theme: 'light' | 'dark' | 'system'; resolvedTheme: 'light' | 'dark' }) => void;
		quitApp?: () => Promise<void>;
	};
}

declare const __APP_VERSION__: string;
