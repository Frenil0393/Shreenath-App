const fs = require('fs');
const http = require('http');
const https = require('https');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PINNED_WWEBJS_WEB_VERSION = '2.3000.1056554060-alpha';

/**
 * Ensures the OpenWA log directory exists, preserves the previous non-empty log as
 * `openwa.prev.log`, and initializes a fresh `openwa.log` file for the current session.
 */
function prepareOpenWALogFile(logFileDir, fsMod = fs) {
  try {
    if (!fsMod.existsSync(logFileDir)) {
      fsMod.mkdirSync(logFileDir, { recursive: true });
    }
  } catch {}
  const logFilePath = path.join(logFileDir, 'openwa.log');
  const prevLogFilePath = path.join(logFileDir, 'openwa.prev.log');
  try {
    if (fsMod.existsSync(logFilePath) && fsMod.statSync(logFilePath).size > 0) {
      fsMod.copyFileSync(logFilePath, prevLogFilePath);
    }
  } catch {}
  try {
    fsMod.writeFileSync(logFilePath, '');
  } catch {}
  return logFilePath;
}

function readOpenWADiskApiKey(candidateDirs = []) {
  for (const dir of candidateDirs) {
    if (!dir) continue;
    for (const filePath of [path.join(dir, 'OpenWA_Data', 'data', '.api-key'), path.join(dir, 'data', '.api-key')]) {
      try {
        if (fs.existsSync(filePath)) {
          const val = fs.readFileSync(filePath, 'utf8').trim();
          if (val) return val;
        }
      } catch {}
    }
  }
  return '';
}

function generateLocalOpenWAKey() {
  return `owa_k1_${crypto.randomBytes(32).toString('hex')}`;
}

function getSystemRuntimeInfo() {
  const electronVer = process.versions.electron || '';
  const electronMajor = parseInt(electronVer.split('.')[0], 10) || 0;
  const osRelease = os.release();
  const isWin7 =
    process.platform === 'win32' &&
    (parseFloat(osRelease) < 10 || (electronMajor > 0 && electronMajor <= 22));
  const usesLegacyRuntime =
    process.platform === 'win32' && (isWin7 || process.arch === 'ia32' || electronMajor <= 22);
  return {
    platform: process.platform,
    arch: process.arch,
    osRelease,
    electronVersion: electronVer,
    isWin7,
    usesLegacyRuntime,
    supportsLocalOpenWA: true,
  };
}

function hasValidFileSize(filePath, minBytes = 1024) {
  try {
    return fs.existsSync(filePath) && fs.statSync(filePath).size > minBytes;
  } catch {
    return false;
  }
}

/**
 * Verifies a Chrome/Edge/Brave binary actually ships ICU & resource packs alongside it.
 * Prevents crashing with exit 2147483651 ("Invalid file descriptor to ICU data received")
 * when ~/.cache/puppeteer contains an incomplete or partially extracted Chrome download.
 */
function hasValidChromiumRuntime(exePath) {
  if (!exePath || !fs.existsSync(exePath)) return false;
  if (process.platform !== 'win32') return true;

  const appDir = path.dirname(exePath);
  const hasFlatRuntime =
    hasValidFileSize(path.join(appDir, 'icudtl.dat')) &&
    (hasValidFileSize(path.join(appDir, 'resources.pak')) ||
      hasValidFileSize(path.join(appDir, 'chrome_100_percent.pak')));
  if (hasFlatRuntime) return true;

  try {
    const entries = fs.readdirSync(appDir, { withFileTypes: true });
    return entries.some(
      (entry) =>
        entry.isDirectory() &&
        /^\d+\./.test(entry.name) &&
        hasValidFileSize(path.join(appDir, entry.name, 'icudtl.dat')),
    );
  } catch {
    return false;
  }
}

/**
 * Finds a complete Puppeteer-cached Chrome if valid; otherwise returns a verified system
 * Chrome/Edge/Brave so OpenWA works cleanly even when ~/.cache/puppeteer is missing or corrupt.
 */
function resolvePuppeteerExecutablePath() {
  if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    if (hasValidChromiumRuntime(process.env.PUPPETEER_EXECUTABLE_PATH)) {
      return process.env.PUPPETEER_EXECUTABLE_PATH;
    }
    console.warn(
      '[Electron] Ignoring invalid PUPPETEER_EXECUTABLE_PATH (missing ICU/resource files):',
      process.env.PUPPETEER_EXECUTABLE_PATH,
    );
  }

  const puppeteerChromeCache = path.join(os.homedir(), '.cache', 'puppeteer', 'chrome');
  if (fs.existsSync(puppeteerChromeCache)) {
    try {
      const entries = fs.readdirSync(puppeteerChromeCache).sort().reverse();
      for (const name of entries) {
        for (const archDir of ['chrome-win64', 'chrome-win32']) {
          const cachedExe = path.join(puppeteerChromeCache, name, archDir, 'chrome.exe');
          if (hasValidChromiumRuntime(cachedExe)) {
            return cachedExe;
          }
          if (fs.existsSync(cachedExe)) {
            console.warn(
              '[Electron] Skipping incomplete Puppeteer Chrome cache (missing icudtl.dat/resources.pak):',
              cachedExe,
            );
          }
        }
      }
    } catch {}
  }

  const candidates = [
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(process.env['ProgramFiles'] || 'C:\\Program Files', 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
  ].filter(Boolean);

  for (const exePath of candidates) {
    if (hasValidChromiumRuntime(exePath)) {
      console.log('[Electron] Using system Chromium browser for OpenWA:', exePath);
      return exePath;
    }
  }
  return undefined;
}

function registerRuntimeIpc(ipcMain, { getApiKey, getServerUrl, hasCustomWindowControls } = {}) {
  ipcMain.on('app:get-runtime-config', (event) => {
    const serverUrl = (typeof getServerUrl === 'function' ? getServerUrl() : '') || 'http://localhost:2785';
    const systemInfo = getSystemRuntimeInfo();
    const customWindowControls =
      typeof hasCustomWindowControls === 'function'
        ? Boolean(hasCustomWindowControls(systemInfo))
        : false;
    event.returnValue = {
      systemInfo: {
        ...systemInfo,
        customWindowControls,
      },
      openwaConfig: {
        apiKey: (typeof getApiKey === 'function' ? getApiKey() : '') || '',
        serverUrl,
        sessionId: 'default',
      },
    };
  });
}

function getWindowStateSnapshot(win) {
  if (!win || win.isDestroyed()) {
    return { maximized: false, fullScreen: false, focused: false };
  }
  return {
    maximized: win.isMaximized(),
    fullScreen: win.isFullScreen(),
    focused: win.isFocused(),
  };
}

function buildCustomWindowOptions({ useCustomFrame = false, nativeTheme } = {}) {
  return {
    // Keep desktop window wide enough (>= 1024px CSS viewport + toolbar breathing room) so resizing down never flips into the <1024px mobile layout.
    minWidth: 1080,
    minHeight: 620,
    backgroundColor: nativeTheme?.shouldUseDarkColors ? '#1d1d1f' : '#f5f5f7',
    ...(useCustomFrame
      ? {
          frame: false,
          thickFrame: true,
        }
      : {}),
  };
}

function registerWindowControlIpc(ipcMain, BrowserWindow) {
  ipcMain.on('window:minimize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) {
      win.minimize();
    }
  });

  ipcMain.on('window:toggle-maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed()) return;
    if (win.isFullScreen()) {
      win.setFullScreen(false);
      return;
    }
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  });

  ipcMain.on('window:close', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (win && !win.isDestroyed()) {
      win.close();
    }
  });

  ipcMain.handle('window:get-state', (event) => {
    return getWindowStateSnapshot(BrowserWindow.fromWebContents(event.sender));
  });
}

function attachCustomWindowStateEvents(win) {
  if (!win || win.isDestroyed()) return;
  const emitWindowState = () => {
    if (win.isDestroyed()) return;
    try {
      win.webContents.send('window:state-changed', getWindowStateSnapshot(win));
    } catch {}
  };
  for (const evt of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'focus', 'blur']) {
    win.on(evt, emitWindowState);
  }
  win.webContents.on('did-finish-load', emitWindowState);
}

let activeUpdateAbort = null;

function isAllowedExternalUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || ''));
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function downloadFileFollowingRedirects(targetUrl, destPath, { onProgress, signal, redirectDepth = 0 } = {}) {
  return new Promise((resolve, reject) => {
    if (redirectDepth > 10) {
      reject(new Error('Too many redirects while downloading update.'));
      return;
    }
    if (signal?.aborted) {
      reject(Object.assign(new Error('Update download cancelled.'), { name: 'AbortError' }));
      return;
    }

    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch {
      reject(new Error('Invalid update download URL.'));
      return;
    }

    const client = parsed.protocol === 'http:' ? http : https;
    const req = client.get(
      targetUrl,
      {
        headers: {
          'User-Agent': 'Shreenath-Auto-Updater/5.0',
          Accept: 'application/octet-stream, */*',
        },
        timeout: 30000,
      },
      (res) => {
        const status = res.statusCode || 0;
        const location = res.headers.location;
        if (status >= 300 && status < 400 && location) {
          res.resume();
          const nextUrl = new URL(location, targetUrl).toString();
          if (!isAllowedExternalUrl(nextUrl)) {
            reject(new Error('Blocked unsafe redirect while downloading update.'));
            return;
          }
          downloadFileFollowingRedirects(nextUrl, destPath, {
            onProgress,
            signal,
            redirectDepth: redirectDepth + 1,
          }).then(resolve, reject);
          return;
        }

        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`Download failed with HTTP ${status}.`));
          return;
        }

        const totalBytes = Number(res.headers['content-length'] || 0) || 0;
        const partPath = `${destPath}.part`;
        const out = fs.createWriteStream(partPath);
        let receivedBytes = 0;
        let lastEmitAt = 0;
        let settled = false;

        const fail = (err) => {
          if (settled) return;
          settled = true;
          try {
            out.destroy();
          } catch {}
          try {
            fs.rmSync(partPath, { force: true });
          } catch {}
          reject(err);
        };

        const onAbort = () => {
          req.destroy();
          fail(Object.assign(new Error('Update download cancelled.'), { name: 'AbortError' }));
        };
        signal?.addEventListener('abort', onAbort, { once: true });

        res.on('data', (chunk) => {
          receivedBytes += chunk.length;
          const now = Date.now();
          if (typeof onProgress === 'function' && (now - lastEmitAt >= 120 || receivedBytes === totalBytes)) {
            lastEmitAt = now;
            const totalMB = totalBytes > 0 ? parseFloat((totalBytes / (1024 * 1024)).toFixed(1)) : 0;
            const receivedMB = parseFloat((receivedBytes / (1024 * 1024)).toFixed(1));
            const percent = totalBytes > 0 ? Math.min(100, Math.round((receivedBytes / totalBytes) * 100)) : 0;
            onProgress({ percent, receivedMB, totalMB });
          }
        });

        res.on('error', fail);
        out.on('error', fail);
        out.on('finish', () => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener('abort', onAbort);
          if (receivedBytes < 100 * 1024) {
            try {
              fs.rmSync(partPath, { force: true });
            } catch {}
            reject(new Error('Downloaded installer file is incomplete or invalid.'));
            return;
          }
          try {
            if (fs.existsSync(destPath)) fs.rmSync(destPath, { force: true });
            fs.renameSync(partPath, destPath);
            if (typeof onProgress === 'function') {
              const finalMB = parseFloat((receivedBytes / (1024 * 1024)).toFixed(1));
              onProgress({ percent: 100, receivedMB: finalMB, totalMB: finalMB });
            }
            resolve(destPath);
          } catch (renameErr) {
            reject(renameErr);
          }
        });

        res.pipe(out);
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error('Download connection timed out.'));
    });
    req.on('error', (err) => {
      reject(err);
    });
  });
}

async function launchInstallerExecutable({ filePath, app, shell, stopServer }) {
  if (typeof stopServer === 'function') {
    await Promise.race([
      stopServer().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 11000)),
    ]);
  }
  const { spawn } = require('child_process');
  let launched = false;
  if (shell && typeof shell.openPath === 'function') {
    const openErr = await shell.openPath(filePath);
    launched = openErr === '';
  }
  if (!launched) {
    spawn(filePath, [], { detached: true, stdio: 'ignore' }).unref();
  }
  setTimeout(() => {
    try {
      if (app && typeof app.exit === 'function') {
        app.exit(0);
      } else {
        app?.quit?.();
      }
    } catch {
      process.exit(0);
    }
  }, 350);
}

function compareSemverTag(v1, v2) {
  const toParts = (v) =>
    String(v || '')
      .replace(/^[^\d]*/, '')
      .split('-')[0]
      .split('+')[0]
      .split('.')
      .map((p) => parseInt(p, 10) || 0);
  const a = toParts(v1);
  const b = toParts(v2);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

function httpGetTextWithNode(targetUrl, { headers = {}, timeoutMs = 15000, followRedirects = true, redirectDepth = 0 } = {}) {
  return new Promise((resolve, reject) => {
    if (redirectDepth > 8) {
      reject(new Error('Too many redirects checking GitHub release.'));
      return;
    }
    let parsed;
    try {
      parsed = new URL(targetUrl);
    } catch {
      reject(new Error('Invalid update check URL.'));
      return;
    }
    const client = parsed.protocol === 'http:' ? http : https;
    const req = client.get(
      targetUrl,
      {
        headers: {
          'User-Agent': 'Shreenath-Auto-Updater/5.7.0',
          'Cache-Control': 'no-cache, no-store, max-age=0',
          Pragma: 'no-cache',
          ...headers,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const status = res.statusCode || 0;
        const location = res.headers.location || '';
        if (followRedirects && status >= 300 && status < 400 && location) {
          res.resume();
          const nextUrl = new URL(location, targetUrl).toString();
          if (!isAllowedExternalUrl(nextUrl)) {
            reject(new Error('Blocked unsafe redirect while checking updates.'));
            return;
          }
          httpGetTextWithNode(nextUrl, {
            headers,
            timeoutMs,
            followRedirects,
            redirectDepth: redirectDepth + 1,
          }).then(resolve, reject);
          return;
        }
        const chunks = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          resolve({
            status,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
        res.on('error', reject);
      },
    );
    req.on('timeout', () => {
      req.destroy(new Error('Update check timed out.'));
    });
    req.on('error', reject);
  });
}

function httpGetTextWithElectronNet(targetUrl, { headers = {}, timeoutMs = 15000, followRedirects = true } = {}) {
  return new Promise((resolve, reject) => {
    let electronNet = null;
    try {
      electronNet = require('electron')?.net || null;
    } catch {
      electronNet = null;
    }
    if (!electronNet || typeof electronNet.request !== 'function') {
      reject(new Error('Electron net unavailable.'));
      return;
    }
    try {
      const req = electronNet.request({
        method: 'GET',
        url: targetUrl,
        redirect: followRedirects ? 'follow' : 'manual',
      });
      req.setHeader('User-Agent', 'Shreenath-Auto-Updater/5.7.0');
      req.setHeader('Cache-Control', 'no-cache, no-store, max-age=0');
      req.setHeader('Pragma', 'no-cache');
      Object.entries(headers || {}).forEach(([k, v]) => {
        if (v !== undefined && v !== null) req.setHeader(k, String(v));
      });
      const timer = setTimeout(() => {
        try {
          req.abort();
        } catch {}
        reject(new Error('Electron net update check timed out.'));
      }, timeoutMs);
      req.on('response', (res) => {
        const status = res.statusCode || 0;
        const chunks = [];
        res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
        res.on('end', () => {
          clearTimeout(timer);
          resolve({
            status,
            headers: res.headers || {},
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
        res.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });
      req.on('redirect', (_status, _method, redirectUrl) => {
        if (!followRedirects) {
          clearTimeout(timer);
          resolve({ status: 302, headers: { location: redirectUrl }, body: '' });
          try {
            req.abort();
          } catch {}
        }
      });
      req.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

async function fetchUrlTextResilient(targetUrl, options = {}) {
  try {
    return await httpGetTextWithNode(targetUrl, options);
  } catch (nodeErr) {
    try {
      return await httpGetTextWithElectronNet(targetUrl, options);
    } catch {
      throw nodeErr;
    }
  }
}

async function fetchGithubHtmlFallbackRelease(owner, repo) {
  const latestResp = await fetchUrlTextResilient(`https://github.com/${owner}/${repo}/releases/latest`, {
    followRedirects: false,
    headers: { Accept: 'text/html,application/xhtml+xml' },
  });
  const location = latestResp?.headers?.location || '';
  const locStr = Array.isArray(location) ? location[0] : String(location || '');
  const tagMatch = /\/releases\/tag\/([^/?#]+)/i.exec(locStr);
  if (!tagMatch) {
    throw new Error(`GitHub latest release redirect unavailable (HTTP ${latestResp?.status || 0}).`);
  }
  const tagName = decodeURIComponent(tagMatch[1]);
  const assetsResp = await fetchUrlTextResilient(
    `https://github.com/${owner}/${repo}/releases/expanded_assets/${encodeURIComponent(tagName)}`,
    { headers: { Accept: 'text/html,application/xhtml+xml' } },
  );
  if (!assetsResp || assetsResp.status < 200 || assetsResp.status >= 300) {
    throw new Error(`Could not inspect GitHub release assets (HTTP ${assetsResp?.status || 0}).`);
  }
  const seenUrls = new Set();
  const assets = [];
  const regex = /href=["']([^"']*\/releases\/download\/[^"'?#]+)["']/gi;
  let match;
  while ((match = regex.exec(assetsResp.body)) !== null) {
    const rawHref = match[1];
    const absoluteUrl = rawHref.startsWith('http') ? rawHref : `https://github.com${rawHref}`;
    if (seenUrls.has(absoluteUrl)) continue;
    seenUrls.add(absoluteUrl);
    const assetName = decodeURIComponent(absoluteUrl.split('/').pop() || '');
    if (assetName) {
      assets.push({ name: assetName, browser_download_url: absoluteUrl });
    }
  }
  return {
    tag_name: tagName,
    name: `Shreenath Auto ${tagName}`,
    body: '',
    published_at: new Date().toISOString(),
    html_url: `https://github.com/${owner}/${repo}/releases/tag/${encodeURIComponent(tagName)}`,
    assets,
  };
}

async function fetchGithubLatestReleaseMetadata({ owner = 'Frenil0393', repo = 'Shreenath-App' } = {}) {
  const apiHeaders = { Accept: 'application/vnd.github.v3+json' };
  let lastError = null;

  // 1. Primary: GitHub REST /releases/latest
  try {
    const latestApi = await fetchUrlTextResilient(
      `https://api.github.com/repos/${owner}/${repo}/releases/latest`,
      { headers: apiHeaders },
    );
    if (latestApi.status >= 200 && latestApi.status < 300) {
      const parsed = JSON.parse(latestApi.body);
      if (parsed && parsed.tag_name) {
        return parsed;
      }
    } else if (latestApi.status !== 404) {
      lastError = Object.assign(new Error(`GitHub API HTTP ${latestApi.status}`), {
        statusCode: latestApi.status,
      });
    }
  } catch (err) {
    lastError = err;
  }

  // 2. Secondary: List recent published non-draft releases (handles lagging /latest pointers)
  try {
    const listApi = await fetchUrlTextResilient(
      `https://api.github.com/repos/${owner}/${repo}/releases?per_page=10`,
      { headers: apiHeaders },
    );
    if (listApi.status >= 200 && listApi.status < 300) {
      const items = JSON.parse(listApi.body);
      if (Array.isArray(items)) {
        const published = items.filter((r) => r && !r.draft && (r.tag_name || r.name));
        const stable = published.filter((r) => !r.prerelease);
        const candidates = stable.length ? stable : published;
        candidates.sort((a, b) =>
          compareSemverTag(b.tag_name || b.name, a.tag_name || a.name),
        );
        if (candidates[0]) {
          return candidates[0];
        }
      }
    }
  } catch (err) {
    if (!lastError) lastError = err;
  }

  // 3. Tertiary: Direct GitHub web redirect + expanded_assets (immune to REST API 403 rate limits)
  try {
    return await fetchGithubHtmlFallbackRelease(owner, repo);
  } catch (htmlErr) {
    throw lastError || htmlErr;
  }
}

function registerUpdateIpc(ipcMain, { app, shell, stopServer }) {
  ipcMain.handle('app:check-github-release', async (_event, payload = {}) => {
    try {
      const owner = String(payload?.owner || 'Frenil0393');
      const repo = String(payload?.repo || 'Shreenath-App');
      const release = await fetchGithubLatestReleaseMetadata({ owner, repo });
      return { success: true, release };
    } catch (err) {
      return {
        success: false,
        status: err?.statusCode || 0,
        error: err?.message || 'Unable to connect to GitHub releases.',
      };
    }
  });
  ipcMain.handle('app:open-external', async (_event, url) => {
    if (!isAllowedExternalUrl(url)) {
      return { success: false, error: 'Blocked unsafe URL.' };
    }
    try {
      await shell.openExternal(url);
      return { success: true };
    } catch (err) {
      return { success: false, error: err?.message || 'Could not open external browser.' };
    }
  });

  ipcMain.handle('app:cancel-update-download', () => {
    if (activeUpdateAbort) {
      activeUpdateAbort.abort();
      activeUpdateAbort = null;
    }
    return { success: true };
  });

  ipcMain.handle('app:download-install-update', async (event, { url, fileName }) => {
    if (!isAllowedExternalUrl(url)) {
      return { success: false, error: 'Invalid update URL.' };
    }
    if (activeUpdateAbort) {
      activeUpdateAbort.abort();
    }
    const controller = new AbortController();
    activeUpdateAbort = controller;
    try {
      const safeName = path.basename(fileName || 'Shreenath-Auto-Setup.exe') || 'Shreenath-Auto-Setup.exe';
      const destPath = path.join(os.tmpdir(), safeName);
      await downloadFileFollowingRedirects(url, destPath, {
        signal: controller.signal,
        onProgress: (progress) => {
          try {
            if (!event.sender.isDestroyed()) {
              event.sender.send('app:update-progress', progress);
            }
          } catch {}
        },
      });
      await launchInstallerExecutable({ filePath: destPath, app, shell, stopServer });
      return { success: true, filePath: destPath };
    } catch (err) {
      return {
        success: false,
        aborted: err?.name === 'AbortError',
        error: err?.message || 'Failed to download and launch installer.',
      };
    } finally {
      if (activeUpdateAbort === controller) {
        activeUpdateAbort = null;
      }
    }
  });
}

function configureWindowLinks(win, shell) {
  if (!win?.webContents?.setWindowOpenHandler) return;
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (
      typeof url === 'string' &&
      (url.startsWith('https://wa.me/') ||
        url.startsWith('https://web.whatsapp.com/') ||
        url.startsWith('whatsapp:') ||
        url.startsWith('https://github.com/'))
    ) {
      void shell.openExternal(url).catch(() => {});
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });
}

async function installDownloadedUpdate({ fileName, buffer, app, shell, stopServer }) {
  try {
    const safeName = path.basename(fileName || 'Shreenath-Auto-Update.exe') || 'Shreenath-Auto-Update.exe';
    const filePath = path.join(os.tmpdir(), safeName);
    fs.writeFileSync(filePath, Buffer.from(buffer));
    await launchInstallerExecutable({ filePath, app, shell, stopServer });
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function resolveOpenWAKey(deviceApiManager, userDataDir = '') {
  if (process.env.OPENWA_API_KEY) {
    return process.env.OPENWA_API_KEY;
  }
  try {
    const device = deviceApiManager.getDeviceInfo();
    if (device?.apiKey) {
      return device.apiKey;
    }
    const existingDiskKey = readOpenWADiskApiKey([
      userDataDir,
      path.join(process.env.APPDATA || '', 'Shreenath Auto'),
      path.join(__dirname, '..', 'OpenWA'),
    ]);
    const key = existingDiskKey || generateLocalOpenWAKey();
    if (device && typeof deviceApiManager.saveDeviceInfo === 'function') {
      device.apiKey = key;
      device.apiKeyStatus = existingDiskKey ? 'recovered' : 'generated';
      deviceApiManager.saveDeviceInfo(device);
    }
    return key;
  } catch (err) {
    console.error('[Electron] Config Error:', err.message);
  }
  return generateLocalOpenWAKey();
}

function ensureOpenWARuntimeDirs(dataFolder) {
  if (!dataFolder) return;
  for (const sub of ['data', 'sessions', 'media', 'wa-version-cache']) {
    try {
      fs.mkdirSync(path.join(dataFolder, sub), { recursive: true });
    } catch {}
  }
}

function buildOpenWAEnv({ dataFolder, apiKey, port = '2785', detectBrowser = true }) {
  ensureOpenWARuntimeDirs(dataFolder);
  const detectedBrowser = detectBrowser ? resolvePuppeteerExecutablePath() : undefined;
  const effectiveKey = apiKey || process.env.OPENWA_API_KEY || '';
  const env = Object.assign({}, process.env, {
    PORT: String(port),
    // Keep development CORS wildcard & HTTP local dashboard loading active for file:// Electron origins
    NODE_ENV: 'development',
    CSP_UPGRADE_INSECURE_REQUESTS: 'false',
    SHUTDOWN_DELAY_MS: '0',
    AUTO_START_SESSIONS: 'true',
    DATABASE_TYPE: 'sqlite',
    MAIN_DATABASE_NAME: path.join(dataFolder, 'main.sqlite'),
    DATABASE_NAME: path.join(dataFolder, 'openwa.sqlite'),
    DATABASE_SYNCHRONIZE: 'true',
    ENGINE_TYPE: 'whatsapp-web.js',
    // Use WhatsApp Web's native live load/Service Worker without stale GitHub HTML interception.
    // Operators can still override via WWEBJS_WEB_VERSION=auto or an exact version string.
    WWEBJS_WEB_VERSION: process.env.WWEBJS_WEB_VERSION || 'none',
    WWEBJS_FALLBACK_WEB_VERSION:
      process.env.WWEBJS_FALLBACK_WEB_VERSION || PINNED_WWEBJS_WEB_VERSION,
    WWEBJS_AUTH_TIMEOUT_MS: process.env.WWEBJS_AUTH_TIMEOUT_MS || '120000',
    SESSION_DATA_PATH: path.join(dataFolder, 'sessions'),
    PUPPETEER_HEADLESS: 'true',
    PUPPETEER_ARGS:
      process.env.PUPPETEER_ARGS || '--no-sandbox,--disable-setuid-sandbox,--disable-dev-shm-usage',
    STORAGE_TYPE: 'local',
    STORAGE_LOCAL_PATH: path.join(dataFolder, 'media'),
    REDIS_ENABLED: 'false',
    QUEUE_ENABLED: 'false',
    CACHE_ENABLED: 'false',
    ...(effectiveKey ? { API_MASTER_KEY: effectiveKey } : {}),
    ALLOW_DEV_API_KEY: 'true',
    SERVE_DASHBOARD: 'true',
    ENABLE_SWAGGER: 'false',
    OPENWA_NON_BLOCKING_AUTOSTART: 'true',
    PLUGINS_DIR: path.join(dataFolder, 'plugins'),
    CORS_ORIGINS: '*',
    VERIFY_STARTUP: 'true',
    OPENWA_DATA_DIR: dataFolder,
  });
  if (detectedBrowser) {
    env.PUPPETEER_EXECUTABLE_PATH = detectedBrowser;
  } else if (detectBrowser) {
    delete env.PUPPETEER_EXECUTABLE_PATH;
  }
  return env;
}

function localHttpRequest({ port = 2785, method = 'GET', pathName = '/api/health', apiKey, body, timeoutMs = 2500 }) {
  return new Promise((resolve) => {
    const headers = {};
    if (apiKey) headers['x-api-key'] = apiKey;
    if (body) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(body);
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: Number(port),
        path: pathName,
        method,
        headers,
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          resolve({ statusCode: res.statusCode || 0, body: raw });
        });
      },
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Request timed out'));
    });
    req.on('error', () => {
      resolve({ statusCode: 0, body: '' });
    });

    if (body) req.write(body);
    req.end();
  });
}

async function isOpenWAHealthy(port = 2785, timeoutMs = 2000) {
  const res = await localHttpRequest({ port, method: 'GET', pathName: '/api/health', timeoutMs });
  if (res.statusCode < 200 || res.statusCode >= 300) return false;
  try {
    const parsed = JSON.parse(res.body);
    return parsed?.status === 'ok';
  } catch {
    return false;
  }
}

async function requestGracefulOpenWAShutdown(port = 2785, apiKey, timeoutMs = 3000) {
  const diskKey = readOpenWADiskApiKey([
    path.join(process.env.APPDATA || '', 'Shreenath Auto'),
    process.cwd(),
  ]);
  const primaryKey = apiKey || process.env.OPENWA_API_KEY || diskKey;
  const candidateKeys = [primaryKey, diskKey].filter((k, idx, arr) => k && arr.indexOf(k) === idx);
  if (candidateKeys.length === 0) {
    candidateKeys.push('');
  }

  for (const key of candidateKeys) {
    const res = await localHttpRequest({
      port,
      method: 'POST',
      pathName: '/api/infra/restart',
      apiKey: key,
      body: '{}',
      timeoutMs,
    });
    if (res.statusCode >= 200 && res.statusCode < 300) {
      return true;
    }
    if (res.statusCode === 0) {
      break;
    }
  }
  return false;
}

/**
 * Requests OpenWA to run NestJS app.close() (closing Chromium & flushing LocalAuth IndexedDB cleanly)
 * before falling back to SIGTERM/TerminateProcess if the child process does not exit in time.
 */
async function stopOpenWAServerGracefully(proc, { port = 2785, apiKey, timeoutMs = 10000 } = {}) {
  if (!proc) {
    return requestGracefulOpenWAShutdown(port, apiKey, Math.min(timeoutMs, 3000)).catch(() => false);
  }
  await new Promise((resolve) => {
    let settled = false;
    let forceTimer = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (forceTimer) clearTimeout(forceTimer);
      resolve();
    };
    const killNow = () => {
      try {
        proc.kill();
      } catch {}
      finish();
    };

    proc.once('exit', finish);
    forceTimer = setTimeout(killNow, timeoutMs);

    requestGracefulOpenWAShutdown(port, apiKey)
      .then((accepted) => {
        if (!accepted) killNow();
      })
      .catch(killNow);
  });
}

function registerAppShutdownLifecycle({
  app,
  powerMonitor,
  backgroundService,
  pdfIntakeService,
  hasActiveServer,
  stopServer,
  forceExitTimeoutMs = 11500,
  logPrefix = '[Electron]',
}) {
  const shutdownAll = async () => {
    backgroundService?.markQuitting?.();
    pdfIntakeService?.stopWatcher?.();
    await stopServer();
  };

  let quitHandled = false;
  const handleShutdownEvent = (event, reason) => {
    backgroundService?.markQuitting?.();
    pdfIntakeService?.stopWatcher?.();
    const active = typeof hasActiveServer === 'function' ? hasActiveServer() : false;
    if (!active || quitHandled) {
      backgroundService?.destroyTray?.();
      return;
    }
    quitHandled = true;
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    console.log(`${logPrefix} Gracefully shutting down local WhatsApp server (${reason})...`);
    const forceExitTimer = setTimeout(() => {
      backgroundService?.destroyTray?.();
      app.exit(0);
    }, forceExitTimeoutMs);
    forceExitTimer.unref?.();

    shutdownAll()
      .catch(() => {})
      .finally(() => {
        clearTimeout(forceExitTimer);
        backgroundService?.destroyTray?.();
        app.exit(0);
      });
  };

  app.on('before-quit', (event) => handleShutdownEvent(event, 'before-quit'));
  // Ensure Windows reboot / shutdown / logoff flushes OpenWA + Chromium LocalAuth cleanly before OS terminates processes
  app.on('session-end', (event) => handleShutdownEvent(event, 'session-end'));
  if (powerMonitor && typeof app.whenReady === 'function') {
    app
      .whenReady()
      .then(() => {
        if (typeof powerMonitor.on === 'function') {
          powerMonitor.on('shutdown', (event) => handleShutdownEvent(event, 'power-shutdown'));
        }
      })
      .catch(() => {});
  }

  return { stopAllForUpdate: shutdownAll };
}

function getArchiveExtractionPlan({ zipPath, destOpenWAFolder, config }) {
  const hashFile = path.join(destOpenWAFolder, 'OpenWA.zip.hash');
  const serverScript = path.join(destOpenWAFolder, 'dist', 'main.js');

  if (config && typeof config.verifyOpenWAZip === 'function' && !config.verifyOpenWAZip(zipPath)) {
    console.error('[Electron] OpenWA.zip integrity check failed');
  }

  let zipHash = '';
  if (fs.existsSync(zipPath)) {
    const zipData = fs.readFileSync(zipPath);
    zipHash = crypto.createHash('md5').update(zipData).digest('hex');
  }

  const needsExtraction =
    !fs.existsSync(serverScript) ||
    !fs.existsSync(hashFile) ||
    fs.readFileSync(hashFile, 'utf8') !== zipHash;

  return { serverScript, hashFile, zipHash, needsExtraction };
}

function finalizeOpenWAExtraction(zip, destOpenWAFolder, serverScript, hashFile, zipHash) {
  if (!fs.existsSync(serverScript)) {
    console.warn('[Electron] dist/main.js missing after pass 1 — running targeted dist/ & dashboard/ extraction...');
    for (const entry of zip.getEntries()) {
      const entryName = entry.entryName;
      if (!entryName.startsWith('dist/') && !entryName.startsWith('dashboard/')) continue;
      const destPath = path.join(destOpenWAFolder, entryName);
      if (entry.isDirectory) {
        fs.mkdirSync(destPath, { recursive: true });
      } else {
        const parentDir = path.dirname(destPath);
        if (!fs.existsSync(parentDir)) fs.mkdirSync(parentDir, { recursive: true });
        const content = zip.readFile(entry);
        if (content) fs.writeFileSync(destPath, content);
      }
    }
  }

  if (fs.existsSync(serverScript)) {
    fs.writeFileSync(hashFile, zipHash, 'utf8');
    console.log('[Electron] OpenWA.zip extracted and verified successfully.');
  } else {
    console.error('[Electron] dist/main.js still missing after targeted extraction.');
  }
}

function hasCompleteOpenWAExtraction(baseFolder) {
  const markers = [
    path.join(baseFolder, 'dist', 'main.js'),
    path.join(baseFolder, 'dashboard', 'dist', 'index.html'),
    path.join(baseFolder, 'node_modules', 'dotenv', 'package.json'),
    path.join(baseFolder, 'node_modules', 'archiver', 'package.json'),
    path.join(baseFolder, 'node_modules', 'better-sqlite3', 'package.json'),
  ];
  return markers.every((p) => fs.existsSync(p));
}

function tryExtractWithNativeTarAsync(zipPath, stagingFolder) {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') {
      resolve(false);
      return;
    }
    const { execFile } = require('child_process');
    execFile(
      'tar.exe',
      ['-xf', zipPath, '-C', stagingFolder],
      { timeout: 60000, windowsHide: true },
      (err) => {
        resolve(!err && hasCompleteOpenWAExtraction(stagingFolder));
      },
    );
  });
}

async function extractOpenWAArchiveAsync({ zipPath, destOpenWAFolder, config }) {
  const { serverScript, hashFile, zipHash, needsExtraction } = getArchiveExtractionPlan({
    zipPath,
    destOpenWAFolder,
    config,
  });
  if (!needsExtraction && hasCompleteOpenWAExtraction(destOpenWAFolder)) {
    return serverScript;
  }

  console.log('[Electron] Extracting OpenWA.zip to staging folder...');
  const startedAt = Date.now();
  const stagingFolder = `${destOpenWAFolder}.staging`;
  const backupFolder = `${destOpenWAFolder}.old`;
  try {
    await fs.promises.rm(stagingFolder, { recursive: true, force: true });
    await fs.promises.rm(backupFolder, { recursive: true, force: true });
    await fs.promises.mkdir(stagingFolder, { recursive: true });

    const AdmZip = require('adm-zip');
    const zip = new AdmZip(zipPath);

    const extractedByTar = await tryExtractWithNativeTarAsync(zipPath, stagingFolder);
    if (!extractedByTar) {
      await fs.promises.rm(stagingFolder, { recursive: true, force: true });
      await fs.promises.mkdir(stagingFolder, { recursive: true });
      const entries = zip.getEntries();
      const resolvedRoot = path.resolve(stagingFolder);
      const createdDirs = new Set([resolvedRoot]);
      const ensureDir = (dirPath) => {
        if (!createdDirs.has(dirPath)) {
          fs.mkdirSync(dirPath, { recursive: true });
          createdDirs.add(dirPath);
        }
      };

      const BATCH_SIZE = 48;
      for (let i = 0; i < entries.length; i += BATCH_SIZE) {
        const slice = entries.slice(i, i + BATCH_SIZE);
        for (const entry of slice) {
          const destPath = path.resolve(resolvedRoot, entry.entryName);
          if (!destPath.startsWith(resolvedRoot + path.sep) && destPath !== resolvedRoot) continue;
          if (entry.isDirectory) {
            ensureDir(destPath);
          } else {
            ensureDir(path.dirname(destPath));
            const data = entry.getData();
            if (data) {
              fs.writeFileSync(destPath, data);
            }
          }
        }
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    const stagingServer = path.join(stagingFolder, 'dist', 'main.js');
    const stagingHash = path.join(stagingFolder, 'OpenWA.zip.hash');
    finalizeOpenWAExtraction(zip, stagingFolder, stagingServer, stagingHash, zipHash);

    if (fs.existsSync(destOpenWAFolder)) {
      await fs.promises.rename(destOpenWAFolder, backupFolder);
    }
    await fs.promises.rename(stagingFolder, destOpenWAFolder);
    await fs.promises.rm(backupFolder, { recursive: true, force: true }).catch(() => {});

    console.log(`[Electron] OpenWA.zip extraction completed in ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`);
  } catch (err) {
    console.error('[Electron] Failed to extract OpenWA.zip:', err);
    if (!fs.existsSync(destOpenWAFolder) && fs.existsSync(backupFolder)) {
      await fs.promises.rename(backupFolder, destOpenWAFolder).catch(() => {});
    }
    await fs.promises.rm(stagingFolder, { recursive: true, force: true }).catch(() => {});
  }
  return serverScript;
}

function extractOpenWAArchive({ zipPath, destOpenWAFolder, config }) {
  const { serverScript, hashFile, zipHash, needsExtraction } = getArchiveExtractionPlan({
    zipPath,
    destOpenWAFolder,
    config,
  });
  if (!needsExtraction) return serverScript;

  console.log('[Electron] Extracting OpenWA.zip to AppData...');
  try {
    if (fs.existsSync(destOpenWAFolder)) {
      fs.rmSync(destOpenWAFolder, { recursive: true, force: true });
    }
    fs.mkdirSync(destOpenWAFolder, { recursive: true });

    const AdmZip = require('adm-zip');
    const zip = new AdmZip(zipPath);
    zip.extractAllTo(destOpenWAFolder, true);
    finalizeOpenWAExtraction(zip, destOpenWAFolder, serverScript, hashFile, zipHash);
  } catch (err) {
    console.error('[Electron] Failed to extract OpenWA.zip:', err);
  }
  return serverScript;
}

async function resolvePackagedOpenWAEntry({
  resourcesPath = process.resourcesPath,
  destOpenWAFolder,
  config,
} = {}) {
  const preStagedEntry = resourcesPath ? path.join(resourcesPath, 'OpenWA', 'dist', 'main.js') : '';
  if (preStagedEntry && fs.existsSync(preStagedEntry)) {
    const canonicalEntry = fs.realpathSync(preStagedEntry);
    return {
      waServerPath: canonicalEntry,
      // TypeORM entity/migration globs resolve relative to cwd; keep cwd matching the canonical staged OpenWA root.
      cwd: path.dirname(path.dirname(canonicalEntry)),
      fromResources: true,
    };
  }

  const zipPath = resourcesPath ? path.join(resourcesPath, 'OpenWA.zip') : '';
  const waServerPath = await extractOpenWAArchiveAsync({
    zipPath,
    destOpenWAFolder,
    config,
  });
  return {
    waServerPath,
    cwd: destOpenWAFolder,
    fromResources: false,
  };
}

function scheduleLegacyOpenWACleanup(destOpenWAFolder, delayMs = 20000) {
  if (!destOpenWAFolder) return;
  const timer = setTimeout(() => {
    if (!fs.existsSync(destOpenWAFolder)) return;
    fs.promises.rm(destOpenWAFolder, { recursive: true, force: true }).catch(() => {});
  }, delayMs);
  timer.unref?.();
}

module.exports = {
  PINNED_WWEBJS_WEB_VERSION,
  prepareOpenWALogFile,
  readOpenWADiskApiKey,
  getSystemRuntimeInfo,
  hasValidChromiumRuntime,
  resolvePuppeteerExecutablePath,
  registerRuntimeIpc,
  buildCustomWindowOptions,
  registerWindowControlIpc,
  attachCustomWindowStateEvents,
  registerUpdateIpc,
  fetchGithubLatestReleaseMetadata,
  configureWindowLinks,
  installDownloadedUpdate,
  resolveOpenWAKey,
  buildOpenWAEnv,
  isOpenWAHealthy,
  stopOpenWAServerGracefully,
  registerAppShutdownLifecycle,
  extractOpenWAArchive,
  extractOpenWAArchiveAsync,
  resolvePackagedOpenWAEntry,
  scheduleLegacyOpenWACleanup,
};
