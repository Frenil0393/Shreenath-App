const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

/**
 * Shared Electron PDF intake service for both Windows 10/11 (main.cjs) and
 * Windows 7 (main-win7.cjs). Avoids re-reading entire folders by serving
 * lightweight metadata first and reading/emitting only new or modified PDFs.
 */
function createPdfIntakeService({ ipcMain, dialog, BrowserWindow, shell }) {
  let activeWatcher = null;
  let activeFolder = null;
  let pollInterval = null;
  let lastDirMtimeMs = 0;
  const knownFiles = new Map(); // lowerFileName -> `${size}:${mtimeMs}`
  const pendingTimers = new Map(); // lowerFileName -> timeout handle

  const toArrayBuffer = (buf) =>
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

  async function listPdfMetadata(folderPath) {
    if (!folderPath || !fs.existsSync(folderPath)) return [];
    const entries = await fsp.readdir(folderPath, { withFileTypes: true });
    const results = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.pdf')) continue;
      const fullPath = path.join(folderPath, entry.name);
      try {
        const stat = await fsp.stat(fullPath);
        results.push({
          name: entry.name,
          fullPath,
          size: stat.size,
          mtimeMs: Math.round(stat.mtimeMs),
        });
      } catch {
        // Ignore transient locked or deleted files during folder listing
      }
    }
    return results;
  }

  async function waitForStablePdf(fullPath, maxAttempts = 12, intervalMs = 250) {
    let lastSig = '';
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (!fs.existsSync(fullPath)) return null;
      try {
        const stat = await fsp.stat(fullPath);
        const sig = `${stat.size}:${Math.round(stat.mtimeMs)}`;
        if (stat.size > 0 && sig === lastSig) {
          return stat;
        }
        lastSig = sig;
      } catch {
        // File might still be exclusively locked while writing
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    try {
      const stat = await fsp.stat(fullPath);
      return stat.size > 0 ? stat : null;
    } catch {
      return null;
    }
  }

  function clearPendingTimers() {
    for (const timer of pendingTimers.values()) {
      clearTimeout(timer);
    }
    pendingTimers.clear();
  }

  function stopWatcher() {
    clearPendingTimers();
    if (pollInterval) {
      clearInterval(pollInterval);
      pollInterval = null;
    }
    if (activeWatcher) {
      try {
        activeWatcher.close();
      } catch {
        // ignore close errors
      }
      activeWatcher = null;
    }
    activeFolder = null;
    lastDirMtimeMs = 0;
    knownFiles.clear();
  }

  async function emitIfNewOrChanged(win, folderPath, fileName) {
    if (!fileName || !fileName.toLowerCase().endsWith('.pdf')) return;
    if (activeFolder !== folderPath) return;

    const fullPath = path.join(folderPath, fileName);
    const stat = await waitForStablePdf(fullPath);
    if (!stat || activeFolder !== folderPath) return;

    const key = fileName.toLowerCase();
    const signature = `${stat.size}:${Math.round(stat.mtimeMs)}`;
    if (knownFiles.get(key) === signature) {
      return;
    }

    try {
      const buffer = await fsp.readFile(fullPath);
      if (buffer.length === 0 || activeFolder !== folderPath) return;
      knownFiles.set(key, signature);

      if (win && !win.isDestroyed()) {
        win.webContents.send('pdf-intake:new-file', {
          name: fileName,
          fullPath,
          size: stat.size,
          mtimeMs: Math.round(stat.mtimeMs),
          buffer: toArrayBuffer(buffer),
        });
      }
    } catch (readErr) {
      console.error('[Electron Watcher] Error reading new PDF:', fileName, readErr);
    }
  }

  function scheduleFileCheck(win, folderPath, fileName) {
    if (!fileName || !fileName.toLowerCase().endsWith('.pdf')) return;
    const key = fileName.toLowerCase();
    const prev = pendingTimers.get(key);
    if (prev) clearTimeout(prev);

    const timer = setTimeout(() => {
      pendingTimers.delete(key);
      void emitIfNewOrChanged(win, folderPath, fileName);
    }, 350);
    pendingTimers.set(key, timer);
  }

  async function diffDirectoryForChanges(win, folderPath) {
    if (activeFolder !== folderPath || !fs.existsSync(folderPath)) return;
    try {
      const items = await listPdfMetadata(folderPath);
      const currentKeys = new Set();
      for (const item of items) {
        const key = item.name.toLowerCase();
        currentKeys.add(key);
        const signature = `${item.size}:${item.mtimeMs}`;
        if (knownFiles.get(key) !== signature && !pendingTimers.has(key)) {
          scheduleFileCheck(win, folderPath, item.name);
        }
      }
      // Clean deleted entries so re-adding a removed filename is detected immediately
      for (const key of Array.from(knownFiles.keys())) {
        if (!currentKeys.has(key)) {
          knownFiles.delete(key);
        }
      }
    } catch (err) {
      console.warn('[Electron Watcher] Directory diff failed:', err?.message || err);
    }
  }

  function registerIpc() {
    ipcMain.handle('pdf-intake:select-folder', async (event) => {
      const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
      const options = {
        title: 'Select Insurance Policy Folder',
        properties: ['openDirectory', 'createDirectory'],
      };
      const result =
        win && !win.isDestroyed()
          ? await dialog.showOpenDialog(win, options)
          : await dialog.showOpenDialog(options);
      if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
        return null;
      }
      return result.filePaths[0];
    });

    ipcMain.handle('pdf-intake:list-folder', async (_event, folderPath) => {
      try {
        return await listPdfMetadata(folderPath);
      } catch (err) {
        console.error('[Electron] Failed to list PDF folder:', folderPath, err);
        return [];
      }
    });

    ipcMain.handle('pdf-intake:read-file', async (_event, fullPath) => {
      if (!fullPath || typeof fullPath !== 'string' || !fullPath.toLowerCase().endsWith('.pdf')) {
        return null;
      }
      if (!fs.existsSync(fullPath)) return null;
      try {
        const stat = await fsp.stat(fullPath);
        if (!stat.isFile() || stat.size === 0) return null;
        const buffer = await fsp.readFile(fullPath);
        return {
          name: path.basename(fullPath),
          fullPath,
          size: stat.size,
          mtimeMs: Math.round(stat.mtimeMs),
          buffer: toArrayBuffer(buffer),
        };
      } catch (err) {
        console.error('[Electron] Failed to read PDF file:', fullPath, err);
        return null;
      }
    });

    ipcMain.handle('pdf-intake:scan-folder', async (_event, folderPath) => {
      try {
        const metadataList = await listPdfMetadata(folderPath);
        const results = [];
        for (const item of metadataList) {
          try {
            const buffer = await fsp.readFile(item.fullPath);
            results.push({
              name: item.name,
              fullPath: item.fullPath,
              size: item.size,
              mtimeMs: item.mtimeMs,
              buffer: toArrayBuffer(buffer),
            });
          } catch (err) {
            console.error('[Electron] Failed to read PDF file:', item.name, err);
          }
        }
        return results;
      } catch (err) {
        console.error('[Electron] Failed to scan folder:', folderPath, err);
        return [];
      }
    });

    ipcMain.handle('pdf-intake:start-watcher', async (event, folderPath) => {
      stopWatcher();
      if (!folderPath || !fs.existsSync(folderPath)) return false;

      activeFolder = folderPath;
      const win = BrowserWindow.fromWebContents(event.sender);

      try {
        // Seed existing PDF signatures so only subsequent additions/updates emit events
        const existing = await listPdfMetadata(folderPath);
        for (const item of existing) {
          knownFiles.set(item.name.toLowerCase(), `${item.size}:${item.mtimeMs}`);
        }
        try {
          lastDirMtimeMs = Math.round((await fsp.stat(folderPath)).mtimeMs);
        } catch {
          lastDirMtimeMs = 0;
        }

        activeWatcher = fs.watch(folderPath, (_eventType, filename) => {
          if (filename) {
            scheduleFileCheck(win, folderPath, filename);
          } else {
            // Some Windows drivers/network shares pass null filename; diff metadata only
            void diffDirectoryForChanges(win, folderPath);
          }
        });

        activeWatcher.on('error', (err) => {
          console.warn('[Electron Watcher] Watcher error:', err?.message || err);
        });

        // Lightweight directory mtime guard (45s) catches silent OS drops without churning Win7 HDDs; fs.watch handles immediate arrivals.
        pollInterval = setInterval(async () => {
          if (activeFolder !== folderPath || !fs.existsSync(folderPath)) return;
          try {
            const dirMtime = Math.round((await fsp.stat(folderPath)).mtimeMs);
            if (dirMtime !== lastDirMtimeMs) {
              lastDirMtimeMs = dirMtime;
              await diffDirectoryForChanges(win, folderPath);
            }
          } catch {
            // ignore transient stat failures
          }
        }, 45000);
        if (typeof pollInterval.unref === 'function') {
          pollInterval.unref();
        }

        return true;
      } catch (err) {
        console.error('[Electron] Failed to start folder watcher:', err);
        stopWatcher();
        return false;
      }
    });

    ipcMain.handle('pdf-intake:select-file', async (event, defaultPath) => {
      const win = BrowserWindow.fromWebContents(event.sender) || BrowserWindow.getFocusedWindow();
      const options = {
        title: 'Select Policy PDF',
        defaultPath: typeof defaultPath === 'string' && defaultPath.trim() && fs.existsSync(defaultPath)
          ? defaultPath
          : undefined,
        properties: ['openFile'],
        filters: [{ name: 'PDF Documents', extensions: ['pdf'] }],
      };
      const result =
        win && !win.isDestroyed()
          ? await dialog.showOpenDialog(win, options)
          : await dialog.showOpenDialog(options);
      if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
        return null;
      }
      const chosen = result.filePaths[0];
      if (!chosen || !chosen.toLowerCase().endsWith('.pdf') || !fs.existsSync(chosen)) {
        return null;
      }
      try {
        const stat = await fsp.stat(chosen);
        return {
          name: path.basename(chosen),
          fullPath: chosen,
          size: stat.size,
          mtimeMs: Math.round(stat.mtimeMs),
        };
      } catch {
        return { name: path.basename(chosen), fullPath: chosen, size: 0, mtimeMs: 0 };
      }
    });

    ipcMain.handle('pdf-intake:check-file', async (_event, fullPath) => {
      if (!fullPath || typeof fullPath !== 'string' || !fullPath.toLowerCase().endsWith('.pdf')) {
        return { exists: false };
      }
      if (!fs.existsSync(fullPath)) return { exists: false };
      try {
        const stat = await fsp.stat(fullPath);
        if (!stat.isFile()) return { exists: false };
        return {
          exists: true,
          name: path.basename(fullPath),
          fullPath,
          size: stat.size,
          mtimeMs: Math.round(stat.mtimeMs),
        };
      } catch {
        return { exists: false };
      }
    });

    ipcMain.handle('pdf-intake:open-file', async (_event, fullPath) => {
      if (!fullPath || typeof fullPath !== 'string' || !fullPath.toLowerCase().endsWith('.pdf')) {
        return { success: false, error: 'Invalid PDF file path.' };
      }
      if (!fs.existsSync(fullPath)) {
        return { success: false, error: 'PDF file not found on this PC.' };
      }
      if (!shell || typeof shell.openPath !== 'function') {
        return { success: false, error: 'System file launcher is unavailable.' };
      }
      try {
        const errText = await shell.openPath(fullPath);
        if (errText) {
          return { success: false, error: errText };
        }
        return { success: true };
      } catch (err) {
        return { success: false, error: err?.message || String(err) };
      }
    });

    ipcMain.handle('pdf-intake:show-in-folder', async (_event, fullPath) => {
      if (!fullPath || typeof fullPath !== 'string' || !fs.existsSync(fullPath)) {
        return { success: false, error: 'PDF file not found on this PC.' };
      }
      if (!shell || typeof shell.showItemInFolder !== 'function') {
        return { success: false, error: 'Explorer reveal is unavailable.' };
      }
      try {
        shell.showItemInFolder(fullPath);
        return { success: true };
      } catch (err) {
        return { success: false, error: err?.message || String(err) };
      }
    });

    ipcMain.handle('pdf-intake:stop-watcher', async () => {
      stopWatcher();
      return true;
    });
  }

  return {
    registerIpc,
    stopWatcher,
  };
}

module.exports = { createPdfIntakeService };
