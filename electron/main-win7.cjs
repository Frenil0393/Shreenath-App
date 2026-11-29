const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Tray, nativeImage, nativeTheme } = require('electron');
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
const { createPdfIntakeService } = require('./pdf-intake-service.cjs');
const {
  getDocumentsShreenathFolder,
  pruneOldBackups,
  registerBackupAndExportIpc,
  applyBackgroundCommandLineSwitches,
  isStartupHiddenLaunch,
  createBackgroundService,
} = require('./background-service.cjs');

let config = null;
let deviceApiManager = null;
let OPENWA_API_KEY = '';
let backgroundService = null;
let pdfIntakeService = null;
let gotSingleInstanceLock = true;

if (!isOpenWABrowserHost) {
  applyBackgroundCommandLineSwitches(app);
  if (process.platform === 'win32') {
    app.setAppUserModelId('com.shreenath.auto.desktop');
  }
  gotSingleInstanceLock = app.requestSingleInstanceLock();
  if (!gotSingleInstanceLock) {
    app.quit();
  }
}

if (!isOpenWABrowserHost && gotSingleInstanceLock) {
  config = new SecureConfig();
  deviceApiManager = new DeviceAPIManager();
  backgroundService = createBackgroundService({
    app,
    ipcMain,
    BrowserWindow,
    Tray,
    Menu,
    nativeImage,
    nativeTheme,
    baseDir: __dirname,
  });
  pdfIntakeService = createPdfIntakeService({ ipcMain, dialog, BrowserWindow });

  OPENWA_API_KEY = resolveOpenWAKey(deviceApiManager);
  process.env.OPENWA_API_KEY = OPENWA_API_KEY;
  registerRuntimeIpc(ipcMain, { getApiKey: () => OPENWA_API_KEY });
  backgroundService.registerIpc();
  pdfIntakeService.registerIpc();
  registerUpdateIpc(ipcMain, {
    app,
    shell,
    stopServer: async () => {
      backgroundService.markQuitting();
      pdfIntakeService.stopWatcher();
      await stopLocalOpenWAServer();
    },
  });
}

const DESKTOP_EXPORT_ROOT = path.join('D:\\', 'Shreenath Files');
const DESKTOP_PDF_FOLDER = path.join(DESKTOP_EXPORT_ROOT, 'Pdf');
const DESKTOP_BACKUP_FOLDER = path.join(DESKTOP_EXPORT_ROOT, 'Backup');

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

if (!isOpenWABrowserHost && gotSingleInstanceLock) {
  ipcMain.handle('app:install-update', async (_event, { fileName, buffer }) =>
    installDownloadedUpdate({
      fileName,
      buffer,
      app,
      shell,
      stopServer: async () => {
        backgroundService.markQuitting();
        pdfIntakeService.stopWatcher();
        await stopLocalOpenWAServer();
      },
    }),
  );

  ipcMain.handle('app:quit', () => {
    backgroundService.markQuitting();
    app.quit();
  });

  registerBackupAndExportIpc({
    ipcMain,
    dialog,
    BrowserWindow,
    app,
    exportPaths: {
      desktopExportRoot: DESKTOP_EXPORT_ROOT,
      desktopPdfFolder: DESKTOP_PDF_FOLDER,
      desktopBackupFolder: DESKTOP_BACKUP_FOLDER,
    },
  });
}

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

function createWindow({ show = true } = {}) {
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    show,
    autoHideMenuBar: true,
    icon: backgroundService.getWindowIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  win.setMenuBarVisibility(false);
  if (typeof win.removeMenu === 'function') {
    win.removeMenu();
  }

  configureWindowLinks(win, shell);
  backgroundService.attachWindow(win);

  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  win.loadFile(indexPath).catch((err) => {
    console.error('Failed to load index.html', err);
  });

  return win;
}

if (isOpenWABrowserHost) {
  require('./win7-browser-host.cjs').runBrowserHost();
} else if (gotSingleInstanceLock) {
  app.on('second-instance', (_event, argv) => {
    if (isStartupHiddenLaunch(argv, app)) return;
    if (!backgroundService.showMainWindow()) {
      createWindow({ show: true });
    }
  });

  app.on('ready', async () => {
    // Verify app integrity before starting
    const distPath = path.join(__dirname, '..', 'dist');
    if (!config.verifyAppIntegrity(distPath)) {
      console.error('[Electron] App integrity verification failed - corrupted installation');
    }

    backgroundService.syncSettingsFromOS();
    backgroundService.ensureTray();
    void pruneOldBackups(getDocumentsShreenathFolder(app), 7);

    const startHidden =
      isStartupHiddenLaunch(process.argv, app) && backgroundService.getPublicSettings().runInBackground;
    createWindow({ show: !startHidden });

    app.on('activate', function () {
      if (BrowserWindow.getAllWindows().length === 0) createWindow({ show: true });
      else backgroundService.showMainWindow();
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
    backgroundService.markQuitting();
    pdfIntakeService.stopWatcher();
    if (!waServerProcess || waShuttingDown) {
      backgroundService.destroyTray();
      return;
    }
    event.preventDefault();
    console.log('[Electron Win7] Gracefully shutting down local WhatsApp server...');
    stopLocalOpenWAServer().finally(() => {
      backgroundService.destroyTray();
      app.quit();
    });
  });

  app.on('window-all-closed', function () {
    if (backgroundService.shouldKeepAliveInBackground()) return;
    if (process.platform !== 'darwin') app.quit();
  });
}
