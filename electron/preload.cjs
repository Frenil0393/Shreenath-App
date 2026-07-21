const { contextBridge, ipcRenderer } = require('electron');

// API key is read from environment (set by main process) or falls back to the compiled default
const OPENWA_API_KEY = process.env.OPENWA_API_KEY || (process.env.OPENWA_API_KEY || '');

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  saveShreenathFiles: payload => ipcRenderer.invoke('shreenath-save-files', payload),
  openwaConfig: {
    apiKey: OPENWA_API_KEY,
    serverUrl: 'http://localhost:2785',
    sessionId: 'default',
  },
});
