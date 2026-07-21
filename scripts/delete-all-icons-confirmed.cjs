const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');
let deleted = [];

function shouldSkip(dir) {
  const parts = dir.split(path.sep).map(p => p.toLowerCase());
  if (parts.includes('node_modules') || parts.includes('.git')) return true;
  return false;
}

function walkAndDelete(dir) {
  if (shouldSkip(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      // skip hidden .git or node_modules
      walkAndDelete(full);
    } else if (e.isFile()) {
      const ext = path.extname(e.name).toLowerCase();
      if (ext === '.png' || ext === '.ico') {
        try {
          fs.unlinkSync(full);
          deleted.push(full);
        } catch (err) {
          console.error('Failed to delete', full, err.message);
        }
      }
    }
  }
}

console.log('Deleting all .png and .ico files under', repoRoot);
walkAndDelete(repoRoot);
console.log(`Deleted ${deleted.length} files:`);
for (const f of deleted) console.log('  ', f);
console.log('\nDone.');
