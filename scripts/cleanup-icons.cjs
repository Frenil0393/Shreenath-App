const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
const targets = [
  path.join(repoRoot, 'icon-pc-new.ico'),
  path.join(repoRoot, 'public', 'icon-pc-new.ico'),
  path.join(repoRoot, 'dist', 'icon-pc-new.ico'),
  path.join(repoRoot, 'Other', 'icon-pc-new.ico'),
];

for (const t of targets) {
  try {
    if (fs.existsSync(t)) {
      fs.unlinkSync(t);
      console.log('Deleted', t);
    } else {
      console.log('Not found, skipping', t);
    }
  } catch (err) {
    console.error('Failed to delete', t, err.message);
  }
}

console.log('Cleanup complete. Only keep build/icon.ico for desktop icons.');
