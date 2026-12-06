const Module = require('module');
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

function installNode16WebShims() {
  const buf = require('buffer');
  const streamWeb = require('stream/web');
  for (const [key, val] of Object.entries(streamWeb)) {
    if (!globalThis[key]) globalThis[key] = val;
  }
  if (!globalThis.Blob && buf.Blob) {
    globalThis.Blob = buf.Blob;
  }
  if (!globalThis.File && buf.Blob) {
    globalThis.File = class File extends buf.Blob {
      constructor(parts, name, opts = {}) {
        super(parts, opts);
        this.name = String(name);
        this.lastModified = opts.lastModified || Date.now();
      }
    };
  }
  if (!globalThis.DOMException) {
    globalThis.DOMException = class DOMException extends Error {
      constructor(message = '', name = 'Error') {
        super(message);
        this.name = name;
      }
    };
  }
  const wt = require('worker_threads');
  if (!wt.markAsUncloneable) {
    wt.markAsUncloneable = () => {};
  }
  if (!globalThis.MessageChannel && wt.MessageChannel) {
    globalThis.MessageChannel = wt.MessageChannel;
    globalThis.MessagePort = wt.MessagePort;
  }
  if (!globalThis.structuredClone) {
    const v8 = require('v8');
    globalThis.structuredClone = (val) => v8.deserialize(v8.serialize(val));
  }
  if (!globalThis.crypto) {
    globalThis.crypto = require('crypto').webcrypto;
  }
  if (typeof AbortSignal !== 'undefined' && !AbortSignal.timeout) {
    AbortSignal.timeout = (ms) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(new Error('TimeoutError')), ms);
      if (timer.unref) timer.unref();
      return controller.signal;
    };
  }
  const dc = require('diagnostics_channel');
  if (!dc.tracingChannel) {
    dc.tracingChannel = () => ({
      subscribe() {},
      unsubscribe() {},
      traceSync(fn, _ctx, thisArg, ...args) {
        return fn.apply(thisArg, args);
      },
      tracePromise(fn, _ctx, thisArg, ...args) {
        return fn.apply(thisArg, args);
      },
      hasSubscribers: false,
    });
  }

  try {
    const entryDir = process.env.OPENWA_ENTRY_PATH ? path.dirname(process.env.OPENWA_ENTRY_PATH) : process.cwd();
    const undiciPath = require.resolve('undici', { paths: [process.cwd(), entryDir] });
    const undici = require(undiciPath);
    for (const k of ['fetch', 'Headers', 'Request', 'Response', 'FormData']) {
      if (!globalThis[k] && undici[k]) {
        globalThis[k] = undici[k];
      }
    }
  } catch (err) {
    console.warn('[Win7 OpenWA Runner] Could not expose undici globals:', err && err.message ? err.message : err);
  }
}

async function loadEsmCache() {
  const esmCache = new Map();
  try {
    const entryDir = process.env.OPENWA_ENTRY_PATH ? path.dirname(process.env.OPENWA_ENTRY_PATH) : process.cwd();
    const candidates = [
      path.join(process.cwd(), 'node_modules', 'archiver', 'index.js'),
      path.resolve(entryDir, '..', 'node_modules', 'archiver', 'index.js'),
    ];
    const archiverEntry = candidates.find((p) => fs.existsSync(p));
    if (archiverEntry) {
      const mod = await import(pathToFileURL(archiverEntry).href);
      const factory = function (format, options) {
        if (format === 'zip' && mod.ZipArchive) return new mod.ZipArchive(options);
        if (format === 'tar' && mod.TarArchive) return new mod.TarArchive(options);
        if (format === 'json' && mod.JsonArchive) return new mod.JsonArchive(options);
        throw new Error(`Unsupported archive format: ${format}`);
      };
      Object.assign(factory, mod, { default: mod.default || factory });
      esmCache.set('archiver', factory);
    }
  } catch (err) {
    console.warn('[Win7 OpenWA Runner] Could not preload archiver:', err && err.message ? err.message : err);
  }
  return esmCache;
}

function wrapBetterSqlite3(DatabaseClass, overrideBinding) {
  if (!overrideBinding || typeof DatabaseClass !== 'function' || DatabaseClass.__win7NativeWrapped) {
    return DatabaseClass;
  }
  const WrappedDatabase = function (filename, options = {}) {
    const merged =
      options && typeof options === 'object' && !options.nativeBinding
        ? { ...options, nativeBinding: overrideBinding }
        : options;
    return new DatabaseClass(filename, merged);
  };
  WrappedDatabase.prototype = DatabaseClass.prototype;
  Object.assign(WrappedDatabase, DatabaseClass);
  WrappedDatabase.__win7NativeWrapped = true;
  return WrappedDatabase;
}

function getWin7BrowserPidFile(userDataDir) {
  return userDataDir ? path.join(userDataDir, 'win7-browser-host.pid') : '';
}

function cleanupStaleWin7BrowserLocks(userDataDir) {
  if (!userDataDir) return;

  const pidFile = getWin7BrowserPidFile(userDataDir);
  if (pidFile && fs.existsSync(pidFile)) {
    try {
      const oldPid = Number(fs.readFileSync(pidFile, 'utf8').trim());
      if (Number.isInteger(oldPid) && oldPid > 0 && oldPid !== process.pid) {
        try {
          process.kill(oldPid, 0);
          process.kill(oldPid, 'SIGKILL');
        } catch {}
      }
    } catch {}
    try {
      fs.rmSync(pidFile, { force: true });
    } catch {}
  }

  for (const baseDir of [userDataDir, path.join(userDataDir, 'Default')]) {
    for (const name of ['SingletonLock', 'SingletonSocket', 'SingletonCookie', 'lockfile']) {
      try {
        const candidate = path.join(baseDir, name);
        if (fs.existsSync(candidate)) fs.rmSync(candidate, { force: true });
      } catch {}
    }
    for (const crashEntry of ['Sessions', 'Current Session', 'Current Tabs', 'Last Session', 'Last Tabs']) {
      try {
        const candidate = path.join(baseDir, crashEntry);
        if (fs.existsSync(candidate)) fs.rmSync(candidate, { recursive: true, force: true });
      } catch {}
    }
    const prefsFile = path.join(baseDir, 'Preferences');
    try {
      if (fs.existsSync(prefsFile)) {
        const prefs = JSON.parse(fs.readFileSync(prefsFile, 'utf8'));
        if (prefs && typeof prefs === 'object') {
          if (!prefs.profile || typeof prefs.profile !== 'object') prefs.profile = {};
          if (prefs.profile.exit_type !== 'Normal' || prefs.profile.exited_cleanly !== true) {
            prefs.profile.exit_type = 'Normal';
            prefs.profile.exited_cleanly = true;
            fs.writeFileSync(prefsFile, JSON.stringify(prefs), 'utf8');
          }
        }
      }
    } catch {}
  }
}

function wrapPuppeteer(puppeteerMod) {
  if (!puppeteerMod || typeof puppeteerMod.launch !== 'function' || puppeteerMod.launch.__isWin7Launch) {
    return puppeteerMod;
  }
  const origConnect = puppeteerMod.connect.bind(puppeteerMod);
  const browserExec = process.env.OPENWA_BROWSER_EXEC || process.execPath;
  const appArg = process.env.OPENWA_BROWSER_APP_ARG || '';

  const win7Launch = async function win7Launch(launchOpts = {}) {
    const args = Array.isArray(launchOpts.args) ? launchOpts.args : [];
    let userDataDir = launchOpts.userDataDir || '';
    if (!userDataDir) {
      const udArg = args.find((a) => typeof a === 'string' && a.startsWith('--user-data-dir='));
      if (udArg) userDataDir = udArg.slice('--user-data-dir='.length);
    }

    const spawnArgs = [];
    if (appArg) spawnArgs.push(appArg);
    spawnArgs.push('--openwa-browser');
    if (userDataDir) spawnArgs.push(`--wa-user-data=${userDataDir}`);
    for (const a of args) {
      if (typeof a === 'string' && a.startsWith('--openwa-session=')) {
        spawnArgs.push(a);
      }
    }

    cleanupStaleWin7BrowserLocks(userDataDir);

    const cleanEnv = { ...process.env };
    delete cleanEnv.ELECTRON_RUN_AS_NODE;
    cleanEnv.OPENWA_PARENT_PID = String(process.pid);
    try {
      const entryDir = process.env.OPENWA_ENTRY_PATH ? path.dirname(process.env.OPENWA_ENTRY_PATH) : process.cwd();
      cleanEnv.OPENWA_WS_MODULE = require.resolve('ws', { paths: [process.cwd(), entryDir] });
    } catch {}

    const browserChild = cp.spawn(browserExec, spawnArgs, {
      env: cleanEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const browserPidFile = getWin7BrowserPidFile(userDataDir);
    if (browserPidFile && browserChild.pid) {
      try {
        fs.mkdirSync(userDataDir, { recursive: true });
        fs.writeFileSync(browserPidFile, String(browserChild.pid), 'utf8');
      } catch {}
    }
    browserChild.once('exit', () => {
      if (browserPidFile) {
        try {
          if (fs.existsSync(browserPidFile) && Number(fs.readFileSync(browserPidFile, 'utf8').trim()) === browserChild.pid) {
            fs.rmSync(browserPidFile, { force: true });
          }
        } catch {}
      }
    });

    let settled = false;
    const wsEndpoint = await new Promise((resolve, reject) => {
      let buf = '';
      let errBuf = '';
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          browserChild.kill();
        } catch {}
        reject(new Error(`Timed out starting built-in Chromium host (${errBuf.slice(0, 400)})`));
      }, 35000);

      const onExit = (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error(`Built-in Chromium host exited prematurely (${code}): ${errBuf.slice(0, 400)}`));
      };
      browserChild.once('exit', onExit);
      browserChild.stdout.on('data', (chunk) => {
        if (settled) return;
        buf += chunk.toString();
        const match = buf.match(/MUX_WS=(ws:\/\/[^\s]+)/);
        if (match) {
          settled = true;
          clearTimeout(timer);
          browserChild.removeListener('exit', onExit);
          resolve(match[1]);
        }
      });
      browserChild.stderr.on('data', (chunk) => {
        const text = chunk.toString();
        if (!settled) {
          errBuf += text;
        } else if (text.trim()) {
          console.error('[Win7 BrowserHost]', text.trim());
        }
      });
    });

    browserChild.on('exit', (code, signal) => {
      if (code && code !== 0) {
        console.error(`[Win7 BrowserHost] Process exited unexpectedly (code=${code}, signal=${signal || 'none'})`);
      }
    });

    const browser = await origConnect({
      browserWSEndpoint: wsEndpoint,
      defaultViewport: launchOpts.defaultViewport !== undefined ? launchOpts.defaultViewport : null,
    });

    let pages = await browser.pages();
    for (let i = 0; i < 30 && pages.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 100));
      pages = await browser.pages();
    }
    if (pages.length === 0) {
      await browser.newPage().catch(() => {});
    }

    browser.process = () => browserChild;

    const origClose = browser.close.bind(browser);
    browser.close = async () => {
      const waitChildExit =
        browserChild.exitCode !== null
          ? Promise.resolve()
          : new Promise((resolve) => {
              const t = setTimeout(resolve, 4500);
              t.unref?.();
              browserChild.once('exit', () => {
                clearTimeout(t);
                resolve();
              });
            });
      try {
        await Promise.race([origClose(), new Promise((r) => setTimeout(r, 4000))]);
      } catch {}
      await waitChildExit;
      if (browserChild.exitCode === null) {
        try {
          browserChild.kill();
        } catch {}
      }
    };

    return browser;
  };
  win7Launch.__isWin7Launch = true;
  puppeteerMod.launch = win7Launch;
  if (puppeteerMod.default && typeof puppeteerMod.default.launch === 'function' && !puppeteerMod.default.launch.__isWin7Launch) {
    puppeteerMod.default.launch = win7Launch;
  }
  return puppeteerMod;
}

function wrapWhatsappWebJs(wwebjsMod) {
  if (!wwebjsMod || !wwebjsMod.Client || wwebjsMod.Client.__win7InjectGuarded) {
    return wwebjsMod;
  }
  const origInject = wwebjsMod.Client.prototype.inject;
  wwebjsMod.Client.prototype.inject = async function win7GuardedInject() {
    const page = this.pupPage;
    if (page) {
      await page
        .waitForFunction(
          () =>
            Boolean(
              window.Debug &&
                window.Debug.VERSION &&
                (document.querySelector('canvas') ||
                  document.querySelector('#pane-side') ||
                  document.querySelector('[data-ref]') ||
                  document.querySelector('[data-testid="qrcode"]') ||
                  document.querySelector('progress, [role="progressbar"]')),
            ),
          { timeout: 45000, polling: 300 },
        )
        .catch(() => {});
    }
    try {
      return await origInject.call(this);
    } catch (err) {
      console.error('[Win7 OpenWA Runner] Client.inject error:', err && err.message ? err.message : err);
      throw err;
    }
  };
  wwebjsMod.Client.__win7InjectGuarded = true;
  return wwebjsMod;
}

function installModuleLoadHooks(esmCache) {
  const overrideBinding = process.env.OPENWA_NATIVE_SQLITE || '';
  const useWin7Browser = process.env.OPENWA_WIN7_BROWSER === '1';
  const origLoad = Module._load;

  Module._load = function (request) {
    if (esmCache.has(request)) {
      return esmCache.get(request);
    }
    const loaded = origLoad.apply(this, arguments);
    if (request === 'better-sqlite3' && overrideBinding) {
      return wrapBetterSqlite3(loaded, overrideBinding);
    }
    if ((request === 'puppeteer' || request === 'puppeteer-core') && useWin7Browser) {
      return wrapPuppeteer(loaded);
    }
    if (request === 'whatsapp-web.js') {
      return wrapWhatsappWebJs(loaded);
    }
    return loaded;
  };
}

(async () => {
  installNode16WebShims();
  const esmCache = await loadEsmCache();
  installModuleLoadHooks(esmCache);

  const entry = process.env.OPENWA_ENTRY_PATH;
  if (!entry) {
    throw new Error('OPENWA_ENTRY_PATH environment variable is required for Win7 OpenWA runner.');
  }
  require(entry);
})().catch((err) => {
  console.error('[Win7 OpenWA Runner] Fatal startup error:', err && err.stack ? err.stack : err);
  process.exit(1);
});
