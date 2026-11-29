const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const isOpenWABrowserHost = process.argv.includes('--openwa-browser');
const { SecureConfig } = require('./secure-config.cjs');
const { DeviceAPIManager } = require('./device-api-manager.cjs');
const {
  getSystemRuntimeInfo,
  registerRuntimeIpc,
  registerUpdateIpc,
  configureWindowLinks,
  installDownloadedUpdate,
  resolveOpenWAKey,
  buildOpenWAEnv,
  isOpenWAHealthy,
  stopOpenWAServerGracefully,
  extractOpenWAArchiveAsync,
} = require('./openwa-lifecycle.cjs');

let config = null;
let deviceApiManager = null;
let OPENWA_API_KEY = '';
if (!isOpenWABrowserHost) {
  config = new SecureConfig();
  deviceApiManager = new DeviceAPIManager();
  OPENWA_API_KEY = resolveOpenWAKey(deviceApiManager);
  process.env.OPENWA_API_KEY = OPENWA_API_KEY;
  registerRuntimeIpc(ipcMain, { getApiKey: () => OPENWA_API_KEY });
  registerUpdateIpc(ipcMain, {
    app,
    shell,
    stopServer: () => stopLocalOpenWAServer(),
  });
}

const DESKTOP_EXPORT_ROOT = path.join('D:\\', 'Shreenath Files');
const DESKTOP_PDF_FOLDER = path.join(DESKTOP_EXPORT_ROOT, 'Pdf');
const DESKTOP_BACKUP_FOLDER = path.join(DESKTOP_EXPORT_ROOT, 'Backup');

// Automatic Documents/Shreenath Auto Backup Folder
function getDocumentsShreenathFolder() {
  try {
    const docPath = app.getPath('documents');
    return path.join(docPath, 'Shreenath Auto');
  } catch (err) {
    return path.join(process.env.USERPROFILE || 'C:\\', 'Documents', 'Shreenath Auto');
  }
}

let waServerProcess = null;
let waShuttingDown = false;

async function stopLocalOpenWAServer() {
  if (waShuttingDown) return;
  if (!waServerProcess) return;
  waShuttingDown = true;

  const proc = waServerProcess;
  waServerProcess = null;
  await stopOpenWAServerGracefully(proc, { port: 2785, apiKey: OPENWA_API_KEY });
}

function ensureDirectorySync(directoryPath) {
  if (!fs.existsSync(directoryPath)) {
    fs.mkdirSync(directoryPath, { recursive: true });
  }
}

/**
 * Retains only the most recent 7 days of backups in the folder, deleting older backups automatically.
 */
function pruneOldBackupsSync(folderPath, maxDays = 7) {
  try {
    if (!fs.existsSync(folderPath)) return 0;
    const entries = fs.readdirSync(folderPath, { withFileTypes: true });
    const backupFiles = [];
    const now = Date.now();
    const maxAgeMs = maxDays * 24 * 60 * 60 * 1000;

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
      const fullPath = path.join(folderPath, entry.name);
      try {
        const stat = fs.statSync(fullPath);
        const dateMatch = entry.name.match(/(\d{4}-\d{2}-\d{2})/);
        let fileTime = stat.mtimeMs;
        if (dateMatch) {
          const parsed = new Date(dateMatch[1]).getTime();
          if (!isNaN(parsed)) fileTime = parsed;
        }
        backupFiles.push({
          name: entry.name,
          fullPath,
          time: fileTime,
        });
      } catch (e) {}
    }

    backupFiles.sort((a, b) => b.time - a.time);

    let deletedCount = 0;
    for (let i = 0; i < backupFiles.length; i++) {
      const file = backupFiles[i];
      const age = now - file.time;
      if (i >= maxDays || age > maxAgeMs) {
        try {
          fs.unlinkSync(file.fullPath);
          deletedCount++;
        } catch (delErr) {
          console.warn('[Electron Backup Win7] Could not delete old backup file:', file.name, delErr);
        }
      }
    }
    return deletedCount;
  } catch (err) {
    console.error('[Electron Backup Win7] Error pruning old backups:', err);
    return 0;
  }
}

// ========== Daily Automatic & Manual Backup IPC Handlers ==========
ipcMain.handle('app:install-update', async (_event, { fileName, buffer }) =>
  installDownloadedUpdate({
    fileName,
    buffer,
    app,
    shell,
    stopServer: stopLocalOpenWAServer,
  }),
);

ipcMain.handle('app:quit', () => {
  app.quit();
});

ipcMain.handle('backup:save-daily', (_event, { json }) => {
  return new Promise((resolve, reject) => {
    try {
      const folder = getDocumentsShreenathFolder();
      ensureDirectorySync(folder);

      const now = new Date();
      const yyyy = now.getFullYear();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const dd = String(now.getDate()).padStart(2, '0');
      const todayStr = `${yyyy}-${mm}-${dd}`;
      const fileName = `shreenath-auto-backup-${todayStr}.json`;
      const filePath = path.join(folder, fileName);

      fs.writeFileSync(filePath, json, 'utf8');
      const deletedCount = pruneOldBackupsSync(folder, 7);

      resolve({
        success: true,
        folder,
        filePath,
        fileName,
        deletedCount,
      });
    } catch (err) {
      reject(err);
    }
  });
});

ipcMain.handle('backup:get-auto-folder', () => {
  const folder = getDocumentsShreenathFolder();
  ensureDirectorySync(folder);
  return folder;
});

ipcMain.handle('backup:prompt-save-manual', async (event, { json }) => {
  const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
  const folder = getDocumentsShreenathFolder();
  ensureDirectorySync(folder);

  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const defaultFileName = `shreenath-auto-backup-${yyyy}-${mm}-${dd}.json`;
  const defaultPath = path.join(folder, defaultFileName);

  const options = {
    title: 'Save Shreenath Auto Backup',
    defaultPath,
    filters: [
      { name: 'JSON Backup', extensions: ['json'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  };

  const result = win && !win.isDestroyed()
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options);

  if (result.canceled || !result.filePath) {
    return { canceled: true };
  }

  fs.writeFileSync(result.filePath, json, 'utf8');
  return {
    success: true,
    filePath: result.filePath,
    fileName: path.basename(result.filePath),
  };
});

ipcMain.handle('backup:prompt-restore', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
  const folder = getDocumentsShreenathFolder();
  ensureDirectorySync(folder);

  const options = {
    title: 'Select Shreenath Auto Backup to Restore',
    defaultPath: folder,
    filters: [
      { name: 'JSON Backup', extensions: ['json'] },
      { name: 'All Files', extensions: ['*'] },
    ],
    properties: ['openFile'],
  };

  const result = win && !win.isDestroyed()
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);

  if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
    return { canceled: true };
  }

  const filePath = result.filePaths[0];
  const json = fs.readFileSync(filePath, 'utf8');
  return {
    success: true,
    json,
    filePath,
    fileName: path.basename(filePath),
  };
});

ipcMain.handle('pdf:prompt-save', async (event, { fileName, data }) => {
  const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
  const defaultPath = path.join(app.getPath('downloads'), fileName);
  const options = {
    title: 'Save Client Records PDF',
    defaultPath,
    filters: [
      { name: 'PDF Document (*.pdf)', extensions: ['pdf'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  };

  const result = win && !win.isDestroyed()
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options);

  if (result.canceled || !result.filePath) {
    return { canceled: true };
  }

  const buffer = Buffer.from(data);
  fs.writeFileSync(result.filePath, buffer);
  return {
    success: true,
    filePath: result.filePath,
    fileName: path.basename(result.filePath),
    targetFolder: path.dirname(result.filePath),
  };
});

ipcMain.handle('shreenath-save-files', (_event, payload) => {
  return new Promise((resolve, reject) => {
    try {
      ensureDirectorySync(DESKTOP_PDF_FOLDER);
      if (payload?.backup) {
        ensureDirectorySync(DESKTOP_BACKUP_FOLDER);
      }

      const result = { targetFolder: DESKTOP_EXPORT_ROOT };

      if (payload?.pdf?.fileName && payload.pdf.data) {
        const pdfBuffer = Buffer.from(payload.pdf.data);
        const pdfPath = path.join(DESKTOP_PDF_FOLDER, payload.pdf.fileName);
        fs.writeFileSync(pdfPath, pdfBuffer);
        result.pdfPath = pdfPath;
      }

      if (payload?.backup?.fileName && payload.backup.data) {
        const backupBuffer = Buffer.from(payload.backup.data);
        const backupPath = path.join(DESKTOP_BACKUP_FOLDER, payload.backup.fileName);
        fs.writeFileSync(backupPath, backupBuffer);
        result.backupPath = backupPath;
      }

      resolve(result);
    } catch (err) {
      reject(err);
    }
  });
});

// ========== Automated PDF Intake & Folder Watcher IPC Handlers ==========
let pdfFolderWatcher = null;
let currentWatchedFolder = null;

ipcMain.handle('pdf-intake:select-folder', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
  const options = {
    title: 'Select Insurance Policy Folder',
    properties: ['openDirectory', 'createDirectory'],
  };
  const result = win && !win.isDestroyed()
    ? await dialog.showOpenDialog(win, options)
    : await dialog.showOpenDialog(options);
  if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
    return null;
  }
  return result.filePaths[0];
});

ipcMain.handle('pdf-intake:scan-folder', async (_event, folderPath) => {
  if (!folderPath || !fs.existsSync(folderPath)) return [];
  try {
    const fileNames = fs.readdirSync(folderPath);
    const pdfFiles = fileNames.filter(name => name.toLowerCase().endsWith('.pdf'));
    const results = [];
    for (const name of pdfFiles) {
      const fullPath = path.join(folderPath, name);
      try {
        const buffer = fs.readFileSync(fullPath);
        results.push({
          name,
          fullPath,
          buffer: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
        });
      } catch (err) {
        console.error('[Electron Win7] Failed to read PDF file:', name, err);
      }
    }
    return results;
  } catch (err) {
    console.error('[Electron Win7] Failed to scan folder:', folderPath, err);
    return [];
  }
});

ipcMain.handle('pdf-intake:start-watcher', async (event, folderPath) => {
  if (pdfFolderWatcher) {
    try {
      pdfFolderWatcher.close();
    } catch (e) {}
    pdfFolderWatcher = null;
  }
  if (!folderPath || !fs.existsSync(folderPath)) return false;
  currentWatchedFolder = folderPath;
  const win = BrowserWindow.fromWebContents(event.sender);

  try {
    pdfFolderWatcher = fs.watch(folderPath, (_eventType, filename) => {
      if (filename && filename.toLowerCase().endsWith('.pdf')) {
        const fullPath = path.join(folderPath, filename);
        setTimeout(() => {
          if (!fs.existsSync(fullPath)) return;
          try {
            const buffer = fs.readFileSync(fullPath);
            if (win && !win.isDestroyed()) {
              win.webContents.send('pdf-intake:new-file', {
                name: filename,
                fullPath,
                buffer: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
              });
            }
          } catch (readErr) {
            console.error('[Electron Win7 Watcher] Error reading new PDF:', filename, readErr);
          }
        }, 800);
      }
    });
    return true;
  } catch (err) {
    console.error('[Electron Win7] Failed to start folder watcher:', err);
    return false;
  }
});

ipcMain.handle('pdf-intake:stop-watcher', async () => {
  if (pdfFolderWatcher) {
    try {
      pdfFolderWatcher.close();
    } catch (e) {}
    pdfFolderWatcher = null;
    currentWatchedFolder = null;
  }
  return true;
});

// ========== Device API & Session Management IPC Handlers ==========

// Get device info and API key status
ipcMain.handle('device:get-status', (_event) => {
  return deviceApiManager.getAPIKeyStatus();
});

// Fetch device API key from server
ipcMain.handle('device:fetch-api-key', async (_event) => {
  const result = await deviceApiManager.fetchDeviceAPIKey();
  if (result.success) {
    OPENWA_API_KEY = result.apiKey;
  }
  return result;
});

// Verify API key with backend
ipcMain.handle('device:verify-api-key', async (_event) => {
  return await deviceApiManager.verifyAPIKey();
});

// Get all sessions
ipcMain.handle('sessions:list', async (_event) => {
  return await deviceApiManager.listSessions();
});

// Create new session
ipcMain.handle('sessions:create', async (_event, sessionName) => {
  return await deviceApiManager.createSession(sessionName);
});

// Start session
ipcMain.handle('sessions:start', async (_event, sessionId) => {
  return await deviceApiManager.startSession(sessionId);
});

// Get session status
ipcMain.handle('sessions:status', async (_event, sessionId) => {
  return await deviceApiManager.getSessionStatus(sessionId);
});

// ========== End Device API Handlers ==========

function createWindow() {
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'dist', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setMenuBarVisibility(false);
  if (typeof win.removeMenu === 'function') {
    win.removeMenu();
  }

  configureWindowLinks(win, shell);

  win.on('closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  win.loadFile(indexPath).catch((err) => {
    console.error('Failed to load index.html', err);
  });
}

if (isOpenWABrowserHost) {
  require('./win7-browser-host.cjs').runBrowserHost();
} else {
  app.on('ready', async () => {
    // Verify app integrity before starting
    const distPath = path.join(__dirname, '..', 'dist');
    if (!config.verifyAppIntegrity(distPath)) {
      console.error('[Electron] App integrity verification failed - corrupted installation');
    }

    createWindow();

    app.on('activate', function () {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });

    try {
      const runtimeInfo = getSystemRuntimeInfo();
      const destOpenWAFolder = path.join(app.getPath('userData'), 'OpenWA');
      const dataFolder = path.join(app.getPath('userData'), 'OpenWA_Data');
      ensureDirectorySync(dataFolder);

      const logFileDir = path.join(app.getPath('userData'), 'logs');
      ensureDirectorySync(logFileDir);
      const logFilePath = path.join(logFileDir, 'openwa.log');

      const { resolveReusableOrRestartOpenWA } = require('./openwa-health.cjs');
      const alreadyRunning = await resolveReusableOrRestartOpenWA({
        port: 2785,
        isHealthyFn: isOpenWAHealthy,
        stopFn: stopOpenWAServerGracefully,
        apiKey: OPENWA_API_KEY,
        logPrefix: '[Electron Win7]',
      });

      if (alreadyRunning) {
        console.log('[Electron Win7] Reusing existing healthy OpenWA server on port 2785.');
      } else {
        const targetCwd = path.join(__dirname, '..', 'OpenWA');
        const waServerPath = app.isPackaged
          ? await extractOpenWAArchiveAsync({
              zipPath: path.join(process.resourcesPath, 'OpenWA.zip'),
              destOpenWAFolder,
              config,
            })
          : path.join(targetCwd, 'dist', 'main.js');

        const useWin7Runner = runtimeInfo.usesLegacyRuntime;
        const runnerPath = app.isPackaged
          ? path.join(process.resourcesPath, 'app.asar.unpacked', 'electron', 'win7-openwa-runner.cjs')
          : path.join(__dirname, 'win7-openwa-runner.cjs');
        const launchTarget = useWin7Runner ? runnerPath : waServerPath;

        const devSqliteOverride =
          !app.isPackaged && useWin7Runner
            ? path.join(__dirname, '..', 'build', 'cache', `bs3-v9-${process.arch}`, 'build', 'Release', 'better_sqlite3.node')
            : '';

        console.log('[Electron Win7] Starting full OpenWA server:', launchTarget, 'entry:', waServerPath);
        console.log('[Electron Win7] OpenWA Data Folder:', dataFolder);

        const childEnv = {
          ...buildOpenWAEnv({
            dataFolder,
            apiKey: OPENWA_API_KEY,
            port: '2785',
            detectBrowser: !useWin7Runner,
          }),
          ...(useWin7Runner
            ? {
                OPENWA_ENTRY_PATH: waServerPath,
                OPENWA_WIN7_BROWSER: '1',
                OPENWA_BROWSER_EXEC: process.execPath,
                OPENWA_BROWSER_APP_ARG: app.isPackaged ? '' : path.join(__dirname, '..'),
                ...(devSqliteOverride && fs.existsSync(devSqliteOverride) ? { OPENWA_NATIVE_SQLITE: devSqliteOverride } : {}),
              }
            : {}),
        };

        try {
          fs.writeFileSync(logFilePath, '');
        } catch (e) {}

        // Fork the server process using child_process (Electron 22 compatible)
        const { fork } = require('child_process');
        waServerProcess = fork(launchTarget, [], {
          silent: true,
          env: childEnv,
          cwd: app.isPackaged ? destOpenWAFolder : targetCwd,
        });

        if (waServerProcess.stdout) {
          waServerProcess.stdout.on('data', (data) => {
            try {
              fs.appendFileSync(logFilePath, `[INFO] ${data.toString()}`);
            } catch (e) {}
            console.log(`[OpenWA Out] ${data.toString().trim()}`);
          });
        }

        if (waServerProcess.stderr) {
          waServerProcess.stderr.on('data', (data) => {
            try {
              fs.appendFileSync(logFilePath, `[ERROR] ${data.toString()}`);
            } catch (e) {}
            console.error(`[OpenWA Err] ${data.toString().trim()}`);
          });
        }

        waServerProcess.on('error', (err) => {
          try {
            fs.appendFileSync(logFilePath, `[FATAL PROCESS ERROR] ${err.message}\n`);
          } catch (e) {}
          console.error('[OpenWA Process Error]', err);
        });

        waServerProcess.on('exit', (code, signal) => {
          try {
            fs.appendFileSync(logFilePath, `[PROCESS EXIT] Code: ${code}, Signal: ${signal}\n`);
          } catch (e) {}
          console.log(`[OpenWA Exit] Code: ${code}, Signal: ${signal}`);
          if (waServerProcess && code !== null) {
            waServerProcess = null;
          }
        });

        const verifyTimer = setTimeout(async () => {
          try {
            const isHealthy = await config.verifyOpenWAServer(2785, 5);
            if (!isHealthy) {
              console.error('[Electron] OpenWA server failed startup verification');
              fs.appendFileSync(logFilePath, '[VERIFICATION FAILED] OpenWA server did not respond to health check\n');
            }
          } catch (err) {
            console.error('[Electron] Error verifying OpenWA server:', err.message);
          }
        }, 15000);
        verifyTimer.unref?.();
      }
    } catch (e) {
      console.error('[Electron] Failed to start OpenWA server:', e);
      const logFileDir = path.join(app.getPath('userData'), 'logs');
      const logFilePath = path.join(logFileDir, 'openwa.log');
      if (fs.existsSync(logFileDir)) {
        fs.appendFileSync(logFilePath, `[FATAL STARTUP ERROR] ${e.message}\n${e.stack}\n`);
      }
    }
  });

  app.on('before-quit', function (event) {
    if (!waServerProcess || waShuttingDown) return;
    event.preventDefault();
    console.log('[Electron Win7] Gracefully shutting down local WhatsApp server...');
    stopLocalOpenWAServer().finally(() => {
      app.quit();
    });
  });

  app.on('window-all-closed', function () {
    if (process.platform !== 'darwin') app.quit();
  });
}
