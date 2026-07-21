const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

(async function main(){
  try {
    const repoRoot = path.resolve(__dirname, '..');
    const srcIcon = path.join(repoRoot, 'icon-mobile.png');
    if (!fs.existsSync(srcIcon)) {
      console.error('Source mobile icon not found at', srcIcon);
      process.exit(2);
    }

    // Android mipmap sizes (approx px)
    const mipmaps = {
      'mipmap-ldpi': 36,
      'mipmap-mdpi': 48,
      'mipmap-hdpi': 72,
      'mipmap-xhdpi': 96,
      'mipmap-xxhdpi': 144,
      'mipmap-xxxhdpi': 192
    };

    const androidRes = path.join(repoRoot, 'android', 'app', 'src', 'main', 'res');
    // Ensure resources/android/icon exists for other tooling
    const resourcesIconDir = path.join(repoRoot, 'resources', 'android', 'icon');
    if (!fs.existsSync(resourcesIconDir)) fs.mkdirSync(resourcesIconDir, { recursive: true });

    for (const [folder, size] of Object.entries(mipmaps)) {
      const outDir = path.join(androidRes, folder);
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
      const outPath = path.join(outDir, 'ic_launcher.png');
      const buf = await sharp(srcIcon).resize(size, size, { fit: 'cover' }).png().toBuffer();
      fs.writeFileSync(outPath, buf);
      console.log('Wrote', outPath);

      // Also write into resources/android/icon for the largest size only (xxxhdpi)
      if (folder === 'mipmap-xxxhdpi') {
        const resOut = path.join(resourcesIconDir, 'drawable-xxxhdpi-icon.png');
        fs.writeFileSync(resOut, buf);
        console.log('Wrote', resOut);
      }
    }

    // Also place a copy into android assets public area if exists
    const publicAssets = path.join(repoRoot, 'android', 'app', 'src', 'main', 'assets', 'public');
    if (fs.existsSync(publicAssets)) {
      const dest = path.join(publicAssets, 'icon.png');
      const bufBig = await sharp(srcIcon).resize(512, 512, { fit: 'cover' }).png().toBuffer();
      fs.writeFileSync(dest, bufBig);
      console.log('Wrote', dest);
    }

    console.log('Mobile icon generation complete.');
  } catch (err) {
    console.error('Failed to generate mobile icons:', err);
    process.exit(1);
  }
})();
