const { app, BrowserWindow, ipcMain, utilityProcess, dialog, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const fsSync = require('fs');
const { SecureConfig } = require('./secure-config.cjs');
const { DeviceAPIManager } = require('./device-api-manager.cjs');
const {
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

const config = new SecureConfig();
const deviceApiManager = new DeviceAPIManager();
let OPENWA_API_KEY = resolveOpenWAKey(deviceApiManager);
process.env.OPENWA_API_KEY = OPENWA_API_KEY;
registerRuntimeIpc(ipcMain, { getApiKey: () => OPENWA_API_KEY });
registerUpdateIpc(ipcMain, {
  app,
  shell,
  stopServer: async () => {
    if (!waServerProcess || waShuttingDown) return;
    waShuttingDown = true;
    const proc = waServerProcess;
    waServerProcess = null;
    await stopOpenWAServerGracefully(proc, { port: 2785, apiKey: OPENWA_API_KEY });
  },
});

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

async function ensureDirectory(directoryPath) {
  await fs.mkdir(directoryPath, { recursive: true });
}

/**
 * Retains only the most recent 7 days of backups in the folder, deleting older backups automatically.
 */
async function pruneOldBackups(folderPath, maxDays = 7) {
  try {
    if (!fsSync.existsSync(folderPath)) return 0;
    const entries = await fs.readdir(folderPath, { withFileTypes: true });
    const backupFiles = [];
    const now = Date.now();
    const maxAgeMs = maxDays * 24 * 60 * 60 * 1000;

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
      const fullPath = path.join(folderPath, entry.name);
      try {
        const stat = await fs.stat(fullPath);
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

    // Sort descending by time (newest first)
    backupFiles.sort((a, b) => b.time - a.time);

    let deletedCount = 0;
    for (let i = 0; i < backupFiles.length; i++) {
      const file = backupFiles[i];
      const age = now - file.time;
      if (i >= maxDays || age > maxAgeMs) {
        try {
          await fs.unlink(file.fullPath);
          deletedCount++;
        } catch (delErr) {
          console.warn('[Electron Backup] Could not delete old backup file:', file.name, delErr);
        }
      }
    }
    return deletedCount;
  } catch (err) {
    console.error('[Electron Backup] Error pruning old backups:', err);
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
    stopServer: async () => {
      if (!waServerProcess || waShuttingDown) return;
      waShuttingDown = true;
      const proc = waServerProcess;
      waServerProcess = null;
      await stopOpenWAServerGracefully(proc, { port: 2785, apiKey: OPENWA_API_KEY });
    },
  }),
);

ipcMain.handle('app:quit', () => {
  app.quit();
});

ipcMain.handle('backup:save-daily', async (_event, { json }) => {
  const folder = getDocumentsShreenathFolder();
  await ensureDirectory(folder);

  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const todayStr = `${yyyy}-${mm}-${dd}`;
  const fileName = `shreenath-auto-backup-${todayStr}.json`;
  const filePath = path.join(folder, fileName);

  await fs.writeFile(filePath, json, 'utf8');
  const deletedCount = await pruneOldBackups(folder, 7);

  return {
    success: true,
    folder,
    filePath,
    fileName,
    deletedCount,
  };
});

ipcMain.handle('backup:get-auto-folder', async () => {
  const folder = getDocumentsShreenathFolder();
  await ensureDirectory(folder);
  return folder;
});

ipcMain.handle('backup:prompt-save-manual', async (event, { json }) => {
  const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
  const folder = getDocumentsShreenathFolder();
  await ensureDirectory(folder);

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

  await fs.writeFile(result.filePath, json, 'utf8');
  return {
    success: true,
    filePath: result.filePath,
    fileName: path.basename(result.filePath),
  };
});

ipcMain.handle('backup:prompt-restore', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
  const folder = getDocumentsShreenathFolder();
  await ensureDirectory(folder);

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
  const json = await fs.readFile(filePath, 'utf8');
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
  await fs.writeFile(result.filePath, buffer);
  return {
    success: true,
    filePath: result.filePath,
    fileName: path.basename(result.filePath),
    targetFolder: path.dirname(result.filePath),
  };
});

ipcMain.handle('shreenath-save-files', async (_event, payload) => {
  await ensureDirectory(DESKTOP_PDF_FOLDER);
  if (payload?.backup) {
    await ensureDirectory(DESKTOP_BACKUP_FOLDER);
  }

  const result = { targetFolder: DESKTOP_EXPORT_ROOT };

  if (payload?.pdf?.fileName && payload.pdf.data) {
    const pdfBuffer = Buffer.from(payload.pdf.data);
    const pdfPath = path.join(DESKTOP_PDF_FOLDER, payload.pdf.fileName);
    await fs.writeFile(pdfPath, pdfBuffer);
    result.pdfPath = pdfPath;
  }

  if (payload?.backup?.fileName && payload.backup.data) {
    const backupBuffer = Buffer.from(payload.backup.data);
    const backupPath = path.join(DESKTOP_BACKUP_FOLDER, payload.backup.fileName);
    await fs.writeFile(backupPath, backupBuffer);
    result.backupPath = backupPath;
  }

  return result;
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
  if (!folderPath || !fsSync.existsSync(folderPath)) return [];
  try {
    const files = await fs.readdir(folderPath, { withFileTypes: true });
    const pdfFiles = files.filter(f => f.isFile() && f.name.toLowerCase().endsWith('.pdf'));
    const results = [];
    for (const f of pdfFiles) {
      const fullPath = path.join(folderPath, f.name);
      try {
        const buffer = await fs.readFile(fullPath);
        results.push({
          name: f.name,
          fullPath,
          buffer: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
        });
      } catch (err) {
        console.error('[Electron] Failed to read PDF file:', f.name, err);
      }
    }
    return results;
  } catch (err) {
    console.error('[Electron] Failed to scan folder:', folderPath, err);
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
  if (!folderPath || !fsSync.existsSync(folderPath)) return false;
  currentWatchedFolder = folderPath;
  const win = BrowserWindow.fromWebContents(event.sender);

  try {
    pdfFolderWatcher = fsSync.watch(folderPath, async (_eventType, filename) => {
      if (filename && filename.toLowerCase().endsWith('.pdf')) {
        const fullPath = path.join(folderPath, filename);
        setTimeout(async () => {
          if (!fsSync.existsSync(fullPath)) return;
          try {
            const buffer = await fs.readFile(fullPath);
            if (win && !win.isDestroyed()) {
              win.webContents.send('pdf-intake:new-file', {
                name: filename,
                fullPath,
                buffer: buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
              });
            }
          } catch (readErr) {
            console.error('[Electron Watcher] Error reading new PDF:', filename, readErr);
          }
        }, 800);
      }
    });
    return true;
  } catch (err) {
    console.error('[Electron] Failed to start folder watcher:', err);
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

  // Load the Vite-built index.html from the dist folder
  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  win.loadFile(indexPath).catch((err) => {
    console.error('Failed to load index.html', err);
  });
}

let waShuttingDown = false;

app.whenReady().then(async () => {
  // Verify app integrity before starting
  const distPath = path.join(__dirname, '..', 'dist');
  if (!config.verifyAppIntegrity(distPath)) {
    console.error('[Electron] App integrity verification failed - corrupted installation');
  }

  createWindow();

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  // Start local OpenWA server asynchronously unless one is already healthy on port 2785
  try {
    const destOpenWAFolder = path.join(app.getPath('userData'), 'OpenWA');
    const fsLib = require('fs');
    const { resolveReusableOrRestartOpenWA } = require('./openwa-health.cjs');
    const alreadyRunning = await resolveReusableOrRestartOpenWA({
      port: 2785,
      isHealthyFn: isOpenWAHealthy,
      stopFn: stopOpenWAServerGracefully,
      apiKey: OPENWA_API_KEY,
      logPrefix: '[Electron]',
    });

    if (alreadyRunning) {
      console.log('[Electron] Reusing existing healthy OpenWA server on port 2785.');
    } else {
      const targetCwd = path.join(__dirname, '..', 'OpenWA');
      const waServerPath = app.isPackaged
        ? await extractOpenWAArchiveAsync({
            zipPath: path.join(process.resourcesPath, 'OpenWA.zip'),
            destOpenWAFolder,
            config,
          })
        : path.join(targetCwd, 'dist', 'main.js');

      const dataFolder = path.join(app.getPath('userData'), 'OpenWA_Data');
      if (!fsLib.existsSync(dataFolder)) {
        fsLib.mkdirSync(dataFolder, { recursive: true });
      }
      console.log('[Electron] Starting local WhatsApp OpenWA server at:', waServerPath);
      console.log('[Electron] OpenWA Data Folder:', dataFolder);

      const runnerCandidates = [
        app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked', 'electron', 'openwa-runner.cjs') : '',
        path.join(__dirname, 'openwa-runner.cjs'),
      ].filter(Boolean);
      const runnerPath = runnerCandidates.find((p) => fsLib.existsSync(p));
      const forkTarget = runnerPath || waServerPath;

      const childEnv = {
        ...buildOpenWAEnv({ dataFolder, apiKey: OPENWA_API_KEY, port: '2785' }),
        OPENWA_ENTRY_PATH: waServerPath,
      };

      const logFileDir = path.join(app.getPath('userData'), 'logs');
      if (!fsLib.existsSync(logFileDir)) {
        fsLib.mkdirSync(logFileDir, { recursive: true });
      }
      const logFilePath = path.join(logFileDir, 'openwa.log');
      try {
        fsLib.writeFileSync(logFilePath, '');
      } catch (e) {}

      waServerProcess = utilityProcess.fork(forkTarget, [], {
        stdio: 'pipe',
        env: childEnv,
        cwd: app.isPackaged ? destOpenWAFolder : targetCwd,
      });

      if (waServerProcess.stdout) {
        waServerProcess.stdout.on('data', (data) => {
          try {
            fsLib.appendFileSync(logFilePath, `[INFO] ${data.toString()}`);
          } catch (e) {}
          console.log(`[OpenWA Out] ${data.toString().trim()}`);
        });
      }

      if (waServerProcess.stderr) {
        waServerProcess.stderr.on('data', (data) => {
          try {
            fsLib.appendFileSync(logFilePath, `[ERROR] ${data.toString()}`);
          } catch (e) {}
          console.error(`[OpenWA Err] ${data.toString().trim()}`);
        });
      }

      waServerProcess.on('error', (err) => {
        try {
          fsLib.appendFileSync(logFilePath, `[FATAL PROCESS ERROR] ${err.message}\n`);
        } catch (e) {}
        console.error('[OpenWA Process Error]', err);
      });

      waServerProcess.on('exit', (code, signal) => {
        try {
          fsLib.appendFileSync(logFilePath, `[PROCESS EXIT] Code: ${code}, Signal: ${signal}\n`);
        } catch (e) {}
        console.log(`[OpenWA Exit] Code: ${code}, Signal: ${signal}`);
        if (waServerProcess && code !== null) {
          waServerProcess = null;
        }
      });

      const verifyTimer = setTimeout(async () => {
        try {
          fsLib.appendFileSync(logFilePath, '[HEALTH CHECK] Verifying OpenWA server on port 2785...\n');
          const isHealthy = await config.verifyOpenWAServer(2785, 5);
          if (!isHealthy) {
            console.error('[Electron] OpenWA server failed startup verification');
            fsLib.appendFileSync(logFilePath, '[VERIFICATION FAILED] OpenWA server did not respond to health check\n');
          } else {
            fsLib.appendFileSync(logFilePath, '[VERIFICATION OK] OpenWA server is healthy\n');
          }
        } catch (err) {
          console.error('[Electron] Error verifying OpenWA server:', err.message);
        }
      }, 15000);
      verifyTimer.unref?.();
    }
  } catch (e) {
    console.error('[Electron] Failed to start OpenWA server:', e);
    const fsLib = require('fs');
    const logFileDir = path.join(app.getPath('userData'), 'logs');
    const logFilePath = path.join(logFileDir, 'openwa.log');
    if (fsLib.existsSync(logFileDir)) {
      fsLib.appendFileSync(logFilePath, `[FATAL STARTUP ERROR] ${e.message}\n${e.stack}\n`);
    }
  }
});

app.on('before-quit', function (event) {
  if (!waServerProcess || waShuttingDown) return;
  event.preventDefault();
  waShuttingDown = true;
  const proc = waServerProcess;
  waServerProcess = null;
  console.log('[Electron] Gracefully shutting down local WhatsApp server...');
  stopOpenWAServerGracefully(proc, { port: 2785, apiKey: OPENWA_API_KEY }).finally(() => {
    app.quit();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});
