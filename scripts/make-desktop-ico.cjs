const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const toIco = require('to-ico');

/**
 * Generates square-padded PNG and multi-resolution ICO small icons for light/dark themes.
 */
async function generateSmallThemeVariant(srcPng, { tone, buildDir, publicDir }) {
  if (!fs.existsSync(srcPng)) {
    console.warn(`Small icon source not found for ${tone} theme:`, srcPng);
    return;
  }

  const renderSquare = async (size) => {
    const inner = Math.max(12, Math.round(size * 0.88));
    const innerBuf = await sharp(srcPng)
      .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();

    return sharp({
      create: {
        width: size,
        height: size,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([{ input: innerBuf, gravity: 'centre' }])
      .png()
      .toBuffer();
  };

  // Multi-resolution small ICO for Electron BrowserWindow titlebar, Task View, and running taskbar button.
  const icoSizes = [256, 128, 64, 48, 40, 32, 24, 20, 16];
  const icoBuffers = await Promise.all(icoSizes.map(renderSquare));
  const icoDest = path.join(buildDir, `small-${tone}.ico`);
  fs.writeFileSync(icoDest, await toIco(icoBuffers));
  console.log('Wrote', icoDest);

  // High-DPI PNG for Electron Tray / fallback small nativeImage.
  const trayDest = path.join(buildDir, `small-${tone}.png`);
  fs.writeFileSync(trayDest, await renderSquare(64));
  console.log('Wrote', trayDest);

  // 32x32 PNG favicon for index.html and browser/webview tab icons.
  const faviconDest = path.join(publicDir, `favicon-${tone}.png`);
  fs.writeFileSync(faviconDest, await renderSquare(32));
  console.log('Wrote', faviconDest);
}

async function generateDesktopIcons() {
  const repoRoot = path.resolve(__dirname, '..');
  const appIconPc = path.join(repoRoot, 'App Icon', 'PC Icon.png');
  const rootPcPng = path.join(repoRoot, 'icon-pc.png');
  const rootPcIco = path.join(repoRoot, 'icon-pc.ico');
  const buildDir = path.join(repoRoot, 'build');
  const iconsDir = path.join(buildDir, 'icons');
  const publicDir = path.join(repoRoot, 'public');

  const pngSrc = fs.existsSync(appIconPc) ? appIconPc : rootPcPng;
  if (!fs.existsSync(pngSrc)) {
    throw new Error('No desktop icon source found at App Icon/PC Icon.png or icon-pc.png');
  }

  fs.mkdirSync(buildDir, { recursive: true });
  fs.mkdirSync(iconsDir, { recursive: true });
  fs.mkdirSync(publicDir, { recursive: true });

  // Sync root icon-pc.png with App Icon/PC Icon.png so desktop React views always import the current asset.
  if (path.resolve(pngSrc) !== path.resolve(rootPcPng)) {
    fs.copyFileSync(pngSrc, rootPcPng);
    console.log('Synced', rootPcPng, 'from', pngSrc);
  }

  // Remove legacy pre-redesign backup if present.
  const staleOriginal = path.join(buildDir, 'icon-pc-original.ico');
  if (fs.existsSync(staleOriginal)) {
    fs.rmSync(staleOriginal, { force: true });
    console.log('Removed stale legacy icon:', staleOriginal);
  }

  const sizes = [256, 128, 64, 48, 32, 16];
  const buffers = [];
  for (const s of sizes) {
    const outPng = path.join(iconsDir, `icon-${s}.png`);
    const buf = await sharp(pngSrc)
      .resize(s, s, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    fs.writeFileSync(outPng, buf);
    buffers.push(buf);
    console.log('Wrote', outPng);
  }

  const icoBuf = await toIco(buffers);
  for (const destIco of [path.join(buildDir, 'icon.ico'), path.join(buildDir, 'icon-pc.ico'), rootPcIco]) {
    fs.writeFileSync(destIco, icoBuf);
    console.log('Wrote', destIco);
  }

  // Export crisp web/notification icon used by index.html and Notification API.
  const webIconBuf = await sharp(pngSrc)
    .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const publicIconPath = path.join(publicDir, 'icon.png');
  fs.writeFileSync(publicIconPath, webIconBuf);
  console.log('Wrote', publicIconPath);

  // Generate small theme-aware icons (Small PC - Dark on light bg; Small PC - Light on dark bg).
  const smallVariants = [
    { tone: 'light', src: path.join(repoRoot, 'App Icon', 'Small PC - Dark.png') },
    { tone: 'dark', src: path.join(repoRoot, 'App Icon', 'Small PC - Light.png') },
  ];
  for (const variant of smallVariants) {
    await generateSmallThemeVariant(variant.src, { tone: variant.tone, buildDir, publicDir });
  }

  console.log('Desktop ICO preparation complete.');
}

if (require.main === module) {
  generateDesktopIcons().catch((err) => {
    console.error('Failed to prepare desktop ICO:', err);
    process.exit(1);
  });
}

module.exports = { generateDesktopIcons };
