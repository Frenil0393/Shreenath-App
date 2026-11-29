const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
// Copy desktop branding + small theme-aware icons from build/ into dist/ so
// packaged Electron builds read a single source of truth from ASAR/dist.
const buildDir = path.join(root, 'build');
const destDir = path.join(root, 'dist');
const iconFiles = [
  'icon.ico',
  'small-light.ico',
  'small-dark.ico',
  'small-light.png',
  'small-dark.png',
];

try {
  if (!fs.existsSync(destDir)) {
    console.warn('dist directory not found, skipping copy');
    process.exit(0);
  }
  for (const fileName of iconFiles) {
    const src = path.join(buildDir, fileName);
    if (!fs.existsSync(src)) {
      if (fileName === 'icon.ico') {
        console.warn('Source icon not found at', src);
      }
      continue;
    }
    const dest = path.join(destDir, fileName);
    fs.copyFileSync(src, dest);
    console.log('Copied', src, '->', dest);
  }
} catch (err) {
  console.error('Failed to copy icon:', err);
  process.exit(1);
}
