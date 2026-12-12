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

function getAutoBackupConfigPath(app) {
  return path.join(app.getPath('userData'), 'auto-backup-config.json');
}

function normalizeAutoBackupConfig(app, raw = {}) {
  const defaultFolder = getDocumentsShreenathFolder(app);
  const folderPath = typeof raw.folderPath === 'string' ? raw.folderPath.trim() : '';
  const hour = Number.isFinite(raw.hour) ? Math.max(0, Math.min(23, Math.trunc(raw.hour))) : 17;
  const minute = Number.isFinite(raw.minute) ? Math.max(0, Math.min(59, Math.trunc(raw.minute))) : 0;
  const retentionDays = Number.isFinite(raw.retentionDays)
    ? Math.max(1, Math.min(365, Math.trunc(raw.retentionDays)))
    : 7;
  return {
    folderPath,
    effectiveFolder: folderPath || defaultFolder,
    defaultFolder,
    hour,
    minute,
    retentionDays,
  };
}

function getAutoBackupConfig(app) {
  try {
    const filePath = getAutoBackupConfigPath(app);
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      return normalizeAutoBackupConfig(app, parsed);
    }
  } catch (err) {
    console.warn('[Electron Backup] Failed to read auto-backup config:', err?.message || err);
  }
  return normalizeAutoBackupConfig(app, {});
}

function saveAutoBackupConfig(app, partial = {}) {
  const current = getAutoBackupConfig(app);
  const merged = normalizeAutoBackupConfig(app, {
    folderPath: typeof partial.folderPath === 'string' ? partial.folderPath : current.folderPath,
    hour: partial.hour !== undefined ? partial.hour : current.hour,
    minute: partial.minute !== undefined ? partial.minute : current.minute,
    retentionDays: partial.retentionDays !== undefined ? partial.retentionDays : current.retentionDays,
  });
  try {
    const filePath = getAutoBackupConfigPath(app);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(
      filePath,
      JSON.stringify(
        {
          folderPath: merged.folderPath,
          hour: merged.hour,
          minute: merged.minute,
          retentionDays: merged.retentionDays,
        },
        null,
        2,
      ),
      'utf8',
    );
  } catch (err) {
    console.warn('[Electron Backup] Failed to write auto-backup config:', err?.message || err);
  }
  return merged;
}

function parseBackupTimestamp(fileName, fallbackMtimeMs, backupHour = 17, backupMinute = 0) {
  const dateMatch = fileName.match(/(\d{4}-\d{2}-\d{2})/);
  if (dateMatch) {
    const hh = String(Math.max(0, Math.min(23, Math.trunc(backupHour)))).padStart(2, '0');
    const mm = String(Math.max(0, Math.min(59, Math.trunc(backupMinute)))).padStart(2, '0');
    const localSlot = new Date(`${dateMatch[1]}T${hh}:${mm}:00`).getTime();
    if (!Number.isNaN(localSlot)) {
      return localSlot;
    }
  }
  return fallbackMtimeMs;
}

/**
 * Retains only the most recent `maxDays` daily backups in `folderPath`,
 * automatically deleting any files older than `maxDays` days or beyond count limit.
 */
async function pruneOldBackups(folderPath, maxDays = 7, backupHour = 17, backupMinute = 0) {
  try {
    if (!fs.existsSync(folderPath)) return 0;
    const effectiveMaxDays = Number.isFinite(maxDays) ? Math.max(1, Math.min(365, Math.trunc(maxDays))) : 7;
    const entries = await fsp.readdir(folderPath, { withFileTypes: true });
    const backupFiles = [];
    const now = Date.now();
    // Allow 1-hour grace on the retention boundary before expiry
    const maxAgeMs = effectiveMaxDays * 24 * 60 * 60 * 1000 + 60 * 60 * 1000;

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue;
      const fullPath = path.join(folderPath, entry.name);
      try {
        const stat = await fsp.stat(fullPath);
        backupFiles.push({
          name: entry.name,
          fullPath,
          time: parseBackupTimestamp(entry.name, stat.mtimeMs, backupHour, backupMinute),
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
      if (i >= effectiveMaxDays || age > maxAgeMs) {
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

  ipcMain.handle('backup:get-auto-config', () => getAutoBackupConfig(app));

  ipcMain.handle('backup:set-auto-config', (_event, partial) => saveAutoBackupConfig(app, partial || {}));

  ipcMain.handle('backup:select-auto-folder', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
    const cfg = getAutoBackupConfig(app);
    await fsp.mkdir(cfg.effectiveFolder, { recursive: true });
    const options = {
      title: 'Select Daily Auto-Backup Folder',
      defaultPath: cfg.effectiveFolder,
      properties: ['openDirectory', 'createDirectory'],
    };
    const result =
      win && !win.isDestroyed()
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths || !result.filePaths.length) {
      return { canceled: true };
    }
    return { folderPath: result.filePaths[0] };
  });

  ipcMain.handle('backup:save-daily', async (_event, payload = {}) => {
    const json = typeof payload.json === 'string' ? payload.json : '';
    const cfg = saveAutoBackupConfig(app, {
      ...(typeof payload.folderPath === 'string' ? { folderPath: payload.folderPath } : {}),
      ...(payload.hour !== undefined ? { hour: payload.hour } : {}),
      ...(payload.minute !== undefined ? { minute: payload.minute } : {}),
      ...(payload.retentionDays !== undefined ? { retentionDays: payload.retentionDays } : {}),
    });
    const folder = cfg.effectiveFolder;
    await fsp.mkdir(folder, { recursive: true });

    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const todayStr = `${yyyy}-${mm}-${dd}`;
    const fileName = `shreenath-auto-backup-${todayStr}.json`;
    const filePath = path.join(folder, fileName);

    await fsp.writeFile(filePath, json, 'utf8');
    const deletedCount = await pruneOldBackups(folder, cfg.retentionDays, cfg.hour, cfg.minute);

    return {
      success: true,
      folder,
      filePath,
      fileName,
      deletedCount,
    };
  });

  ipcMain.handle('backup:get-auto-folder', async () => {
    const cfg = getAutoBackupConfig(app);
    await fsp.mkdir(cfg.effectiveFolder, { recursive: true });
    return cfg.effectiveFolder;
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
    if (process.platform === 'win32') {
      // Keep Windows text rasterized cleanly by Skia CPU/ClearType while keeping GPU compositing enabled so modals/popovers animate smoothly at 60Hz/120Hz.
      app.commandLine.appendSwitch('disable-gpu-rasterization');
      app.commandLine.appendSwitch('disable-features', 'CanvasOopRasterization');
    }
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
  let currentWindowTone = resolvedNativeTheme?.shouldUseDarkColors ? 'dark' : 'light';
  let currentTrayTone = resolveInitialTrayTone();

  function isWindows7Shell() {
    return process.platform === 'win32' && String(os.release() || '').startsWith('6.1.');
  }

  function queryWindowsSystemUsesLightThemeSync() {
    if (process.platform !== 'win32') return null;
    if (isWindows7Shell()) return false;
    try {
      const { execFileSync } = require('child_process');
      const stdout = execFileSync(
        'reg.exe',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'SystemUsesLightTheme'],
        { encoding: 'utf8', windowsHide: true, timeout: 1200 },
      );
      const match = String(stdout).match(/SystemUsesLightTheme\s+REG_DWORD\s+0x([0-9a-fA-F]+)/i);
      if (match) {
        return parseInt(match[1], 16) === 1;
      }
    } catch {}
    return null;
  }

  function resolveInitialTrayTone() {
    // Windows 7 Aero taskbar / system tray sits on dark translucent glass
    if (isWindows7Shell()) {
      return 'dark';
    }
    const systemLight = queryWindowsSystemUsesLightThemeSync();
    if (typeof systemLight === 'boolean') {
      return systemLight ? 'light' : 'dark';
    }
    return resolvedNativeTheme?.shouldUseDarkColors ? 'dark' : 'light';
  }

  const defaultSettings = {
    initialized: false,
    openAtLogin: app.isPackaged,
    runInBackground: true,
    shownTrayNotice: false,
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
          shownTrayNotice: Boolean(parsed.shownTrayNotice),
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

  function setWindowThrottled(win, throttled) {
    if (
      !win ||
      (typeof win.isDestroyed === 'function' && win.isDestroyed()) ||
      !win.webContents ||
      (typeof win.webContents.isDestroyed === 'function' && win.webContents.isDestroyed())
    ) {
      return;
    }
    try {
      win.webContents.setBackgroundThrottling?.(Boolean(throttled));
    } catch {}
  }

  function showMainWindow() {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    try {
      // Always unthrottle before restoring/showing so every opening animation plays at full framerate.
      setWindowThrottled(mainWindow, false);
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
      path.join(baseDir, '..', 'build', fileName),
      path.join(baseDir, '..', 'dist', fileName),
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

  function parseIcoEntries(icoBuffer) {
    if (!Buffer.isBuffer(icoBuffer) || icoBuffer.length < 6) return [];
    const count = icoBuffer.readUInt16LE(4);
    const entries = [];
    for (let i = 0; i < count; i++) {
      const dirOff = 6 + i * 16;
      if (dirOff + 16 > icoBuffer.length) break;
      const width = icoBuffer[dirOff] || 256;
      const bytesInRes = icoBuffer.readUInt32LE(dirOff + 8);
      const imageOffset = icoBuffer.readUInt32LE(dirOff + 12);
      if (imageOffset + bytesInRes > icoBuffer.length) continue;
      entries.push({
        width,
        dirEntry: Buffer.from(icoBuffer.subarray(dirOff, dirOff + 16)),
        data: Buffer.from(icoBuffer.subarray(imageOffset, imageOffset + bytesInRes)),
      });
    }
    return entries;
  }

  function getPrimaryDisplayScaleFactor() {
    try {
      const { screen } = require('electron');
      const factor = screen?.getPrimaryDisplay?.()?.scaleFactor;
      return Number.isFinite(factor) && factor > 0 ? factor : 1;
    } catch {
      return 1;
    }
  }

  /**
   * Produces a composite multi-resolution `.ico` where small titlebar entries (`ICON_SMALL`)
   * match the app window frame tone and larger entries (`ICON_BIG` for Task View / Alt+Tab)
   * match the Windows system shell tone (`SystemUsesLightTheme`).
   */
  function resolveCompositeWindowIconPath(windowTone, systemTone) {
    const fallbackPath = getWindowIconPath(windowTone);
    if (
      process.platform !== 'win32' ||
      isWindows7Shell() ||
      windowTone === systemTone
    ) {
      return fallbackPath;
    }

    const smallSrcPath = getWindowIconPath(windowTone);
    const bigSrcPath = getWindowIconPath(systemTone);
    if (!smallSrcPath || !bigSrcPath || !fs.existsSync(smallSrcPath) || !fs.existsSync(bigSrcPath)) {
      return fallbackPath;
    }

    const scale = getPrimaryDisplayScaleFactor();
    const maxSmallPx = Math.max(16, Math.round(16 * scale));
    const scaleKey = String(Math.round(scale * 100));
    const cacheDir = path.join(app.getPath('userData'), 'icons');
    const outPath = path.join(cacheDir, `small-win-${windowTone}-os-${systemTone}-${scaleKey}.ico`);

    try {
      const smallEntries = parseIcoEntries(fs.readFileSync(smallSrcPath));
      const bigEntries = parseIcoEntries(fs.readFileSync(bigSrcPath));
      if (smallEntries.length === 0 || bigEntries.length === 0) {
        return fallbackPath;
      }

      const bigByWidth = new Map(bigEntries.map((entry) => [entry.width, entry]));
      const chosen = smallEntries.map((entry) => {
        if (entry.width <= maxSmallPx) return entry;
        return bigByWidth.get(entry.width) || entry;
      });

      const header = Buffer.alloc(6);
      header.writeUInt16LE(0, 0);
      header.writeUInt16LE(1, 2);
      header.writeUInt16LE(chosen.length, 4);

      let offset = 6 + chosen.length * 16;
      const dirBuffers = [];
      const dataBuffers = [];
      for (const item of chosen) {
        const dir = Buffer.from(item.dirEntry);
        dir.writeUInt32LE(item.data.length, 8);
        dir.writeUInt32LE(offset, 12);
        offset += item.data.length;
        dirBuffers.push(dir);
        dataBuffers.push(item.data);
      }

      fs.mkdirSync(cacheDir, { recursive: true });
      fs.writeFileSync(outPath, Buffer.concat([header, ...dirBuffers, ...dataBuffers]));
      return outPath;
    } catch {
      return fallbackPath;
    }
  }

  function applyWindowThemeIcon(win = mainWindow) {
    if (!win || win.isDestroyed() || typeof win.setIcon !== 'function') return;
    try {
      const iconPath =
        typeof win.setAppDetails === 'function'
          ? resolveCompositeWindowIconPath(currentWindowTone, currentTrayTone)
          : getWindowIconPath(currentWindowTone);
      if (iconPath && process.platform === 'win32' && iconPath.toLowerCase().endsWith('.ico')) {
        win.setIcon(iconPath);
      } else {
        const img = loadNativeImage([iconPath]);
        if (img && !img.isEmpty()) {
          win.setIcon(img);
        } else if (iconPath) {
          win.setIcon(iconPath);
        }
      }

      // Override Windows 10/11 Taskbar grouping icon so the running taskbar button displays
      // the crisp small theme-matched glyph instead of the Start Menu .lnk's square icon.
      if (process.platform === 'win32' && !isWindows7Shell() && typeof win.setAppDetails === 'function') {
        const taskbarIconPath = getWindowIconPath(currentTrayTone);
        if (taskbarIconPath) {
          win.setAppDetails({
            appId: `com.shreenath.auto.desktop.taskbar.${currentTrayTone}`,
            appIconPath: taskbarIconPath,
            appIconIndex: 0,
            relaunchCommand: `"${process.execPath}"`,
            relaunchDisplayName: 'Shreenath Auto',
          });
        }
      }
    } catch {}
  }

  function refreshSystemTaskbarTone() {
    if (process.platform !== 'win32') return;
    // Windows 7 Aero taskbar / notification area sits on dark translucent glass
    if (isWindows7Shell()) {
      if (currentTrayTone !== 'dark') {
        currentTrayTone = 'dark';
        refreshTrayIcon();
      }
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
              applyWindowThemeIcon(mainWindow);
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
            applyWindowThemeIcon(mainWindow);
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

  function isWindowInactiveForThrottling(win) {
    if (!win || (typeof win.isDestroyed === 'function' && win.isDestroyed())) return true;
    const isVisible = typeof win.isVisible === 'function' ? win.isVisible() : true;
    const isMinimized = typeof win.isMinimized === 'function' ? win.isMinimized() : false;
    return !isVisible || isMinimized;
  }

  function attachWindow(win) {
    mainWindow = win;
    applyWindowThemeIcon(win);
    let idleThrottleTimer = null;

    const clearThrottleTimer = () => {
      if (idleThrottleTimer) {
        clearTimeout(idleThrottleTimer);
        idleThrottleTimer = null;
      }
    };

    const scheduleIdleThrottle = () => {
      clearThrottleTimer();
      idleThrottleTimer = setTimeout(() => {
        idleThrottleTimer = null;
        if (!win || win.isDestroyed()) return;
        if (isWindowInactiveForThrottling(win)) {
          setWindowThrottled(win, true);
        }
      }, 300);
      idleThrottleTimer.unref?.();
    };

    const markActiveWindow = () => {
      clearThrottleTimer();
      setWindowThrottled(win, false);
      refreshSystemTaskbarTone();
    };

    setWindowThrottled(win, isWindowInactiveForThrottling(win));

    win.on('focus', markActiveWindow);
    win.on('show', markActiveWindow);
    win.on('restore', markActiveWindow);
    win.on('hide', scheduleIdleThrottle);
    win.on('minimize', scheduleIdleThrottle);

    win.on('close', (event) => {
      if (quitting || !settings.runInBackground) return;
      const activeTray = ensureTray();
      if (!activeTray) return;

      event.preventDefault();
      win.hide();
      scheduleIdleThrottle();

      if (!settings.shownTrayNotice && process.platform === 'win32') {
        settings.shownTrayNotice = true;
        saveStoredSettings();
        try {
          activeTray.displayBalloon({
            iconType: 'info',
            title: 'Shreenath Auto is running in the background',
            content:
              'Auto-reminders, PDF policy scanning, and scheduled daily backups stay active. Click the tray icon to reopen.',
          });
        } catch {
          // Ignore balloon failure on older shells
        }
      }
    });

    win.on('closed', () => {
      clearThrottleTimer();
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
  getAutoBackupConfig,
  pruneOldBackups,
  registerBackupAndExportIpc,
  applyBackgroundCommandLineSwitches,
  isStartupHiddenLaunch,
  createBackgroundService,
};
