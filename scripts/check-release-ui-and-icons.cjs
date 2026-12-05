const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');
const sharp = require('sharp');

async function runChecks() {
  const repoRoot = path.resolve(__dirname, '..');
  const tmpUserData = fs.mkdtempSync(path.join(os.tmpdir(), 'shreenath-bg-check-'));

  try {
    // 1. Verify small theme PNGs and ICOs generated cleanly from App Icon/
    for (const tone of ['light', 'dark']) {
      const pngPath = path.join(repoRoot, 'build', `small-${tone}.png`);
      const icoPath = path.join(repoRoot, 'build', `small-${tone}.ico`);
      const faviconPath = path.join(repoRoot, 'public', `favicon-${tone}.png`);
      assert.ok(fs.existsSync(pngPath), `Missing ${pngPath}`);
      assert.ok(fs.existsSync(icoPath), `Missing ${icoPath}`);
      assert.ok(fs.existsSync(faviconPath), `Missing ${faviconPath}`);

      const meta = await sharp(pngPath).metadata();
      assert.strictEqual(meta.width, 64, `${pngPath} should be square 64px`);
      assert.strictEqual(meta.height, 64, `${pngPath} should be square 64px`);

      const favMeta = await sharp(faviconPath).metadata();
      assert.strictEqual(favMeta.width, 32, `${faviconPath} should be 32x32`);
      assert.strictEqual(favMeta.height, 32, `${faviconPath} should be 32x32`);
    }

    // Verify light background icon has dark opaque strokes and dark background icon has white strokes
    const lightStats = await sharp(path.join(repoRoot, 'build', 'small-light.png')).stats();
    assert.ok(lightStats.channels[0].mean < 100, 'small-light.png must use dark pixels for light mode contrast');
    const darkStats = await sharp(path.join(repoRoot, 'build', 'small-dark.png')).stats();
    assert.ok(darkStats.channels[0].max > 240, 'small-dark.png must use white pixels for dark mode contrast');

    // 2. Verify Electron background-service switches window small icon & taskbar AppDetails by theme polarity
    const { createBackgroundService } = require(path.join(repoRoot, 'electron', 'background-service.cjs'));
    const iconCalls = [];
    const appDetailsCalls = [];
    const windowListeners = new Map();
    const balloonCalls = [];
    const fakeWin = {
      isDestroyed: () => false,
      hide: () => {},
      setIcon: (iconArg) => iconCalls.push(String(iconArg)),
      setAppDetails: (details) => appDetailsCalls.push(details),
      on: (evt, fn) => {
        if (!windowListeners.has(evt)) windowListeners.set(evt, []);
        windowListeners.get(evt).push(fn);
      },
      webContents: { setBackgroundThrottling: () => {} },
    };
    const fakeNativeTheme = {
      themeSource: 'system',
      shouldUseDarkColors: false,
      on: () => {},
    };
    const FakeTray = function () {
      return {
        isDestroyed: () => false,
        setToolTip: () => {},
        setContextMenu: () => {},
        setImage: () => {},
        on: () => {},
        displayBalloon: (payload) => balloonCalls.push(payload),
      };
    };
    const trayMenus = [];
    const bg = createBackgroundService({
      app: {
        isPackaged: false,
        getPath: () => tmpUserData,
      },
      ipcMain: { handle: () => {}, on: () => {} },
      BrowserWindow: function () {},
      Tray: FakeTray,
      Menu: {
        buildFromTemplate: (tpl) => {
          trayMenus.push(tpl);
          return tpl;
        },
      },
      nativeImage: {
        createFromPath: (p) => ({ isEmpty: () => false, path: p }),
        createFromBuffer: () => ({ isEmpty: () => false }),
        createEmpty: () => ({ isEmpty: () => true }),
      },
      nativeTheme: fakeNativeTheme,
      baseDir: path.join(repoRoot, 'electron'),
    });

    bg.attachWindow(fakeWin);
    if (process.platform === 'win32') {
      const closeHandlers = windowListeners.get('close') || [];
      assert.ok(closeHandlers.length > 0, 'close handler must be registered');
      closeHandlers[0]({ preventDefault: () => {} });
      assert.strictEqual(trayMenus.at(-1).length, 1, 'tray context menu must contain only Quit Shreenath Auto');
      assert.strictEqual(trayMenus.at(-1)[0].label, 'Quit Shreenath Auto');
      assert.strictEqual(balloonCalls.length, 1, 'tray notice balloon must appear on first close');
      closeHandlers[0]({ preventDefault: () => {} });
      assert.strictEqual(balloonCalls.length, 1, 'tray notice balloon must not repeat on subsequent closes');

      // Re-create service simulating app restart / next day with same userData
      const win2Listeners = new Map();
      const fakeWin2 = { ...fakeWin, on: (evt, fn) => win2Listeners.set(evt, fn) };
      const bgRestarted = createBackgroundService({
        app: { isPackaged: false, getPath: () => tmpUserData },
        ipcMain: { handle: () => {}, on: () => {} },
        BrowserWindow: function () {},
        Tray: FakeTray,
        Menu: { buildFromTemplate: () => ({}) },
        nativeImage: {
          createFromPath: (p) => ({ isEmpty: () => false, path: p }),
          createFromBuffer: () => ({ isEmpty: () => false }),
          createEmpty: () => ({ isEmpty: () => true }),
        },
        nativeTheme: fakeNativeTheme,
        baseDir: path.join(repoRoot, 'electron'),
      });
      bgRestarted.attachWindow(fakeWin2);
      win2Listeners.get('close')({ preventDefault: () => {} });
      assert.strictEqual(balloonCalls.length, 1, 'tray notice balloon must stay suppressed across restarts/days');
    }
    assert.ok(bg.getWindowIconPath('light').endsWith('small-light.ico'), 'light theme must resolve small-light.ico');
    assert.ok(bg.getWindowIconPath('dark').endsWith('small-dark.ico'), 'dark theme must resolve small-dark.ico');

    const parseIcoMap = (icoBuf) => {
      const count = icoBuf.readUInt16LE(4);
      const map = new Map();
      for (let i = 0; i < count; i += 1) {
        const off = 6 + i * 16;
        const w = icoBuf.readUInt8(off) || 256;
        const size = icoBuf.readUInt32LE(off + 8);
        const ptr = icoBuf.readUInt32LE(off + 12);
        map.set(w, icoBuf.subarray(ptr, ptr + size));
      }
      return map;
    };

    const lightIcoMap = parseIcoMap(fs.readFileSync(bg.getWindowIconPath('light')));
    const darkIcoMap = parseIcoMap(fs.readFileSync(bg.getWindowIconPath('dark')));
    assert.ok(lightIcoMap.has(256) && lightIcoMap.has(32) && lightIcoMap.has(16), 'small-light.ico must include multi-DPI sizes up to 256px');
    assert.ok(darkIcoMap.has(256) && darkIcoMap.has(32) && darkIcoMap.has(16), 'small-dark.ico must include multi-DPI sizes up to 256px');

    bg.setWindowTheme({ theme: 'dark', resolvedTheme: 'dark' });
    assert.strictEqual(fakeNativeTheme.themeSource, 'dark');
    const darkSetIconPath = iconCalls.at(-1);
    assert.ok(
      darkSetIconPath.endsWith('small-dark.ico') || /small-win-dark-os-light-\d+\.ico$/.test(darkSetIconPath),
      `unexpected dark window icon path: ${darkSetIconPath}`,
    );

    bg.setWindowTheme({ theme: 'light', resolvedTheme: 'light' });
    assert.strictEqual(fakeNativeTheme.themeSource, 'light');
    const lightSetIconPath = iconCalls.at(-1);
    assert.ok(
      lightSetIconPath.endsWith('small-light.ico') || /small-win-light-os-dark-\d+\.ico$/.test(lightSetIconPath),
      `unexpected light window icon path: ${lightSetIconPath}`,
    );

    if (/small-win-light-os-dark-\d+\.ico$/.test(lightSetIconPath)) {
      const compMap = parseIcoMap(fs.readFileSync(lightSetIconPath));
      assert.ok(compMap.get(16).equals(lightIcoMap.get(16)), 'composite icon 16px titlebar entry must match light app theme');
      assert.ok(compMap.get(256).equals(darkIcoMap.get(256)), 'composite icon 256px Task View entry must match dark OS shell theme');
    }

    if (process.platform === 'win32') {
      assert.ok(appDetailsCalls.length > 0, 'Win10/11 must call setAppDetails to decouple taskbar icon from Start Menu shortcut');
      const lastAppDetails = appDetailsCalls.at(-1);
      assert.ok(/^com\.shreenath\.auto\.desktop\.taskbar\.(light|dark)$/.test(lastAppDetails.appId), 'taskbar appId must include tone');
      assert.ok(/small-(light|dark)\.ico$/.test(lastAppDetails.appIconPath), 'taskbar appIconPath must use small-light/dark.ico');
      assert.strictEqual(lastAppDetails.relaunchDisplayName, 'Shreenath Auto');
    }

    // 3. Bundle React + ReleaseNotesMarkdown together cleanly from repoRoot and verify SSR HTML
    const bundleOut = path.join(tmpUserData, 'ReleaseNotesMarkdownBundle.cjs');
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { renderToStaticMarkup } from 'react-dom/server';
          import ReleaseNotesMarkdown, { parseReleaseNotesMarkdown } from './src/components/ReleaseNotesMarkdown.tsx';
          export function renderSample(markdown) {
            return {
              blocks: parseReleaseNotesMarkdown(markdown),
              html: renderToStaticMarkup(React.createElement(ReleaseNotesMarkdown, { markdown })),
            };
          }
        `,
        resolveDir: repoRoot,
        loader: 'tsx',
      },
      outfile: bundleOut,
      bundle: true,
      platform: 'node',
      format: 'cjs',
    });

    const mdMod = require(bundleOut);
    const sampleReleaseMd = [
      '### Highlights',
      '',
      '- **Theme Icons**: Uses `Small PC - Dark.png` in Light Mode & *Small PC - Light.png* in Dark Mode.',
      '- **Markdown Notes**: Clean preview instead of raw `###` markers.',
      '',
      '1. First numbered step',
      '2. See [Release Guide](https://github.com/Frenil0393/Shreenath-App/releases)',
      '',
      '---',
      '> Restart app cleanly to finish update.',
    ].join('\n');

    const { blocks, html } = mdMod.renderSample(sampleReleaseMd);
    assert.strictEqual(blocks[0].type, 'heading');
    assert.strictEqual(blocks[0].level, 3);
    assert.strictEqual(blocks[1].type, 'bulletList');
    assert.strictEqual(blocks[1].items.length, 2);
    assert.strictEqual(blocks[2].type, 'orderedList');
    assert.strictEqual(blocks[3].type, 'hr');
    assert.strictEqual(blocks[4].type, 'blockquote');

    assert.ok(!html.includes('### Highlights'), 'Rendered release notes must not show raw ### heading prefix');
    assert.ok(html.includes('Highlights</div>'), 'Rendered release notes must render clean heading text');
    assert.ok(html.includes('>###</code>'), 'Inline code ### should preserve its literal text inside <code>');
    assert.ok(!html.includes('**Theme Icons**'), 'Rendered release notes must convert **bold** syntax');
    assert.ok(html.includes('<strong'), 'Rendered release notes must render <strong> elements');
    assert.ok(html.includes('<code'), 'Rendered release notes must render <code> elements');
    assert.ok(html.includes('<ul'), 'Rendered release notes must render <ul> bullet lists');
    assert.ok(html.includes('<ol'), 'Rendered release notes must render <ol> ordered lists');
    assert.ok(html.includes('<hr'), 'Rendered release notes must render <hr> dividers');
    assert.ok(html.includes('<blockquote'), 'Rendered release notes must render <blockquote> elements');
    assert.ok(html.includes('Release Guide'), 'Rendered release notes must preserve link label text');
    assert.ok(!html.includes('https://github.com'), 'Rendered link text should hide raw URL brackets');

    console.log('ALL RELEASE UI & THEME ICON CHECKS PASSED!');
  } finally {
    fs.rmSync(tmpUserData, { recursive: true, force: true });
  }
}

runChecks().catch((err) => {
  console.error(err);
  process.exit(1);
});
