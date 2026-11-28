const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

(async function main() {
  try {
    const repoRoot = path.resolve(__dirname, '..');
    const appIconMobile = path.join(repoRoot, 'App Icon', 'Mobile Icon.png');
    const rootMobile = path.join(repoRoot, 'icon-mobile.png');
    const src = fs.existsSync(appIconMobile) ? appIconMobile : rootMobile;
    if (!fs.existsSync(src)) {
      console.error('Source mobile icon not found at', src);
      process.exit(2);
    }

    const iconSize = 320;
    const cornerRadius = 72;
    const roundedMask = Buffer.from(
      `<svg width="${iconSize}" height="${iconSize}" viewBox="0 0 ${iconSize} ${iconSize}"><rect x="0" y="0" width="${iconSize}" height="${iconSize}" rx="${cornerRadius}" ry="${cornerRadius}" fill="#fff"/></svg>`,
    );
    const centeredIcon = await sharp(src)
      .resize(iconSize, iconSize, { fit: 'cover' })
      .composite([{ input: roundedMask, blend: 'dest-in' }])
      .png()
      .toBuffer();

    const androidRes = path.join(repoRoot, 'android', 'app', 'src', 'main', 'res');
    const targets = [
      { dir: 'drawable', bg: { r: 255, g: 255, b: 255, alpha: 1 } },
      { dir: 'drawable-land', bg: { r: 255, g: 255, b: 255, alpha: 1 } },
      { dir: 'drawable-port', bg: { r: 255, g: 255, b: 255, alpha: 1 } },
      { dir: 'drawable-night', bg: { r: 5, g: 5, b: 10, alpha: 1 } },
    ];

    const pad = Math.floor((1024 - iconSize) / 2);
    for (const { dir, bg } of targets) {
      const outDir = path.join(androidRes, dir);
      fs.mkdirSync(outDir, { recursive: true });
      const out = path.join(outDir, 'splash.png');
      const buf = await sharp({
        create: { width: 1024, height: 1024, channels: 4, background: bg },
      })
        .composite([{ input: centeredIcon, top: pad, left: pad }])
        .png()
        .toBuffer();
      fs.writeFileSync(out, buf);
      console.log('Wrote', out);
    }

    console.log('Splash generation complete.');
  } catch (err) {
    console.error('Failed to generate splash images:', err);
    process.exit(1);
  }
})();
