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

    // 2. Verify Electron background-service switches window small icon by theme polarity
    const { createBackgroundService } = require(path.join(repoRoot, 'electron', 'background-service.cjs'));
    const iconCalls = [];
    const fakeWin = {
      isDestroyed: () => false,
      setIcon: (iconArg) => iconCalls.push(String(iconArg)),
      on: () => {},
      webContents: { setBackgroundThrottling: () => {} },
    };
    const fakeNativeTheme = {
      themeSource: 'system',
      shouldUseDarkColors: false,
      on: () => {},
    };
    const bg = createBackgroundService({
      app: {
        isPackaged: false,
        getPath: () => tmpUserData,
      },
      ipcMain: { handle: () => {}, on: () => {} },
      BrowserWindow: function () {},
      Tray: function () {},
      Menu: { buildFromTemplate: () => ({}) },
      nativeImage: {
        createFromPath: (p) => ({ isEmpty: () => false, path: p }),
        createFromBuffer: () => ({ isEmpty: () => false }),
        createEmpty: () => ({ isEmpty: () => true }),
      },
      nativeTheme: fakeNativeTheme,
      baseDir: path.join(repoRoot, 'electron'),
    });

    bg.attachWindow(fakeWin);
    assert.ok(bg.getWindowIconPath('light').endsWith('small-light.ico'), 'light theme must resolve small-light.ico');
    assert.ok(bg.getWindowIconPath('dark').endsWith('small-dark.ico'), 'dark theme must resolve small-dark.ico');

    bg.setWindowTheme({ theme: 'dark', resolvedTheme: 'dark' });
    assert.strictEqual(fakeNativeTheme.themeSource, 'dark');
    assert.ok(iconCalls.at(-1).endsWith('small-dark.ico'), 'window icon must switch to small-dark.ico in dark mode');

    bg.setWindowTheme({ theme: 'light', resolvedTheme: 'light' });
    assert.strictEqual(fakeNativeTheme.themeSource, 'light');
    assert.ok(iconCalls.at(-1).endsWith('small-light.ico'), 'window icon must switch to small-light.ico in light mode');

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
