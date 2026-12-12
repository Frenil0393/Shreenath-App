const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Tray, nativeImage, nativeTheme, powerMonitor, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const isOpenWABrowserHost = process.argv.includes('--openwa-browser');
const { SecureConfig } = require('./secure-config.cjs');
const { DeviceAPIManager } = require('./device-api-manager.cjs');
const {
  getSystemRuntimeInfo,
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

// Windows 7 (especially VirtualBox/Basic without Aero DWM) breaks Electron 22 frameless thickFrame windows; keep native frame cleanly on Win7.
const USE_CUSTOM_WINDOW_FRAME = false;

function detectVirtualOrBasicGraphics() {
  if (process.platform !== 'win32') return false;
  try {
    const { execFileSync } = require('child_process');
    const regQuery = (key, args) => {
      try {
        return String(
          execFileSync('reg.exe', ['query', key, ...args], {
            encoding: 'utf8',
            windowsHide: true,
            timeout: 500,
          }) || '',
        );
      } catch {
        return '';
      }
    };
    const biosInfo =
      regQuery('HKLM\\HARDWARE\\DESCRIPTION\\System\\BIOS', ['/v', 'SystemManufacturer']) +
      '\n' +
      regQuery('HKLM\\HARDWARE\\DESCRIPTION\\System\\BIOS', ['/v', 'SystemProductName']);
    if (/virtualbox|vbox|innotek|vmware|qemu|bochs|parallels|xen|hyper-v/i.test(biosInfo)) {
      return true;
    }
    const videoInfo = regQuery(
      'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0000',
      ['/v', 'DriverDesc'],
    );
    if (/virtualbox|vbox|vmware|basic display|standard vga|microsoft basic|qxl|virtio|cirrus|parallels/i.test(videoInfo)) {
      return true;
    }
  } catch {}
  return false;
}

const isVirtualOrBasicDisplay = !isOpenWABrowserHost && detectVirtualOrBasicGraphics();

let config = null;
let deviceApiManager = null;
let OPENWA_API_KEY = '';
let backgroundService = null;
let pdfIntakeService = null;
let gotSingleInstanceLock = true;
let activeOpenwaPort = 2785;
let waServerProcess = null;
let waShuttingDown = false;
let stopAllForUpdate = null;

async function stopLocalOpenWAServer() {
  if (!waServerProcess || waShuttingDown) return;
  waShuttingDown = true;

  const proc = waServerProcess;
  waServerProcess = null;
  await stopOpenWAServerGracefully(proc, { port: activeOpenwaPort, apiKey: OPENWA_API_KEY });
}

if (!isOpenWABrowserHost) {
  if (isVirtualOrBasicDisplay) {
    // VirtualBox / VM / Basic VGA drivers deadlock DWM and freeze the guest OS under hardware D3D11/GPU drivers.
    // Keep threaded compositor enabled (no --disable-gpu-compositing) so all animations still render smoothly.
    if (typeof app.disableHardwareAcceleration === 'function') {
      app.disableHardwareAcceleration();
    }
    app.commandLine.appendSwitch('disable-gpu');
    app.commandLine.appendSwitch('no-sandbox');
    app.commandLine.appendSwitch('disable-features', 'Vulkan,CanvasOopRasterization');
  } else {
    // Physical Windows 7 PCs with real GPUs keep full GPU compositing enabled for 60fps smooth animations.
    applyBackgroundCommandLineSwitches(app);
    app.commandLine.appendSwitch('disable-gpu-sandbox');
  }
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
  pdfIntakeService = createPdfIntakeService({ ipcMain, dialog, BrowserWindow, shell });

  activeOpenwaPort = 2785;
  OPENWA_API_KEY = resolveOpenWAKey(deviceApiManager, app.getPath('userData'));
  process.env.OPENWA_API_KEY = OPENWA_API_KEY;
  registerRuntimeIpc(ipcMain, {
    getApiKey: () => OPENWA_API_KEY,
    getServerUrl: () => `http://localhost:${activeOpenwaPort}`,
    hasCustomWindowControls: () => USE_CUSTOM_WINDOW_FRAME,
  });
  registerWindowControlIpc(ipcMain, BrowserWindow);
  backgroundService.registerIpc();
  pdfIntakeService.registerIpc();
  ({ stopAllForUpdate } = registerAppShutdownLifecycle({
    app,
    powerMonitor,
    backgroundService,
    pdfIntakeService,
    hasActiveServer: () => Boolean(waServerProcess && !waShuttingDown),
    stopServer: stopLocalOpenWAServer,
    logPrefix: '[Electron Win7]',
  }));
  registerUpdateIpc(ipcMain, {
    app,
    shell,
    stopServer: stopAllForUpdate,
  });
}

const DESKTOP_EXPORT_ROOT = path.join('D:\\', 'Shreenath Files');
const DESKTOP_PDF_FOLDER = path.join(DESKTOP_EXPORT_ROOT, 'Pdf');
const DESKTOP_BACKUP_FOLDER = path.join(DESKTOP_EXPORT_ROOT, 'Backup');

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
}

// ========== End Device API Handlers ==========

function createWindow({ show = true } = {}) {
  Menu.setApplicationMenu(null);
  const workAreaSize = screen?.getPrimaryDisplay?.()?.workAreaSize;
  const initialWidth = workAreaSize?.width ? Math.min(1200, Math.max(640, workAreaSize.width - 16)) : 1200;
  const initialHeight = workAreaSize?.height ? Math.min(800, Math.max(480, workAreaSize.height - 16)) : 800;
  const winOpts = buildCustomWindowOptions({ useCustomFrame: USE_CUSTOM_WINDOW_FRAME, nativeTheme });
  if (workAreaSize?.width) winOpts.minWidth = Math.min(1080, Math.max(640, workAreaSize.width - 16));
  if (workAreaSize?.height) winOpts.minHeight = Math.min(620, Math.max(480, workAreaSize.height - 16));
  const win = new BrowserWindow({
    width: initialWidth,
    height: initialHeight,
    show: false,
    autoHideMenuBar: true,
    ...winOpts,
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

  if (show) {
    let revealed = false;
    const revealWindow = () => {
      if (revealed || win.isDestroyed()) return;
      revealed = true;
      try {
        win.webContents.setBackgroundThrottling?.(false);
      } catch {}
      if (!win.isVisible()) {
        win.show();
      }
      win.focus();
    };
    win.once('ready-to-show', revealWindow);
    const showFallbackTimer = setTimeout(revealWindow, 1500);
    showFallbackTimer.unref?.();
    win.once('closed', () => clearTimeout(showFallbackTimer));
  }

  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  let lastCrashReloadAt = 0;

  win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error('[Electron Win7] did-fail-load:', errorCode, errorDescription, validatedURL);
  });
  win.webContents.on('render-process-gone', (_event, details) => {
    console.error('[Electron Win7] render-process-gone:', details?.reason, details?.exitCode);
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
    console.warn('[Electron Win7] BrowserWindow became unresponsive');
  });

  win.webContents.on('dom-ready', () => {
    const injectScript = isVirtualOrBasicDisplay
      ? "document.documentElement.dataset.win7='true';document.documentElement.dataset.win7Vm='true';"
      : "document.documentElement.dataset.win7='true';";
    win.webContents.executeJavaScript(injectScript).catch(() => {});
  });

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
    const autoBackupCfg = getAutoBackupConfig(app);
    void pruneOldBackups(
      autoBackupCfg.effectiveFolder,
      autoBackupCfg.retentionDays,
      autoBackupCfg.hour,
      autoBackupCfg.minute,
    );

    const { prepareOpenWAServerTarget } = require('./openwa-health.cjs');
    const diskKey = readOpenWADiskApiKey([app.getPath('userData'), path.join(__dirname, '..', 'OpenWA')]);
    let openwaTarget = { alreadyRunning: false, port: 2785 };
    try {
      openwaTarget = await Promise.race([
        prepareOpenWAServerTarget({
          preferredPort: 2785,
          isHealthyFn: isOpenWAHealthy,
          stopFn: stopOpenWAServerGracefully,
          apiKey: OPENWA_API_KEY,
          candidateKeys: diskKey ? [diskKey] : [],
          logPrefix: '[Electron Win7]',
        }),
        new Promise((resolve) => setTimeout(() => resolve({ alreadyRunning: false, port: 2785 }), 3500)),
      ]);
    } catch (err) {
      console.warn('[Electron Win7] Port resolution fallback:', err?.message || err);
    }
    activeOpenwaPort = openwaTarget.port;

    const startHidden =
      isStartupHiddenLaunch(process.argv, app) && backgroundService.getPublicSettings().runInBackground;
    const mainWin = createWindow({ show: !startHidden });

    app.on('activate', function () {
      if (BrowserWindow.getAllWindows().length === 0) createWindow({ show: true });
      else backgroundService.showMainWindow();
    });

    // Let the main UI finish painting first (or let Windows 7 finish desktop login when started silently to tray)
    // so low-spec Win7 systems never stall on OpenWA + browser startup.
    await new Promise((resolve) => {
      let settled = false;
      const postPaintDelayMs = startHidden ? 5500 : 900;
      const maxWaitMs = startHidden ? 7500 : 2500;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(fallbackTimer);
        const delayTimer = setTimeout(resolve, postPaintDelayMs);
        delayTimer.unref?.();
      };
      const fallbackTimer = setTimeout(done, maxWaitMs);
      fallbackTimer.unref?.();
      if (mainWin && !mainWin.isDestroyed()) {
        mainWin.webContents.once('did-finish-load', done);
      } else {
        done();
      }
    });
    if (waShuttingDown || backgroundService.isQuitting()) return;

    try {
      const runtimeInfo = getSystemRuntimeInfo();
      const destOpenWAFolder = path.join(app.getPath('userData'), 'OpenWA');
      const dataFolder = path.join(app.getPath('userData'), 'OpenWA_Data');
      ensureDirectorySync(dataFolder);

      const logFileDir = path.join(app.getPath('userData'), 'logs');
      const logFilePath = prepareOpenWALogFile(logFileDir, fs);

      if (openwaTarget.alreadyRunning) {
        console.log(`[Electron Win7] Reusing existing healthy OpenWA server on port ${activeOpenwaPort}.`);
      } else {
        const targetCwd = path.join(__dirname, '..', 'OpenWA');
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
        console.log('[Electron Win7] OpenWA Target Port:', activeOpenwaPort);

        const childEnv = {
          ...buildOpenWAEnv({
            dataFolder,
            apiKey: OPENWA_API_KEY,
            port: String(activeOpenwaPort),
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

        // Fork the server process using child_process (Electron 22 compatible)
        const { fork } = require('child_process');
        waServerProcess = fork(launchTarget, [], {
          silent: true,
          env: childEnv,
          cwd: resolvedCwd,
        });

        let logStream = null;
        try {
          logStream = fs.createWriteStream(logFilePath, { flags: 'a' });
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
            const isHealthy = await config.verifyOpenWAServer(activeOpenwaPort, 5);
            if (!isHealthy) {
              console.error('[Electron] OpenWA server failed startup verification');
              writeLogLine('[VERIFICATION FAILED] OpenWA server did not respond to health check\n');
            }
          } catch (err) {
            console.error('[Electron] Error verifying OpenWA server:', err.message);
          }
        }, 20000);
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

  app.on('window-all-closed', function () {
    if (backgroundService.shouldKeepAliveInBackground()) return;
    if (process.platform !== 'darwin') app.quit();
  });
}
