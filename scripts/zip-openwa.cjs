const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const rootDir = path.join(__dirname, '..');
const { PINNED_WWEBJS_WEB_VERSION } = require(path.join(rootDir, 'electron', 'openwa-lifecycle.cjs'));
const buildDir = path.join(rootDir, 'build');
const cacheDir = path.join(buildDir, 'cache');
const isWin7Target = process.argv.includes('--win7');
const targetDirName = isWin7Target ? 'OpenWA-win7' : 'OpenWA-win64';
const outputDirPath = path.join(buildDir, targetDirName);

if (!fs.existsSync(buildDir)) {
  fs.mkdirSync(buildDir, { recursive: true });
}

if (fs.existsSync(path.join(outputDirPath, 'dist', 'main.js')) && !process.argv.includes('--force')) {
  console.log(`${targetDirName} already staged, skipping step. Use --force to rebuild.`);
  process.exit(0);
}

/**
 * Extracts `build/Release/better_sqlite3.node` from a prebuild `.tar.gz` buffer in pure Node.
 */
function extractBetterSqliteNodeFromTarGz(tgzBuffer) {
  const tar = zlib.gunzipSync(tgzBuffer);
  let offset = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((b) => b === 0)) break;
    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const rawPrefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const name = rawPrefix ? `${rawPrefix}/${rawName}` : rawName;
    const sizeOctal = header.subarray(124, 136).toString('utf8').replace(/\0.*$/, '').trim();
    const size = parseInt(sizeOctal || '0', 8) || 0;
    offset += 512;
    if (name.endsWith('better_sqlite3.node') && size > 0) {
      return Buffer.from(tar.subarray(offset, offset + size));
    }
    offset += Math.ceil(size / 512) * 512;
  }
  throw new Error('Could not find better_sqlite3.node inside downloaded prebuild tarball.');
}

async function resolveSqliteBinary() {
  const pkgPath = path.join(rootDir, 'OpenWA', 'node_modules', 'better-sqlite3', 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const sqliteVersion = pkg.version;
  // Modern Electron 33 uses ABI 130 (x64); Electron 22 Windows 7 builds use ABI 110 (ia32) from v9.6.0
  const releaseVersion = isWin7Target ? '9.6.0' : sqliteVersion;
  const targetTag = isWin7Target
    ? `better-sqlite3-v${releaseVersion}-electron-v110-win32-ia32`
    : `better-sqlite3-v${releaseVersion}-electron-v130-win32-x64`;
  const label = isWin7Target ? 'Electron 22 (ABI 110 ia32)' : 'Electron 33 (ABI 130 x64)';

  fs.mkdirSync(cacheDir, { recursive: true });
  const cachedNodePath = path.join(cacheDir, `${targetTag}.node`);
  if (fs.existsSync(cachedNodePath)) {
    return { buffer: fs.readFileSync(cachedNodePath), label };
  }

  const cachedExtracted = isWin7Target
    ? path.join(cacheDir, 'bs3-v9-ia32', 'build', 'Release', 'better_sqlite3.node')
    : '';
  if (cachedExtracted && fs.existsSync(cachedExtracted)) {
    const buf = fs.readFileSync(cachedExtracted);
    fs.writeFileSync(cachedNodePath, buf);
    return { buffer: buf, label };
  }

  const url = `https://github.com/WiseLibs/better-sqlite3/releases/download/v${releaseVersion}/${targetTag}.tar.gz`;
  console.log(`Downloading ${label} better_sqlite3.node prebuild from ${url}...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download ${targetTag}.tar.gz: HTTP ${res.status}`);
  }
  const tgzBuffer = Buffer.from(await res.arrayBuffer());
  const nodeBuffer = extractBetterSqliteNodeFromTarGz(tgzBuffer);
  fs.writeFileSync(cachedNodePath, nodeBuffer);
  console.log(`Cached ${label} binary at ${cachedNodePath} (${nodeBuffer.length} bytes).`);
  return { buffer: nodeBuffer, label };
}

async function resolveSettledWaVersion(fallbackVersion = PINNED_WWEBJS_WEB_VERSION) {
  const registryUrl = 'https://raw.githubusercontent.com/wppconnect-team/wa-version/main/versions.json';
  const minAgeMs = 12 * 3_600_000;
  try {
    const res = await fetch(registryUrl);
    if (!res.ok) return fallbackVersion;
    const data = await res.json();
    const versions = Array.isArray(data?.versions) ? data.versions : [];
    const now = Date.now();
    for (let i = versions.length - 1; i >= 0; i -= 1) {
      const entry = versions[i];
      if (!entry?.version || entry.beta) continue;
      if (entry.expire && Date.parse(entry.expire) <= now) continue;
      const releasedAt = entry.released ? Date.parse(entry.released) : NaN;
      if (!Number.isFinite(releasedAt) || now - releasedAt >= minAgeMs) {
        return entry.version;
      }
    }
    return data?.currentVersion || fallbackVersion;
  } catch {
    return fallbackVersion;
  }
}

async function resolvePinnedWaVersionHtml(fallbackVersion = PINNED_WWEBJS_WEB_VERSION) {
  const version = await resolveSettledWaVersion(fallbackVersion);
  const waCacheDir = path.join(cacheDir, 'wa-version');
  fs.mkdirSync(waCacheDir, { recursive: true });
  const cachedHtmlPath = path.join(waCacheDir, `${version}.html`);
  if (fs.existsSync(cachedHtmlPath)) {
    const existing = fs.readFileSync(cachedHtmlPath);
    if (existing.length > 10000) return { version, buffer: existing };
  }
  const url = `https://raw.githubusercontent.com/wppconnect-team/wa-version/main/html/${version}.html`;
  console.log(`Downloading settled WhatsApp Web cache (${version})...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download WhatsApp Web cache ${version}: HTTP ${res.status}`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(cachedHtmlPath, buffer);
  console.log(`Cached WhatsApp Web HTML (${buffer.length} bytes) at ${cachedHtmlPath}`);
  return { version, buffer };
}

const SKIP_TOP_OR_NESTED_PACKAGES = new Set([
  'shreenath-auto',
  'typescript',
  'ts-node',
  'tsconfig-paths',
  'swagger-ui-dist',
  'eslint',
  'jest',
  'prettier',
  'ts-loader',
  'webpack',
  '@jest',
  '@types',
  '@bull-board',
  '@modelcontextprotocol',
  '@typescript-eslint',
  '.bin',
  '.cache',
  'rimraf',
  'supertest',
  'concurrently',
  'globals',
  'source-map-support',
  '@nestjs/cli',
  '@nestjs/testing',
  '@nestjs/schematics',
  '@angular-devkit',
  '@eslint',
  '@eslint-community',
  'babel-jest',
  'babel-plugin-istanbul',
  'babel-plugin-jest-hoist',
  'babel-preset-current-node-syntax',
  'babel-preset-jest',
  'eslint-config-prettier',
  'eslint-plugin-prettier',
  'eslint-scope',
  'eslint-visitor-keys',
  'fork-ts-checker-webpack-plugin',
  'jest-changed-files',
  'jest-circus',
  'jest-cli',
  'jest-config',
  'jest-diff',
  'jest-docblock',
  'jest-each',
  'jest-environment-node',
  'jest-haste-map',
  'jest-leak-detector',
  'jest-matcher-utils',
  'jest-message-util',
  'jest-mock',
  'jest-pnp-resolver',
  'jest-regex-util',
  'jest-resolve',
  'jest-resolve-dependencies',
  'jest-runner',
  'jest-runtime',
  'jest-snapshot',
  'jest-util',
  'jest-validate',
  'jest-watcher',
  'jest-worker',
  'terser-webpack-plugin',
  'ts-jest',
  'tsconfig-paths-webpack-plugin',
  'typescript-eslint',
  'webpack-node-externals',
  'webpack-sources',
]);

// ESM-only bundles & docs/tests inflate file counts and Windows MAX_PATH without runtime use in Electron CJS.
const SKIP_SUBDIRS = new Set([
  'dist-es',
  'test',
  'tests',
  '__tests__',
  '__mocks__',
  'docs',
  'doc',
  'example',
  'examples',
  '.github',
  'coverage',
]);

const isIgnoredRuntimeFile = (name) =>
  /\.(d\.[cm]?ts|js\.map|mjs\.map|cjs\.map|css\.map|map|tsbuildinfo|md|markdown)$/i.test(name) ||
  /^(CHANGELOG|AUTHORS|CONTRIBUTORS)(\..*)?$/i.test(name);

async function retryFsOp(op, attempts = 15, delayMs = 250) {
  for (let i = 1; i <= attempts; i += 1) {
    try {
      return op();
    } catch (err) {
      const transient = err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES');
      if (!transient || i === attempts) throw err;
      await new Promise((r) => setTimeout(r, delayMs * Math.min(i, 4)));
    }
  }
}

async function run() {
  const startedAt = Date.now();
  const { buffer: sqliteBinaryBuffer, label: sqliteLabel } = await resolveSqliteBinary();
  const pinnedWaHtml = await resolvePinnedWaVersionHtml().catch((err) => {
    console.warn('Warning: Could not bundle offline WA Web HTML cache:', err.message);
    return null;
  });

  console.log(`Staging pre-extracted ${targetDirName} runtime (${sqliteLabel})...`);
  const stagingDir = `${outputDirPath}.staging`;
  await retryFsOp(() => fs.rmSync(stagingDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 }));
  fs.mkdirSync(stagingDir, { recursive: true });

  let fileCount = 0;
  let totalBytes = 0;
  let maxRelLen = 0;
  const createdDirs = new Set([path.resolve(stagingDir)]);

  const ensureDir = (dirPath) => {
    const resolved = path.resolve(dirPath);
    if (!createdDirs.has(resolved)) {
      fs.mkdirSync(resolved, { recursive: true });
      createdDirs.add(resolved);
    }
  };

  const writeStagedBuffer = (relPath, buf) => {
    const dest = path.join(stagingDir, relPath);
    ensureDir(path.dirname(dest));
    fs.writeFileSync(dest, buf);
    fileCount += 1;
    totalBytes += buf.length;
    if (relPath.length > maxRelLen) maxRelLen = relPath.length;
  };

  const copyStagedFile = (src, relPath) => {
    const dest = path.join(stagingDir, relPath);
    ensureDir(path.dirname(dest));
    fs.copyFileSync(src, dest);
    const stat = fs.statSync(src);
    fileCount += 1;
    totalBytes += stat.size;
    if (relPath.length > maxRelLen) maxRelLen = relPath.length;
  };

  if (pinnedWaHtml) {
    writeStagedBuffer(path.join('wa-version-cache', `${pinnedWaHtml.version}.html`), pinnedWaHtml.buffer);
  }

  const copyTree = (srcRoot, relRoot, { filterFile, filterDir } = {}) => {
    if (!fs.existsSync(srcRoot)) return;
    for (const entry of fs.readdirSync(srcRoot, { withFileTypes: true })) {
      const absEntry = path.join(srcRoot, entry.name);
      const relEntry = relRoot ? `${relRoot}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (filterDir && !filterDir(entry.name, relEntry)) continue;
        copyTree(absEntry, relEntry, { filterFile, filterDir });
      } else {
        if (filterFile && !filterFile(entry.name, relEntry)) continue;
        copyStagedFile(absEntry, relEntry);
      }
    }
  };

  console.log('Copying OpenWA/dist runtime...');
  copyTree(path.join(rootDir, 'OpenWA', 'dist'), 'dist', {
    filterFile: (name) => !isIgnoredRuntimeFile(name) && !/\.spec\.js$/i.test(name),
  });

  console.log('Copying OpenWA/dashboard/dist...');
  copyTree(path.join(rootDir, 'OpenWA', 'dashboard', 'dist'), 'dashboard/dist', {
    filterFile: (name) => !/\.map$/i.test(name),
  });

  console.log('Copying pruned OpenWA/node_modules...');
  const nodeModulesPath = path.join(rootDir, 'OpenWA', 'node_modules');
  const sharpSkipPkg = isWin7Target ? '@img/sharp-win32-x64' : '@img/sharp-wasm32';

  const copyNodeModuleTree = (absDir, relDir, { isBetterSqlite = false } = {}) => {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const name = entry.name;
      if (SKIP_TOP_OR_NESTED_PACKAGES.has(name) || SKIP_SUBDIRS.has(name)) continue;
      if (isBetterSqlite && (name === 'deps' || name === 'src' || (name === 'obj' && relDir.endsWith('build/Release')))) {
        continue;
      }
      const absEntry = path.join(absDir, name);
      const relEntry = `${relDir}/${name}`;
      if (entry.isDirectory()) {
        copyNodeModuleTree(absEntry, relEntry, { isBetterSqlite });
      } else if (isBetterSqlite && relEntry === 'node_modules/better-sqlite3/build/Release/better_sqlite3.node') {
        writeStagedBuffer(relEntry, sqliteBinaryBuffer);
        console.log(`Installed ${sqliteLabel} better_sqlite3.node in ${targetDirName}.`);
      } else if (!isIgnoredRuntimeFile(name)) {
        copyStagedFile(absEntry, relEntry);
      }
    }
  };

  for (const folder of fs.readdirSync(nodeModulesPath)) {
    if (SKIP_TOP_OR_NESTED_PACKAGES.has(folder)) continue;
    const folderPath = path.join(nodeModulesPath, folder);
    try {
      const stat = fs.statSync(folderPath);
      if (stat.isDirectory()) {
        if (folder === 'better-sqlite3') {
          copyNodeModuleTree(folderPath, 'node_modules/better-sqlite3', { isBetterSqlite: true });
        } else if (folder.startsWith('@')) {
          for (const sub of fs.readdirSync(folderPath)) {
            const subKey = `${folder}/${sub}`;
            if (
              SKIP_TOP_OR_NESTED_PACKAGES.has(subKey) ||
              SKIP_TOP_OR_NESTED_PACKAGES.has(sub) ||
              subKey === sharpSkipPkg
            ) {
              continue;
            }
            copyNodeModuleTree(path.join(folderPath, sub), `node_modules/${subKey}`);
          }
        } else {
          copyNodeModuleTree(folderPath, `node_modules/${folder}`);
        }
      } else if (!isIgnoredRuntimeFile(folder)) {
        copyStagedFile(folderPath, `node_modules/${folder}`);
      }
    } catch {
      // Ignore transient/symlink errors
    }
  }

  copyStagedFile(path.join(rootDir, 'OpenWA', 'package.json'), 'package.json');

  await retryFsOp(() => fs.rmSync(outputDirPath, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 }), 20, 400);
  try {
    await retryFsOp(() => fs.renameSync(stagingDir, outputDirPath), 20, 400);
  } catch (err) {
    const transient = err && (err.code === 'EPERM' || err.code === 'EBUSY' || err.code === 'EACCES');
    if (!transient) throw err;
    console.warn(`Directory rename hit ${err.code}; copying staged runtime directly into ${targetDirName}...`);
    fs.cpSync(stagingDir, outputDirPath, { recursive: true, force: true });
    fs.rmSync(stagingDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  }

  console.log(
    `Success: Staged ${targetDirName} (${fileCount} files, ${(totalBytes / 1048576).toFixed(1)} MB, maxRelPath=${maxRelLen}) in ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`,
  );
}

run().catch((err) => {
  console.error(`Failed to stage ${targetDirName}:`, err);
  process.exit(1);
});
