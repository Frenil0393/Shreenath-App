const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_FALLBACK_API_KEY =
  (process.env.OPENWA_API_KEY || '');
const PINNED_WWEBJS_WEB_VERSION = '2.3000.1054710185-alpha';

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

/**
 * Finds Puppeteer's cached Chrome if already present; otherwise returns system Chrome/Edge/Brave
 * so OpenWA works out-of-the-box on customer PCs without running CLI browser install.
 */
function resolvePuppeteerExecutablePath() {
  if (process.env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync(process.env.PUPPETEER_EXECUTABLE_PATH)) {
    return process.env.PUPPETEER_EXECUTABLE_PATH;
  }
  const puppeteerChromeCache = path.join(os.homedir(), '.cache', 'puppeteer', 'chrome');
  if (fs.existsSync(puppeteerChromeCache)) {
    try {
      const entries = fs.readdirSync(puppeteerChromeCache);
      if (entries.some((name) => fs.existsSync(path.join(puppeteerChromeCache, name, 'chrome-win64', 'chrome.exe')))) {
        return undefined; // Let Puppeteer use its own installed Chrome binary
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
    if (fs.existsSync(exePath)) {
      console.log('[Electron] Using system Chromium browser for OpenWA:', exePath);
      return exePath;
    }
  }
  return undefined;
}

function registerRuntimeIpc(ipcMain, { getApiKey }) {
  ipcMain.on('app:get-runtime-config', (event) => {
    event.returnValue = {
      systemInfo: getSystemRuntimeInfo(),
      openwaConfig: {
        apiKey: getApiKey() || DEFAULT_FALLBACK_API_KEY,
        serverUrl: 'http://localhost:2785',
        sessionId: 'default',
      },
    };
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

async function installDownloadedUpdate({ fileName, buffer, app, stopServer }) {
  try {
    const { spawn } = require('child_process');
    const safeName = path.basename(fileName || 'Shreenath-Auto-Update.exe') || 'Shreenath-Auto-Update.exe';
    const filePath = path.join(os.tmpdir(), safeName);
    fs.writeFileSync(filePath, Buffer.from(buffer));
    if (typeof stopServer === 'function') {
      await stopServer().catch(() => {});
    }
    spawn(filePath, [], { detached: true, stdio: 'ignore' }).unref();
    setTimeout(() => {
      app.quit();
    }, 500);
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

function resolveOpenWAKey(deviceApiManager) {
  if (process.env.OPENWA_API_KEY) {
    return process.env.OPENWA_API_KEY;
  }
  try {
    const status = deviceApiManager.getAPIKeyStatus();
    if (status?.hasAPIKey) {
      return deviceApiManager.getDeviceInfo().apiKey || DEFAULT_FALLBACK_API_KEY;
    }
  } catch (err) {
    console.error('[Electron] Config Error:', err.message);
  }
  return DEFAULT_FALLBACK_API_KEY;
}

function buildOpenWAEnv({ dataFolder, apiKey, port = '2785', detectBrowser = true }) {
  const detectedBrowser = detectBrowser ? resolvePuppeteerExecutablePath() : undefined;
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
    WWEBJS_WEB_VERSION: PINNED_WWEBJS_WEB_VERSION,
    WWEBJS_AUTH_TIMEOUT_MS: process.env.WWEBJS_AUTH_TIMEOUT_MS || (detectBrowser ? '60000' : '90000'),
    SESSION_DATA_PATH: path.join(dataFolder, 'sessions'),
    PUPPETEER_HEADLESS: 'true',
    STORAGE_TYPE: 'local',
    STORAGE_LOCAL_PATH: path.join(dataFolder, 'media'),
    REDIS_ENABLED: 'false',
    QUEUE_ENABLED: 'false',
    CACHE_ENABLED: 'false',
    API_MASTER_KEY: apiKey || DEFAULT_FALLBACK_API_KEY,
    ALLOW_DEV_API_KEY: 'true',
    SERVE_DASHBOARD: 'true',
    CORS_ORIGINS: '*',
    VERIFY_STARTUP: 'true',
    OPENWA_DATA_DIR: dataFolder,
  });
  if (detectedBrowser) {
    env.PUPPETEER_EXECUTABLE_PATH = detectedBrowser;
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

async function requestGracefulOpenWAShutdown(port = 2785, apiKey, timeoutMs = 1500) {
  const res = await localHttpRequest({
    port,
    method: 'POST',
    pathName: '/api/infra/restart',
    apiKey: apiKey || DEFAULT_FALLBACK_API_KEY,
    body: '{}',
    timeoutMs,
  });
  return res.statusCode >= 200 && res.statusCode < 300;
}

/**
 * Requests OpenWA to run NestJS app.close() (closing Chromium & flushing LocalAuth IndexedDB cleanly)
 * before falling back to SIGTERM/TerminateProcess if the child process does not exit in time.
 */
async function stopOpenWAServerGracefully(proc, { port = 2785, apiKey, timeoutMs = 4500 } = {}) {
  if (!proc) return;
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

module.exports = {
  DEFAULT_FALLBACK_API_KEY,
  PINNED_WWEBJS_WEB_VERSION,
  getSystemRuntimeInfo,
  resolvePuppeteerExecutablePath,
  registerRuntimeIpc,
  configureWindowLinks,
  installDownloadedUpdate,
  resolveOpenWAKey,
  buildOpenWAEnv,
  isOpenWAHealthy,
  stopOpenWAServerGracefully,
  extractOpenWAArchive,
  extractOpenWAArchiveAsync,
};
