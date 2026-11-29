const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');

function getDocumentsShreenathFolder(app) {
  try {
    return path.join(app.getPath('documents'), 'Shreenath Auto');
  } catch {
    return path.join(process.env.USERPROFILE || 'C:\\', 'Documents', 'Shreenath Auto');
  }
}

function parseBackupTimestamp(fileName, fallbackMtimeMs) {
  const dateMatch = fileName.match(/(\d{4}-\d{2}-\d{2})/);
  if (dateMatch) {
    // Parse at local 17:00 (scheduled daily backup hour) so 7-day retention aligns with local daily cycle
    const localFivePm = new Date(`${dateMatch[1]}T17:00:00`).getTime();
    if (!Number.isNaN(localFivePm)) {
      return localFivePm;
    }
  }
  return fallbackMtimeMs;
}

/**
 * Retains only the most recent `maxDays` daily backups in `folderPath`,
 * automatically deleting any files older than `maxDays` days or beyond count limit.
 */
async function pruneOldBackups(folderPath, maxDays = 7) {
  try {
    if (!fs.existsSync(folderPath)) return 0;
    const entries = await fsp.readdir(folderPath, { withFileTypes: true });
    const backupFiles = [];
    const now = Date.now();
    // Allow 1-hour grace on the 7th day boundary before expiry
    const maxAgeMs = maxDays * 24 * 60 * 60 * 1000 + 60 * 60 * 1000;

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
      const fullPath = path.join(folderPath, entry.name);
      try {
        const stat = await fsp.stat(fullPath);
        backupFiles.push({
          name: entry.name,
          fullPath,
          time: parseBackupTimestamp(entry.name, stat.mtimeMs),
        });
      } catch {
        // Ignore transient locked files
      }
    }

    backupFiles.sort((a, b) => b.time - a.time);

    let deletedCount = 0;
    for (let i = 0; i < backupFiles.length; i++) {
      const file = backupFiles[i];
      const age = now - file.time;
      if (i >= maxDays || age > maxAgeMs) {
        try {
          await fsp.unlink(file.fullPath);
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

/**
 * Registers shared daily backup, manual save/restore, and PDF export IPC handlers
 * for both Windows 10/11 (main.cjs) and Windows 7 (main-win7.cjs).
 */
function registerBackupAndExportIpc({ ipcMain, dialog, BrowserWindow, app, exportPaths }) {
  const { desktopExportRoot, desktopPdfFolder, desktopBackupFolder } = exportPaths;

  ipcMain.handle('backup:save-daily', async (_event, { json }) => {
    const folder = getDocumentsShreenathFolder(app);
    await fsp.mkdir(folder, { recursive: true });

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const todayStr = `${yyyy}-${mm}-${dd}`;
    const fileName = `shreenath-auto-backup-${todayStr}.json`;
    const filePath = path.join(folder, fileName);

    await fsp.writeFile(filePath, json, 'utf8');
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
    const folder = getDocumentsShreenathFolder(app);
    await fsp.mkdir(folder, { recursive: true });
    return folder;
  });

  ipcMain.handle('backup:prompt-save-manual', async (event, { json }) => {
    const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
    const folder = getDocumentsShreenathFolder(app);
    await fsp.mkdir(folder, { recursive: true });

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

    const result =
      win && !win.isDestroyed()
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options);

    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }

    await fsp.writeFile(result.filePath, json, 'utf8');
    return {
      success: true,
      filePath: result.filePath,
      fileName: path.basename(result.filePath),
    };
  });

  ipcMain.handle('backup:prompt-restore', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
    const folder = getDocumentsShreenathFolder(app);
    await fsp.mkdir(folder, { recursive: true });

    const options = {
      title: 'Select Shreenath Auto Backup to Restore',
      defaultPath: folder,
      filters: [
        { name: 'JSON Backup', extensions: ['json'] },
        { name: 'All Files', extensions: ['*'] },
      ],
      properties: ['openFile'],
    };

    const result =
      win && !win.isDestroyed()
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { canceled: true };
    }

    const filePath = result.filePaths[0];
    const json = await fsp.readFile(filePath, 'utf8');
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

    const result =
      win && !win.isDestroyed()
        ? await dialog.showSaveDialog(win, options)
        : await dialog.showSaveDialog(options);

    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }

    await fsp.writeFile(result.filePath, Buffer.from(data));
    return {
      success: true,
      filePath: result.filePath,
      fileName: path.basename(result.filePath),
      targetFolder: path.dirname(result.filePath),
    };
  });

  ipcMain.handle('shreenath-save-files', async (_event, payload) => {
    await fsp.mkdir(desktopPdfFolder, { recursive: true });
    if (payload?.backup) {
      await fsp.mkdir(desktopBackupFolder, { recursive: true });
    }

    const result = { targetFolder: desktopExportRoot };

    if (payload?.pdf?.fileName && payload.pdf.data) {
      const pdfPath = path.join(desktopPdfFolder, payload.pdf.fileName);
      await fsp.writeFile(pdfPath, Buffer.from(payload.pdf.data));
      result.pdfPath = pdfPath;
    }

    if (payload?.backup?.fileName && payload.backup.data) {
      const backupPath = path.join(desktopBackupFolder, payload.backup.fileName);
      await fsp.writeFile(backupPath, Buffer.from(payload.backup.data));
      result.backupPath = backupPath;
    }

    return result;
  });
}

function applyBackgroundCommandLineSwitches(app) {
  try {
    app.commandLine.appendSwitch('disable-renderer-backgrounding');
    app.commandLine.appendSwitch('disable-background-timer-throttling');
  } catch {
    // ignore if called after ready
  }
}

function isStartupHiddenLaunch(argv = process.argv, app) {
  if (Array.isArray(argv) && (argv.includes('--startup') || argv.includes('--hidden'))) {
    return true;
  }
  try {
    if (process.platform === 'darwin' && app?.getLoginItemSettings?.().wasOpenedAsHidden) {
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

/**
 * Manages Windows startup registration, system tray lifecycle, hide-to-tray behavior,
 * single-instance window focus, and clean quitting across Win 7, Win 10, and Win 11.
 */
function createBackgroundService({ app, ipcMain, BrowserWindow, Tray, Menu, nativeImage, nativeTheme, baseDir }) {
  let resolvedNativeTheme = nativeTheme;
  if (!resolvedNativeTheme) {
    try {
      resolvedNativeTheme = require('electron').nativeTheme;
    } catch {
      resolvedNativeTheme = null;
    }
  }
  const settingsFilePath = path.join(app.getPath('userData'), 'background-settings.json');
  let tray = null;
  let mainWindow = null;
  let quitting = false;
  let shownTrayNotice = false;
  let currentWindowTone = resolvedNativeTheme?.shouldUseDarkColors ? 'dark' : 'light';
  let currentTrayTone = resolveInitialTrayTone();

  function resolveInitialTrayTone() {
    // Windows 7 Aero taskbar / system tray sits on dark translucent glass
    if (process.platform === 'win32' && String(os.release() || '').startsWith('6.1.')) {
      return 'dark';
    }
    return resolvedNativeTheme?.shouldUseDarkColors ? 'dark' : 'light';
  }

  const defaultSettings = {
    initialized: false,
    openAtLogin: app.isPackaged,
    runInBackground: true,
  };

  function readStoredSettings() {
    try {
      if (fs.existsSync(settingsFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(settingsFilePath, 'utf8'));
        return {
          initialized: Boolean(parsed.initialized),
          openAtLogin:
            typeof parsed.openAtLogin === 'boolean' ? parsed.openAtLogin : defaultSettings.openAtLogin,
          runInBackground:
            typeof parsed.runInBackground === 'boolean' ? parsed.runInBackground : true,
        };
      }
    } catch (err) {
      console.warn('[BackgroundService] Failed to read settings:', err?.message || err);
    }
    return { ...defaultSettings };
  }

  let settings = readStoredSettings();

  function saveStoredSettings() {
    try {
      fs.mkdirSync(path.dirname(settingsFilePath), { recursive: true });
      fs.writeFileSync(settingsFilePath, JSON.stringify(settings, null, 2), 'utf8');
    } catch (err) {
      console.warn('[BackgroundService] Failed to write settings:', err?.message || err);
    }
  }

  function applyLoginItem(enabled) {
    if (process.platform !== 'win32' && process.platform !== 'darwin') return;
    if (!app.isPackaged) {
      // Avoid writing unpackaged dev electron.exe into Windows Run key unintentionally
      return;
    }
    try {
      if (process.platform === 'win32') {
        if (enabled) {
          app.setLoginItemSettings({
            openAtLogin: true,
            path: process.execPath,
            args: ['--startup'],
          });
        } else {
          app.setLoginItemSettings({ openAtLogin: false });
          app.setLoginItemSettings({
            openAtLogin: false,
            path: process.execPath,
            args: ['--startup'],
          });
        }
      } else {
        app.setLoginItemSettings({
          openAtLogin: Boolean(enabled),
          openAsHidden: true,
        });
      }
    } catch (err) {
      console.warn('[BackgroundService] setLoginItemSettings error:', err?.message || err);
    }
  }

  function syncSettingsFromOS() {
    if (!settings.initialized) {
      settings.initialized = true;
      settings.openAtLogin = app.isPackaged;
      settings.runInBackground = true;
      saveStoredSettings();
      applyLoginItem(settings.openAtLogin);
      return;
    }

    if (app.isPackaged && process.platform === 'win32') {
      try {
        const current = app.getLoginItemSettings({
          path: process.execPath,
          args: ['--startup'],
        });
        const fallbackCurrent = app.getLoginItemSettings();
        const osEnabled = Boolean(current?.openAtLogin || fallbackCurrent?.openAtLogin);
        if (osEnabled !== settings.openAtLogin) {
          settings.openAtLogin = osEnabled;
          saveStoredSettings();
        }
      } catch {
        // Ignore on unsupported Electron/OS variants
      }
    }
  }

  function getPublicSettings() {
    return {
      openAtLogin: Boolean(settings.openAtLogin),
      runInBackground: Boolean(settings.runInBackground),
      isPackaged: Boolean(app.isPackaged),
    };
  }

  function broadcastSettings() {
    const payload = getPublicSettings();
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        try {
          win.webContents.send('background:settings-changed', payload);
        } catch {}
      }
    }
  }

  function updateSettings(partial = {}) {
    if (typeof partial.openAtLogin === 'boolean') {
      settings.openAtLogin = partial.openAtLogin;
      settings.initialized = true;
      applyLoginItem(settings.openAtLogin);
    }
    if (typeof partial.runInBackground === 'boolean') {
      settings.runInBackground = partial.runInBackground;
      settings.initialized = true;
    }
    saveStoredSettings();
    refreshTrayMenu();
    broadcastSettings();
    return getPublicSettings();
  }

  function showMainWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    try {
      if (mainWindow.isMinimized()) mainWindow.restore();
      if (!mainWindow.isVisible()) mainWindow.show();
      mainWindow.focus();
      return true;
    } catch {
      return false;
    }
  }

  function resolveIconAssetPath(fileName) {
    const candidates = [
      process.resourcesPath ? path.join(process.resourcesPath, fileName) : '',
      path.join(baseDir, '..', 'dist', fileName),
      path.join(baseDir, '..', 'build', fileName),
    ].filter(Boolean);
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return '';
  }

  function loadNativeImage(candidates) {
    for (const candidate of candidates) {
      if (!candidate || !fs.existsSync(candidate)) continue;
      try {
        const img = candidate.toLowerCase().endsWith('.png')
          ? nativeImage.createFromBuffer(fs.readFileSync(candidate))
          : nativeImage.createFromPath(candidate);
        if (img && !img.isEmpty()) {
          return img;
        }
      } catch {}
    }
    return nativeImage.createEmpty();
  }

  function getWindowIconPath(tone = currentWindowTone) {
    const suffix = tone === 'dark' ? 'small-dark' : 'small-light';
    return (
      resolveIconAssetPath(`${suffix}.ico`) ||
      resolveIconAssetPath(`${suffix}.png`) ||
      resolveIconAssetPath('icon.ico') ||
      path.join(baseDir, '..', 'dist', 'icon.ico')
    );
  }

  function resolveTrayImage(tone = currentTrayTone) {
    const suffix = tone === 'dark' ? 'small-dark' : 'small-light';
    const candidates = [
      resolveIconAssetPath(`${suffix}.png`),
      resolveIconAssetPath(`${suffix}.ico`),
      resolveIconAssetPath('icon.ico'),
      resolveIconAssetPath('icon.png'),
    ];
    return loadNativeImage(candidates);
  }

  function refreshTrayIcon() {
    if (!tray || tray.isDestroyed()) return;
    try {
      tray.setImage(resolveTrayImage(currentTrayTone));
    } catch {}
  }

  function applyWindowThemeIcon(win = mainWindow) {
    if (!win || win.isDestroyed() || typeof win.setIcon !== 'function') return;
    try {
      const iconPath = getWindowIconPath(currentWindowTone);
      if (iconPath && process.platform === 'win32' && iconPath.toLowerCase().endsWith('.ico')) {
        win.setIcon(iconPath);
        return;
      }
      const img = loadNativeImage([iconPath]);
      if (img && !img.isEmpty()) {
        win.setIcon(img);
      } else if (iconPath) {
        win.setIcon(iconPath);
      }
    } catch {}
  }

  function refreshSystemTaskbarTone() {
    if (process.platform !== 'win32') return;
    // Windows 7 taskbar/notification area uses dark translucent glass
    if (String(os.release() || '').startsWith('6.1.')) {
      currentTrayTone = 'dark';
      refreshTrayIcon();
      return;
    }
    try {
      execFile(
        'reg.exe',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'SystemUsesLightTheme'],
        { windowsHide: true, timeout: 1500 },
        (err, stdout) => {
          if (err || !stdout) {
            const fallbackTone = resolvedNativeTheme?.shouldUseDarkColors ? 'dark' : 'light';
            if (fallbackTone !== currentTrayTone) {
              currentTrayTone = fallbackTone;
              refreshTrayIcon();
            }
            return;
          }
          const match = String(stdout).match(/SystemUsesLightTheme\s+REG_DWORD\s+0x([0-9a-fA-F]+)/i);
          if (!match) return;
          const isLightTaskbar = parseInt(match[1], 16) === 1;
          const nextTone = isLightTaskbar ? 'light' : 'dark';
          if (nextTone !== currentTrayTone) {
            currentTrayTone = nextTone;
            refreshTrayIcon();
          }
        },
      );
    } catch {}
  }

  function setWindowTheme({ theme, resolvedTheme } = {}) {
    if (resolvedNativeTheme && (theme === 'light' || theme === 'dark' || theme === 'system')) {
      try {
        resolvedNativeTheme.themeSource = theme;
      } catch {}
    }
    if (resolvedTheme === 'light' || resolvedTheme === 'dark') {
      currentWindowTone = resolvedTheme;
    } else if (resolvedNativeTheme) {
      currentWindowTone = resolvedNativeTheme.shouldUseDarkColors ? 'dark' : 'light';
    }
    applyWindowThemeIcon(mainWindow);
    refreshSystemTaskbarTone();
  }

  function refreshTrayMenu() {
    if (!tray || tray.isDestroyed()) return;
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Open Shreenath Auto',
        click: () => showMainWindow(),
      },
      { type: 'separator' },
      {
        label: 'Background: Reminders · PDF Scan · 5 PM Backup',
        enabled: false,
      },
      {
        label: 'Start with Windows',
        type: 'checkbox',
        checked: Boolean(settings.openAtLogin),
        click: (item) => updateSettings({ openAtLogin: Boolean(item.checked) }),
      },
      {
        label: 'Keep running in background when closed',
        type: 'checkbox',
        checked: Boolean(settings.runInBackground),
        click: (item) => updateSettings({ runInBackground: Boolean(item.checked) }),
      },
      { type: 'separator' },
      {
        label: 'Quit Shreenath Auto',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]);
    tray.setContextMenu(contextMenu);
  }

  function ensureTray() {
    if (tray && !tray.isDestroyed()) return tray;
    try {
      const iconImg = resolveTrayImage(currentTrayTone);
      tray = new Tray(iconImg);
      tray.setToolTip('Shreenath Auto — Running in background');
      refreshTrayMenu();
      tray.on('click', () => showMainWindow());
      tray.on('double-click', () => showMainWindow());
      refreshSystemTaskbarTone();
      return tray;
    } catch (err) {
      console.warn('[BackgroundService] Could not create system tray icon:', err?.message || err);
      tray = null;
      return null;
    }
  }

  function attachWindow(win) {
    mainWindow = win;
    applyWindowThemeIcon(win);
    try {
      win.webContents.setBackgroundThrottling?.(false);
    } catch {}

    win.on('close', (event) => {
      if (quitting || !settings.runInBackground) return;
      const activeTray = ensureTray();
      if (!activeTray) return;

      event.preventDefault();
      win.hide();

      if (!shownTrayNotice && process.platform === 'win32') {
        shownTrayNotice = true;
        try {
          activeTray.displayBalloon({
            iconType: 'info',
            title: 'Shreenath Auto is running in the background',
            content:
              'Auto-reminders, PDF policy scanning, and daily 5:00 PM backups stay active. Click the tray icon to reopen.',
          });
        } catch {
          // Ignore balloon failure on older shells
        }
      }
    });

    win.on('closed', () => {
      if (mainWindow === win) {
        mainWindow = null;
      }
      if ((quitting || !settings.runInBackground || !tray) && process.platform !== 'darwin') {
        app.quit();
      }
    });
  }

  function registerIpc() {
    ipcMain.handle('background:get-settings', () => getPublicSettings());
    ipcMain.handle('background:set-settings', (_event, partial) => updateSettings(partial));
    ipcMain.on('app:set-theme-mode', (_event, payload) => setWindowTheme(payload || {}));
    if (resolvedNativeTheme && typeof resolvedNativeTheme.on === 'function') {
      resolvedNativeTheme.on('updated', () => refreshSystemTaskbarTone());
    }
    refreshSystemTaskbarTone();
  }

  return {
    syncSettingsFromOS,
    getPublicSettings,
    updateSettings,
    getWindowIconPath,
    setWindowTheme,
    shouldKeepAliveInBackground: () => !quitting && Boolean(settings.runInBackground) && Boolean(tray && !tray.isDestroyed()),
    markQuitting: () => {
      quitting = true;
    },
    isQuitting: () => quitting,
    destroyTray: () => {
      if (tray && !tray.isDestroyed()) {
        try {
          tray.destroy();
        } catch {}
      }
      tray = null;
    },
    ensureTray,
    attachWindow,
    showMainWindow,
    registerIpc,
  };
}

module.exports = {
  getDocumentsShreenathFolder,
  pruneOldBackups,
  registerBackupAndExportIpc,
  applyBackgroundCommandLineSwitches,
  isStartupHiddenLaunch,
  createBackgroundService,
};
