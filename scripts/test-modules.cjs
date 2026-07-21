const fs = require('fs');
const path = require('path');
const log = [];
const modules = [
  '@nestjs/common',
  '@nestjs/config',
  'fs',
  'path',
  'archiver',
  'tar-stream',
  'zlib',
  'stream',
  '@aws-sdk/client-s3',
  '../services/logger.service',
  '../utils/path-safety'
];
for (const mod of modules) {
  try {
    let target = mod;
    if (mod.startsWith('.')) {
      target = path.resolve('C:/Users/HP/AppData/Roaming/ShreenathAuto/OpenWA/dist/common/storage', mod);
    }
    const res = require(target);
    log.push(`${mod}: SUCCESS`);
  } catch (e) {
    log.push(`${mod}: FAILED - ${e.message}`);
  }
}
fs.writeFileSync('electron_modules.log', log.join('\n'));
process.exit(0);
