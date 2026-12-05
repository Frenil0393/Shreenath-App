const Module = require('module');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

/**
 * Electron 33's utilityProcess embeds Node 20 without Node 22+'s require(esm)
 * support or worker_threads.markAsUncloneable (expected by undici 8+).
 * Mirror the Win7 runner shims so bundled OpenWA runs reliably on Win10/11.
 */
function installUtilityProcessShims() {
  const wt = require('worker_threads');
  if (wt && !wt.markAsUncloneable) {
    wt.markAsUncloneable = () => {};
  }

  const dc = require('diagnostics_channel');
  if (dc && !dc.tracingChannel) {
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
}

async function preloadEsmDependencies(entryPath) {
  const esmCache = new Map();
  try {
    const entryDir = entryPath ? path.dirname(entryPath) : process.cwd();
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
    console.warn('[OpenWA Runner] Could not preload archiver:', err && err.message ? err.message : err);
  }
  return esmCache;
}

function installEsmModuleHook(esmCache) {
  if (esmCache.size === 0) return;
  const origLoad = Module._load;
  Module._load = function (request) {
    if (esmCache.has(request)) {
      return esmCache.get(request);
    }
    return origLoad.apply(this, arguments);
  };
}

function ensureRuntimeDirectories() {
  const dirs = [
    process.env.OPENWA_DATA_DIR ? path.join(process.env.OPENWA_DATA_DIR, 'data') : path.join(process.cwd(), 'data'),
    process.env.OPENWA_DATA_DIR ? path.join(process.env.OPENWA_DATA_DIR, 'wa-version-cache') : '',
  ].filter(Boolean);
  for (const dir of dirs) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {}
  }
}

(async () => {
  installUtilityProcessShims();
  ensureRuntimeDirectories();
  const entry = process.env.OPENWA_ENTRY_PATH;
  if (!entry) {
    throw new Error('OPENWA_ENTRY_PATH environment variable is required for OpenWA runner.');
  }
  const esmCache = await preloadEsmDependencies(entry);
  installEsmModuleHook(esmCache);
  require(entry);
})().catch((err) => {
  console.error('[OpenWA Runner] Fatal startup error:', err && err.stack ? err.stack : err);
  process.exit(1);
});
