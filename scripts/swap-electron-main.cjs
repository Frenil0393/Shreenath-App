#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const packageJsonPath = path.join(__dirname, '..', 'package.json');
const mainElectronPath = path.join(__dirname, '..', 'electron', 'main.cjs');
const mainElectronWin7Path = path.join(__dirname, '..', 'electron', 'main-win7.cjs');

const args = process.argv.slice(2);
const action = args[0];

function swapMainFile(targetFile) {
  try {
    const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
    const currentMain = packageJson.main;
    
    // Update main entry
    packageJson.main = targetFile;
    
    fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2) + '\n');
    console.log(`[Build Helper] Swapped main entry: ${currentMain} -> ${targetFile}`);
  } catch (err) {
    console.error('[Build Helper] Error swapping main file:', err);
    process.exit(1);
  }
}

if (action === 'win7') {
  console.log('[Build Helper] Preparing for Windows 7 build...');
  swapMainFile('electron/main-win7.cjs');
  process.exit(0);
} else if (action === 'modern') {
  console.log('[Build Helper] Preparing for Windows 10/11 build...');
  swapMainFile('electron/main.cjs');
  process.exit(0);
} else {
  console.error('Usage: node scripts/swap-electron-main.cjs [win7|modern]');
  process.exit(1);
}
