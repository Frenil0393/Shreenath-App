const { app, BrowserWindow, ipcMain, utilityProcess, dialog, shell, Menu, Tray, nativeImage, nativeTheme, powerMonitor } = require('electron');
const path = require('path');
const fsSync = require('fs');
const { SecureConfig } = require('./secure-config.cjs');
const { DeviceAPIManager } = require('./device-api-manager.cjs');
const {
  readOpenWADiskApiKey,
  registerRuntimeIpc,
  buildCustomWindowOptions,
  registerWindowControlIpc,
  attachCustomWindowStateEvents,
  registerUpdateIpc,
  configureWindowLinks,
  installDownloadedUpdate,
  resolveOpenWAKey,
  buildOpenWAEnv,
  prepareOpenWALogFile,
  isOpenWAHealthy,
  stopOpenWAServerGracefully,
  registerAppShutdownLifecycle,
  resolvePackagedOpenWAEntry,
  scheduleLegacyOpenWACleanup,
} = require('./openwa-lifecycle.cjs');
const { createPdfIntakeService } = require('./pdf-intake-service.cjs');
const {
  getAutoBackupConfig,
  pruneOldBackups,
  registerBackupAndExportIpc,
  applyBackgroundCommandLineSwitches,
  isStartupHiddenLaunch,
  createBackgroundService,
} = require('./background-service.cjs');

applyBackgroundCommandLineSwitches(app);
if (process.platform === 'win32') {
  app.setAppUserModelId('com.shreenath.auto.desktop');
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {

const config = new SecureConfig();
const deviceApiManager = new DeviceAPIManager();
const backgroundService = createBackgroundService({
  app,
  ipcMain,
  BrowserWindow,
  Tray,
  Menu,
  nativeImage,
  nativeTheme,
  baseDir: __dirname,
});
const pdfIntakeService = createPdfIntakeService({ ipcMain, dialog, BrowserWindow, shell });

const USE_CUSTOM_WINDOW_FRAME = process.platform === 'win32';

let activeOpenwaPort = 2785;
let OPENWA_API_KEY = resolveOpenWAKey(deviceApiManager, app.getPath('userData'));
process.env.OPENWA_API_KEY = OPENWA_API_KEY;
registerRuntimeIpc(ipcMain, {
  getApiKey: () => OPENWA_API_KEY,
  getServerUrl: () => `http://localhost:${activeOpenwaPort}`,
  hasCustomWindowControls: () => USE_CUSTOM_WINDOW_FRAME,
});
registerWindowControlIpc(ipcMain, BrowserWindow);
backgroundService.registerIpc();
pdfIntakeService.registerIpc();

let waServerProcess = null;
let waShuttingDown = false;

async function stopLocalOpenWAServer() {
  if (!waServerProcess || waShuttingDown) return;
  waShuttingDown = true;
  const proc = waServerProcess;
  waServerProcess = null;
  await stopOpenWAServerGracefully(proc, { port: activeOpenwaPort, apiKey: OPENWA_API_KEY });
}

const { stopAllForUpdate } = registerAppShutdownLifecycle({
  app,
  powerMonitor,
  backgroundService,
  pdfIntakeService,
  hasActiveServer: () => Boolean(waServerProcess && !waShuttingDown),
  stopServer: stopLocalOpenWAServer,
  logPrefix: '[Electron]',
});

registerUpdateIpc(ipcMain, {
  app,
  shell,
  stopServer: stopAllForUpdate,
});

const DESKTOP_EXPORT_ROOT = path.join('D:\\', 'Shreenath Files');
const DESKTOP_PDF_FOLDER = path.join(DESKTOP_EXPORT_ROOT, 'Pdf');
const DESKTOP_BACKUP_FOLDER = path.join(DESKTOP_EXPORT_ROOT, 'Backup');

// ========== Daily Automatic & Manual Backup IPC Handlers ==========
ipcMain.handle('app:install-update', async (_event, { fileName, buffer }) =>
  installDownloadedUpdate({
    fileName,
    buffer,
    app,
    shell,
    stopServer: stopAllForUpdate,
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
    ...buildCustomWindowOptions({ useCustomFrame: USE_CUSTOM_WINDOW_FRAME, nativeTheme }),
    icon: backgroundService.getWindowIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: !show,
    },
  });

  win.setMenuBarVisibility(false);
  if (typeof win.removeMenu === 'function') {
    win.removeMenu();
  }

  configureWindowLinks(win, shell);
  backgroundService.attachWindow(win);

  if (USE_CUSTOM_WINDOW_FRAME) {
    attachCustomWindowStateEvents(win);
  }

  // Load the Vite-built index.html from the dist folder
  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  let lastCrashReloadAt = 0;

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error('[Electron] did-fail-load:', errorCode, errorDescription, validatedURL);
  });

  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[Electron] render-process-gone:', details?.reason, details?.exitCode);
    const now = Date.now();
    if (details?.reason !== 'clean-exit' && !win.isDestroyed() && now - lastCrashReloadAt > 30000) {
      lastCrashReloadAt = now;
      setTimeout(() => {
        if (!win.isDestroyed()) {
          win.loadFile(indexPath).catch(() => {});
        }
      }, 250);
    }
  });

  win.on('unresponsive', () => {
    console.warn('[Electron] BrowserWindow became unresponsive');
  });

  win.loadFile(indexPath).catch((err) => {
    console.error('Failed to load index.html', err);
  });

  return win;
}

app.on('second-instance', (_event, argv) => {
  if (isStartupHiddenLaunch(argv, app)) return;
  if (!backgroundService.showMainWindow()) {
    createWindow({ show: true });
  }
});

app.whenReady().then(async () => {
  // Verify app integrity before starting
  const distPath = path.join(__dirname, '..', 'dist');
  if (!config.verifyAppIntegrity(distPath)) {
    console.error('[Electron] App integrity verification failed - corrupted installation');
  }

  backgroundService.syncSettingsFromOS();
  backgroundService.ensureTray();
  const autoBackupCfg = getAutoBackupConfig(app);
  void pruneOldBackups(
    autoBackupCfg.effectiveFolder,
    autoBackupCfg.retentionDays,
    autoBackupCfg.hour,
    autoBackupCfg.minute,
  );

  const { prepareOpenWAServerTarget, checkLocalDashboardServing, checkLocalOpenWAAuth } = require('./openwa-health.cjs');
  const diskKey = readOpenWADiskApiKey([app.getPath('userData'), path.join(__dirname, '..', 'OpenWA')]);
  let openwaTarget = { alreadyRunning: false, port: 2785 };
  try {
    openwaTarget = await prepareOpenWAServerTarget({
      preferredPort: 2785,
      isHealthyFn: isOpenWAHealthy,
      stopFn: stopOpenWAServerGracefully,
      apiKey: OPENWA_API_KEY,
      candidateKeys: diskKey ? [diskKey] : [],
      logPrefix: '[Electron]',
    });
  } catch (err) {
    console.warn('[Electron] Port resolution fallback:', err?.message || err);
  }
  activeOpenwaPort = openwaTarget.port;

  const startHidden =
    isStartupHiddenLaunch(process.argv, app) && backgroundService.getPublicSettings().runInBackground;
  createWindow({ show: !startHidden });

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow({ show: true });
    else backgroundService.showMainWindow();
  });

  if (startHidden) {
    await new Promise((resolve) => {
      const t = setTimeout(resolve, 3500);
      t.unref?.();
    });
    if (waShuttingDown || backgroundService.isQuitting()) return;
  }

  // Start local OpenWA server asynchronously unless one is already healthy on the active port
  try {
    const destOpenWAFolder = path.join(app.getPath('userData'), 'OpenWA');
    const fsLib = require('fs');

    if (openwaTarget.alreadyRunning) {
      console.log(`[Electron] Reusing existing healthy OpenWA server on port ${activeOpenwaPort}.`);
    } else {
      const targetCwd = path.join(__dirname, '..', 'OpenWA');
      const dataFolder = path.join(app.getPath('userData'), 'OpenWA_Data');
      if (!fsLib.existsSync(dataFolder)) {
        fsLib.mkdirSync(dataFolder, { recursive: true });
      }
      const { waServerPath, cwd: resolvedCwd, fromResources } = app.isPackaged
        ? await resolvePackagedOpenWAEntry({
            resourcesPath: process.resourcesPath,
            destOpenWAFolder,
            dataFolder,
            config,
          })
        : {
            waServerPath: path.join(targetCwd, 'dist', 'main.js'),
            cwd: targetCwd,
            fromResources: false,
          };
      if (fromResources) {
        scheduleLegacyOpenWACleanup(destOpenWAFolder);
      }
      console.log('[Electron] Starting local WhatsApp OpenWA server at:', waServerPath);
      console.log('[Electron] OpenWA Data Folder:', dataFolder);
      console.log('[Electron] OpenWA Target Port:', activeOpenwaPort);

      const runnerCandidates = [
        app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked', 'electron', 'openwa-runner.cjs') : '',
        path.join(__dirname, 'openwa-runner.cjs'),
      ].filter(Boolean);
      const runnerPath = runnerCandidates.find((p) => fsLib.existsSync(p));
      const forkTarget = runnerPath || waServerPath;

      const childEnv = {
        ...buildOpenWAEnv({ dataFolder, apiKey: OPENWA_API_KEY, port: String(activeOpenwaPort) }),
        OPENWA_ENTRY_PATH: waServerPath,
      };

      const logFileDir = path.join(app.getPath('userData'), 'logs');
      const logFilePath = prepareOpenWALogFile(logFileDir, fsLib);

      waServerProcess = utilityProcess.fork(forkTarget, [], {
        stdio: 'pipe',
        env: childEnv,
        cwd: resolvedCwd,
      });

      let logStream = null;
      try {
        logStream = fsLib.createWriteStream(logFilePath, { flags: 'a' });
        logStream.on('error', () => {});
      } catch {
        logStream = null;
      }
      const writeLogLine = (line) => {
        if (logStream && !logStream.destroyed && !logStream.writableEnded) {
          try {
            logStream.write(line);
          } catch {}
        }
      };

      if (waServerProcess.stdout) {
        waServerProcess.stdout.on('data', (data) => {
          const text = data.toString();
          writeLogLine(`[INFO] ${text}`);
          console.log(`[OpenWA Out] ${text.trim()}`);
        });
      }

      if (waServerProcess.stderr) {
        waServerProcess.stderr.on('data', (data) => {
          const text = data.toString();
          writeLogLine(`[ERROR] ${text}`);
          console.error(`[OpenWA Err] ${text.trim()}`);
        });
      }

      waServerProcess.on('error', (err) => {
        writeLogLine(`[FATAL PROCESS ERROR] ${err.message}\n`);
        console.error('[OpenWA Process Error]', err);
      });

      waServerProcess.on('exit', (code, signal) => {
        writeLogLine(`[PROCESS EXIT] Code: ${code}, Signal: ${signal}\n`);
        try {
          logStream?.end();
        } catch {}
        console.log(`[OpenWA Exit] Code: ${code}, Signal: ${signal}`);
        if (waServerProcess && code !== null) {
          waServerProcess = null;
        }
      });

      const verifyTimer = setTimeout(async () => {
        try {
          fsLib.appendFileSync(logFilePath, `[HEALTH CHECK] Verifying OpenWA server on port ${activeOpenwaPort}...\n`);
          const isHealthy = await config.verifyOpenWAServer(activeOpenwaPort, 5);
          if (!isHealthy) {
            console.error('[Electron] OpenWA server failed startup verification');
            fsLib.appendFileSync(logFilePath, '[VERIFICATION FAILED] OpenWA server did not respond to health check\n');
          } else {
            const [dashboardOk, authOk] = await Promise.all([
              checkLocalDashboardServing(activeOpenwaPort, 2000),
              checkLocalOpenWAAuth(activeOpenwaPort, OPENWA_API_KEY, 2000),
            ]);
            fsLib.appendFileSync(
              logFilePath,
              `[VERIFICATION OK] OpenWA server healthy on port ${activeOpenwaPort} (dashboardOk=${dashboardOk}, authOk=${authOk})\n`,
            );
          }
        } catch (err) {
          console.error('[Electron] Error verifying OpenWA server:', err.message);
        }
      }, 20000);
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

app.on('window-all-closed', function () {
  if (backgroundService.shouldKeepAliveInBackground()) return;
  if (process.platform !== 'darwin') app.quit();
});

}
