const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const toIco = require('to-ico');

(async function main() {
  try {
    const repoRoot = path.resolve(__dirname, '..');
    const candidates = [
      path.join(repoRoot, 'resources', 'android', 'icon', 'drawable-xxxhdpi-icon.png'),
      path.join(repoRoot, 'resources', 'android', 'icon', 'drawable-xxhdpi-icon.png'),
      path.join(repoRoot, 'resources', 'android', 'icon', 'drawable-xhdpi-icon.png'),
      path.join(repoRoot, 'resources', 'android', 'icon', 'drawable-hdpi-icon.png'),
      path.join(repoRoot, 'resources', 'android', 'icon', 'drawable-mdpi-icon.png'),
      path.join(repoRoot, 'resources', 'android', 'icon', 'drawable-ldpi-icon.png')
    ];

    const existing = candidates.filter(p => fs.existsSync(p));
    if (!existing.length) {
      console.error('No candidate PNG icon files found. Please add a high-res PNG or SVG to the repo and re-run.\nSearched paths:\n' + candidates.join('\n'));
      process.exit(2);
    }

    console.log('Using available PNG candidates for ico generation:');
    existing.forEach(p => console.log('  ', p));

    const buildDir = path.join(repoRoot, 'build');
    if (!fs.existsSync(buildDir)) fs.mkdirSync(buildDir, { recursive: true });

    // Choose the largest candidate as source and generate standard icon sizes
    // via sharp into buffers. png-to-ico accepts Buffers and will pack them.
    const source = existing.slice().sort((a,b)=> fs.statSync(b).size - fs.statSync(a).size)[0];
    console.log('Resizing from source:', source);

    const sizes = [256, 128, 64, 48, 32, 16];
    const buffers = [];
    const pngOutDir = path.join(buildDir, 'icons');
    if (!fs.existsSync(pngOutDir)) fs.mkdirSync(pngOutDir, { recursive: true });
    for (const s of sizes) {
      const outPng = path.join(pngOutDir, `icon-${s}.png`);
      const buf = await sharp(source).resize(s, s, { fit: 'cover' }).png().toBuffer();
      // write individual png sizes into build/icons/ for clarity
      fs.writeFileSync(outPng, buf);
      console.log('Wrote', outPng);
      buffers.push(buf);
    }

  const icoBuffer = await toIco(buffers);
    const outIco = path.join(buildDir, 'icon.ico');
    fs.writeFileSync(outIco, icoBuffer);
    console.log('Wrote', outIco);

    // copy to public and repo root so Vite and build pipeline will pick it up
  // Do not copy the ICO to repo root or public; keep desktop icons
  // contained inside build/ to avoid stale or duplicate icon files.

    console.log('Icon generation complete. Now run `npm run build:desktop` to rebuild installers.');
  } catch (err) {
    console.error('Failed to generate icon:', err);
    process.exit(1);
  }
})();
