const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const toIco = require('to-ico');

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
  console.log('Desktop ICO preparation complete.');
}

if (require.main === module) {
  generateDesktopIcons().catch((err) => {
    console.error('Failed to prepare desktop ICO:', err);
    process.exit(1);
  });
}

module.exports = { generateDesktopIcons };
