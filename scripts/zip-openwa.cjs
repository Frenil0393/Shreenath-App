const fs = require('fs');
const path = require('path');

let AdmZip;
try {
  AdmZip = require(path.join(__dirname, '..', 'OpenWA', 'node_modules', 'adm-zip'));
} catch (err) {
  console.error('Error: "adm-zip" package not found. Please run npm install in OpenWA first.');
  process.exit(1);
}

const outputZipPath = path.join(__dirname, '..', 'build', 'OpenWA.zip');
const buildDir = path.join(__dirname, '..', 'build');

if (!fs.existsSync(buildDir)) {
  fs.mkdirSync(buildDir, { recursive: true });
}

// Skip re-zipping if OpenWA.zip already exists (use 'npm run build:openwa -- --force' to rebuild)
if (fs.existsSync(outputZipPath) && !process.argv.includes('--force')) {
  console.log('OpenWA.zip already exists, skipping zip step. Use --force to rebuild.');
  process.exit(0);
}

console.log('Initializing zip archive...');
const zip = new AdmZip();

console.log('Adding OpenWA/dist...');
zip.addLocalFolder(path.join(__dirname, '..', 'OpenWA', 'dist'), 'dist');

console.log('Adding OpenWA/dashboard/dist...');
zip.addLocalFolder(path.join(__dirname, '..', 'OpenWA', 'dashboard', 'dist'), 'dashboard/dist');

console.log('Adding OpenWA/node_modules folder by folder...');
const nodeModulesPath = path.join(__dirname, '..', 'OpenWA', 'node_modules');
const folders = fs.readdirSync(nodeModulesPath);

// List of folders we definitely want to skip to avoid OOM and reduce installer size
const skipFolders = new Set([
  'shreenath-auto', 'eslint', 'jest', 'typescript', 'prettier', 
  'ts-loader', 'ts-node', 'webpack', '@types', '@jest',
  '@typescript-eslint', '.bin', '.cache', 'rimraf', 'supertest',
  'concurrently', 'globals', 'source-map-support',
  '@nestjs/cli', '@nestjs/testing', '@nestjs/schematics'
]);

for (const folder of folders) {
  if (skipFolders.has(folder)) continue;
  const folderPath = path.join(nodeModulesPath, folder);
  try {
    const stat = fs.statSync(folderPath);
    if (stat.isDirectory()) {
      if (folder.startsWith('@')) {
        // Scoped packages like @nestjs require subfolder checks to skip dev dependencies
        const subFolders = fs.readdirSync(folderPath);
        for (const sub of subFolders) {
          const subKey = `${folder}/${sub}`;
          if (skipFolders.has(subKey) || skipFolders.has(sub)) continue;
          zip.addLocalFolder(path.join(folderPath, sub), `node_modules/${folder}/${sub}`);
        }
      } else {
        zip.addLocalFolder(folderPath, `node_modules/${folder}`);
      }
    } else {
      zip.addLocalFile(folderPath, 'node_modules');
    }
  } catch (e) {
    // Ignore read/symlink errors
  }
}

console.log('Adding OpenWA/package.json...');
zip.addLocalFile(path.join(__dirname, '..', 'OpenWA', 'package.json'));

console.log('Writing zip archive to disk (this may take a few seconds)...');
zip.writeZip(outputZipPath);
console.log('Success: Zip archive created at:', outputZipPath);
