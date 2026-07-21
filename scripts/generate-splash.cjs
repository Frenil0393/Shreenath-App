const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

(async function main(){
  try {
    const repoRoot = path.resolve(__dirname, '..');
    const src = path.join(repoRoot, 'icon-mobile.png');
    if (!fs.existsSync(src)) {
      console.error('Source icon-mobile.png not found at', src);
      process.exit(2);
    }

    const androidRes = path.join(repoRoot, 'android', 'app', 'src', 'main', 'res');
    const targets = [
      'drawable',
      'drawable-land',
      'drawable-port',
      'drawable-night'
    ];

    for (const t of targets) {
      const outDir = path.join(androidRes, t);
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
      const out = path.join(outDir, 'splash.png');
      // create a 1024x1024 PNG for splash (will be scaled by Android)
      const buf = await sharp(src).resize(1024, 1024, { fit: 'cover' }).png().toBuffer();
      fs.writeFileSync(out, buf);
      console.log('Wrote', out);
    }

    console.log('Splash generation complete.');
  } catch (err) {
    console.error('Failed to generate splash images:', err);
    process.exit(1);
  }
})();
