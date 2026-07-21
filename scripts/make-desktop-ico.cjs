const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const toIco = require('to-ico');

(async function main(){
  try {
    const repoRoot = path.resolve(__dirname, '..');
    const pngSrc = path.join(repoRoot, 'icon-pc.png');
    const icoSrc = path.join(repoRoot, 'icon-pc.ico');
    const buildDir = path.join(repoRoot, 'build');
    if (!fs.existsSync(buildDir)) fs.mkdirSync(buildDir, { recursive: true });

    // If a raw ICO was provided, keep a copy as a backup
    if (fs.existsSync(icoSrc)) {
      const backup = path.join(buildDir, 'icon-pc-original.ico');
      fs.copyFileSync(icoSrc, backup);
      console.log('Copied provided ICO to', backup);
    }

    // Prefer generating a multi-size ICO from the provided PNG (if present)
    if (fs.existsSync(pngSrc)) {
      const sizes = [256, 128, 64, 48, 32, 16];
      const buffers = [];
      const iconsDir = path.join(buildDir, 'icons');
      if (!fs.existsSync(iconsDir)) fs.mkdirSync(iconsDir, { recursive: true });
      for (const s of sizes) {
        const outPng = path.join(iconsDir, `icon-${s}.png`);
        const buf = await sharp(pngSrc).resize(s, s, { fit: 'cover' }).png().toBuffer();
        fs.writeFileSync(outPng, buf);
        buffers.push(buf);
        console.log('Wrote', outPng);
      }
      const icoBuf = await toIco(buffers);
      const outIco = path.join(buildDir, 'icon.ico');
      fs.writeFileSync(outIco, icoBuf);
      console.log('Wrote', outIco);
    } else if (fs.existsSync(icoSrc)) {
      // If no PNG, but ICO provided, copy it into build/icon.ico
      const dest = path.join(buildDir, 'icon.ico');
      fs.copyFileSync(icoSrc, dest);
      console.log('Copied provided ICO to', dest);
    } else {
      console.error('No desktop icon source found (icon-pc.png or icon-pc.ico)');
      process.exit(2);
    }

    console.log('Desktop ICO preparation complete.');
  } catch (err) {
    console.error('Failed to prepare desktop ICO:', err);
    process.exit(1);
  }
})();
