const fs = require('fs');
const path = require('path');

function copyIfExists(src, dest) {
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    console.log('Copied', src, '->', dest);
    return true;
  }
  return false;
}

(function main(){
  try {
    const repoRoot = path.resolve(__dirname, '..');
    const androidRes = path.join(repoRoot, 'android', 'app', 'src', 'main', 'res');
    const entries = fs.readdirSync(androidRes, { withFileTypes: true });
    const mipmapDirs = entries.filter(e => e.isDirectory() && e.name.startsWith('mipmap-')).map(e => e.name);
    if (!mipmapDirs.length) {
      console.warn('No mipmap-* directories found under', androidRes);
    }
    for (const dir of mipmapDirs) {
      const base = path.join(androidRes, dir);
      const src = path.join(base, 'ic_launcher.png');
      const bg = path.join(base, 'ic_launcher_background.png');
      const fg = path.join(base, 'ic_launcher_foreground.png');
      const didBg = copyIfExists(src, bg);
      const didFg = copyIfExists(src, fg);
      if (!didBg && !didFg) {
        console.log('No ic_launcher.png in', base, '- skipping');
      }
    }

    // Also handle mipmap-anydpi-v26 references: write a small placeholder if needed
    const anydpiDir = path.join(androidRes, 'mipmap-anydpi-v26');
    if (fs.existsSync(anydpiDir)) {
      const xmlFiles = ['ic_launcher.xml', 'ic_launcher_round.xml'];
      for (const f of xmlFiles) {
        const p = path.join(anydpiDir, f);
        if (!fs.existsSync(p)) {
          // create a minimal adaptive icon xml that references mipmap/ic_launcher
          const xml = `<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<adaptive-icon xmlns:android=\"http://schemas.android.com/apk/res/android\">\n  <background android:drawable=\"@mipmap/ic_launcher_background\"/>\n  <foreground android:drawable=\"@mipmap/ic_launcher_foreground\"/>\n</adaptive-icon>\n`;
          fs.writeFileSync(p, xml);
          console.log('Wrote placeholder', p);
        }
      }
    }

    console.log('Launcher assets fixed.');
  } catch (err) {
    console.error('Failed to fix launcher assets:', err);
    process.exit(1);
  }
})();
