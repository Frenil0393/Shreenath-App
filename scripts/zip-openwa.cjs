const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

let AdmZip;
try {
  AdmZip = require(path.join(__dirname, '..', 'OpenWA', 'node_modules', 'adm-zip'));
} catch (err) {
  console.error('Error: "adm-zip" package not found. Please run npm install in OpenWA first.');
  process.exit(1);
}

const rootDir = path.join(__dirname, '..');
const buildDir = path.join(rootDir, 'build');
const cacheDir = path.join(buildDir, 'cache');
const isWin7Target = process.argv.includes('--win7');
const outputZipPath = path.join(buildDir, isWin7Target ? 'OpenWA-win7.zip' : 'OpenWA.zip');

if (!fs.existsSync(buildDir)) {
  fs.mkdirSync(buildDir, { recursive: true });
}

if (fs.existsSync(outputZipPath) && !process.argv.includes('--force')) {
  console.log(`${path.basename(outputZipPath)} already exists, skipping zip step. Use --force to rebuild.`);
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

async function resolvePinnedWaVersionHtml(version = '2.3000.1054710185-alpha') {
  const waCacheDir = path.join(cacheDir, 'wa-version');
  fs.mkdirSync(waCacheDir, { recursive: true });
  const cachedHtmlPath = path.join(waCacheDir, `${version}.html`);
  if (fs.existsSync(cachedHtmlPath)) {
    const existing = fs.readFileSync(cachedHtmlPath);
    if (existing.length > 10000) return { version, buffer: existing };
  }
  const url = `https://raw.githubusercontent.com/wppconnect-team/wa-version/main/html/${version}.html`;
  console.log(`Downloading pinned WhatsApp Web cache (${version})...`);
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to download WhatsApp Web cache ${version}: HTTP ${res.status}`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(cachedHtmlPath, buffer);
  console.log(`Cached WhatsApp Web HTML (${buffer.length} bytes) at ${cachedHtmlPath}`);
  return { version, buffer };
}

async function run() {
  const { buffer: sqliteBinaryBuffer, label: sqliteLabel } = await resolveSqliteBinary();
  const pinnedWaHtml = await resolvePinnedWaVersionHtml().catch((err) => {
    console.warn('Warning: Could not bundle offline WA Web HTML cache:', err.message);
    return null;
  });

  console.log(`Initializing ${path.basename(outputZipPath)} archive (${sqliteLabel})...`);
  const zip = new AdmZip();

  if (pinnedWaHtml) {
    zip.addFile(`wa-version-cache/${pinnedWaHtml.version}.html`, pinnedWaHtml.buffer);
  }

  console.log('Adding OpenWA/dist...');
  zip.addLocalFolder(path.join(rootDir, 'OpenWA', 'dist'), 'dist');

  console.log('Adding OpenWA/dashboard/dist...');
  zip.addLocalFolder(path.join(rootDir, 'OpenWA', 'dashboard', 'dist'), 'dashboard/dist');

  console.log('Adding OpenWA/node_modules folder by folder...');
  const nodeModulesPath = path.join(rootDir, 'OpenWA', 'node_modules');
  const folders = fs.readdirSync(nodeModulesPath);

  const skipFolders = new Set([
    'shreenath-auto', 'eslint', 'jest', 'prettier',
    'ts-loader', 'webpack', '@jest',
    '@typescript-eslint', '.bin', '.cache', 'rimraf', 'supertest',
    'concurrently', 'globals', 'source-map-support',
    '@nestjs/cli', '@nestjs/testing', '@nestjs/schematics',
    '@angular-devkit', '@eslint', '@eslint-community',
    'babel-jest', 'babel-plugin-istanbul', 'babel-plugin-jest-hoist',
    'babel-preset-current-node-syntax', 'babel-preset-jest',
    'eslint-config-prettier', 'eslint-plugin-prettier', 'eslint-scope', 'eslint-visitor-keys',
    'fork-ts-checker-webpack-plugin', 'jest-changed-files', 'jest-circus', 'jest-cli',
    'jest-config', 'jest-diff', 'jest-docblock', 'jest-each', 'jest-environment-node',
    'jest-haste-map', 'jest-leak-detector', 'jest-matcher-utils', 'jest-message-util',
    'jest-mock', 'jest-pnp-resolver', 'jest-regex-util', 'jest-resolve',
    'jest-resolve-dependencies', 'jest-runner', 'jest-runtime', 'jest-snapshot',
    'jest-util', 'jest-validate', 'jest-watcher', 'jest-worker',
    'terser-webpack-plugin', 'ts-jest', 'tsconfig-paths-webpack-plugin',
    'typescript-eslint', 'webpack-node-externals', 'webpack-sources',
  ]);

  const isIgnoredRuntimeFile = (name) =>
    /\.(d\.[cm]?ts|js\.map|mjs\.map|cjs\.map|css\.map|map|tsbuildinfo|md|markdown)$/i.test(name);

  const addFilteredFolder = (absDir, zipRelDir, { isBetterSqlite = false } = {}) => {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (skipFolders.has(entry.name)) continue;
      const absEntry = path.join(absDir, entry.name);
      const zipRelEntry = `${zipRelDir}/${entry.name}`;
      if (entry.isDirectory()) {
        addFilteredFolder(absEntry, zipRelEntry, { isBetterSqlite });
      } else if (isBetterSqlite && zipRelEntry === 'node_modules/better-sqlite3/build/Release/better_sqlite3.node') {
        zip.addFile(zipRelEntry, sqliteBinaryBuffer);
        console.log(`Replaced better_sqlite3.node inside ${path.basename(outputZipPath)} with ${sqliteLabel} binary.`);
      } else if (!isIgnoredRuntimeFile(entry.name)) {
        zip.addLocalFile(absEntry, zipRelDir);
      }
    }
  };

  for (const folder of folders) {
    if (skipFolders.has(folder)) continue;
    const folderPath = path.join(nodeModulesPath, folder);
    try {
      const stat = fs.statSync(folderPath);
      if (stat.isDirectory()) {
        if (folder === 'better-sqlite3') {
          addFilteredFolder(folderPath, 'node_modules/better-sqlite3', { isBetterSqlite: true });
        } else if (folder.startsWith('@')) {
          const subFolders = fs.readdirSync(folderPath);
          for (const sub of subFolders) {
            const subKey = `${folder}/${sub}`;
            if (skipFolders.has(subKey) || skipFolders.has(sub)) continue;
            addFilteredFolder(path.join(folderPath, sub), `node_modules/${folder}/${sub}`);
          }
        } else {
          addFilteredFolder(folderPath, `node_modules/${folder}`);
        }
      } else if (!isIgnoredRuntimeFile(folder)) {
        zip.addLocalFile(folderPath, 'node_modules');
      }
    } catch (e) {
      // Ignore read/symlink errors
    }
  }

  console.log('Adding OpenWA/package.json...');
  zip.addLocalFile(path.join(rootDir, 'OpenWA', 'package.json'));

  console.log('Writing zip archive to disk (this may take a few seconds)...');
  zip.writeZip(outputZipPath);
  console.log('Success: Zip archive created at:', outputZipPath);
}

run().catch((err) => {
  console.error('Failed to package OpenWA.zip:', err);
  process.exit(1);
});
