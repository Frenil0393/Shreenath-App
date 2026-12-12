const { contextBridge, ipcRenderer } = require('electron');

let runtime = null;
try {
  runtime = ipcRenderer.sendSync('app:get-runtime-config');
} catch {
  runtime = null;
}

const OPENWA_API_KEY =
  runtime?.openwaConfig?.apiKey ||
  process.env.OPENWA_API_KEY ||
  '';

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  systemInfo: runtime?.systemInfo || {
    platform: process.platform,
    arch: 'x64',
    osRelease: '',
    electronVersion: '',
    isWin7: false,
    supportsLocalOpenWA: true,
    customWindowControls: false,
  },
  windowControls: runtime?.systemInfo?.customWindowControls
    ? {
        enabled: true,
        minimize: () => ipcRenderer.send('window:minimize'),
        toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
        close: () => ipcRenderer.send('window:close'),
        getState: () => ipcRenderer.invoke('window:get-state'),
        onStateChange: (callback) => {
          const handler = (_event, state) => callback(state);
          ipcRenderer.on('window:state-changed', handler);
          return () => ipcRenderer.removeListener('window:state-changed', handler);
        },
      }
    : undefined,
  saveShreenathFiles: (payload) => ipcRenderer.invoke('shreenath-save-files', payload),
  promptSavePdf: (fileName, data) => ipcRenderer.invoke('pdf:prompt-save', { fileName, data }),
  pdfIntake: {
    selectFolder: () => ipcRenderer.invoke('pdf-intake:select-folder'),
    selectFile: (defaultPath) => ipcRenderer.invoke('pdf-intake:select-file', defaultPath),
    checkFile: (fullPath) => ipcRenderer.invoke('pdf-intake:check-file', fullPath),
    openFile: (fullPath) => ipcRenderer.invoke('pdf-intake:open-file', fullPath),
    showInFolder: (fullPath) => ipcRenderer.invoke('pdf-intake:show-in-folder', fullPath),
    listFolder: (folderPath) => ipcRenderer.invoke('pdf-intake:list-folder', folderPath),
    readFile: (fullPath) => ipcRenderer.invoke('pdf-intake:read-file', fullPath),
    scanFolder: (folderPath) => ipcRenderer.invoke('pdf-intake:scan-folder', folderPath),
    startWatcher: (folderPath) => ipcRenderer.invoke('pdf-intake:start-watcher', folderPath),
    stopWatcher: () => ipcRenderer.invoke('pdf-intake:stop-watcher'),
    onNewFile: (callback) => {
      const handler = (_event, data) => callback(data);
      ipcRenderer.on('pdf-intake:new-file', handler);
      return () => ipcRenderer.removeListener('pdf-intake:new-file', handler);
    },
  },
  backup: {
    saveDaily: (json, options) => ipcRenderer.invoke('backup:save-daily', { json, ...(options || {}) }),
    getAutoFolder: () => ipcRenderer.invoke('backup:get-auto-folder'),
    getAutoConfig: () => ipcRenderer.invoke('backup:get-auto-config'),
    setAutoConfig: (partial) => ipcRenderer.invoke('backup:set-auto-config', partial),
    selectAutoFolder: () => ipcRenderer.invoke('backup:select-auto-folder'),
    promptSaveManual: (json) => ipcRenderer.invoke('backup:prompt-save-manual', { json }),
    promptRestore: () => ipcRenderer.invoke('backup:prompt-restore'),
  },
  background: {
    getSettings: () => ipcRenderer.invoke('background:get-settings'),
    setSettings: (partial) => ipcRenderer.invoke('background:set-settings', partial),
    onSettingsChanged: (callback) => {
      const handler = (_event, settings) => callback(settings);
      ipcRenderer.on('background:settings-changed', handler);
      return () => ipcRenderer.removeListener('background:settings-changed', handler);
    },
  },
  openwaConfig: {
    apiKey: OPENWA_API_KEY,
    serverUrl: runtime?.openwaConfig?.serverUrl || 'http://localhost:2785',
    sessionId: runtime?.openwaConfig?.sessionId || 'default',
  },
  checkGithubRelease: (payload) => ipcRenderer.invoke('app:check-github-release', payload),
  saveAndLaunchInstaller: (payload) => ipcRenderer.invoke('app:install-update', payload),
  downloadAndInstallUpdate: (payload) => ipcRenderer.invoke('app:download-install-update', payload),
  cancelUpdateDownload: () => ipcRenderer.invoke('app:cancel-update-download'),
  onUpdateProgress: (callback) => {
    const handler = (_event, progress) => callback(progress);
    ipcRenderer.on('app:update-progress', handler);
    return () => ipcRenderer.removeListener('app:update-progress', handler);
  },
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  setThemeMode: (payload) => ipcRenderer.send('app:set-theme-mode', payload),
  quitApp: () => ipcRenderer.invoke('app:quit'),
});
