const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
// Use the build folder icon (desktop) as the single source of truth for
// packaged desktop icons. This keeps mobile (resources/android/...) icons
// separate and avoids old icon files overwriting the installer icon.
const src = path.join(root, 'build', 'icon.ico');
const destDir = path.join(root, 'dist');
const dest = path.join(destDir, 'icon.ico');

try {
  if (!fs.existsSync(src)) {
    console.warn('Source icon not found at', src);
    process.exit(0);
  }
  if (!fs.existsSync(destDir)) {
    console.warn('dist directory not found, skipping copy');
    process.exit(0);
  }
  fs.copyFileSync(src, dest);
  console.log('Copied', src, '->', dest);
} catch (err) {
  console.error('Failed to copy icon:', err);
  process.exit(1);
}
