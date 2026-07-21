const fs = require('fs');
try {
  require('C:/Users/HP/AppData/Roaming/ShreenathAuto/OpenWA/dist/common/storage/storage.service.js');
  fs.writeFileSync('electron_test.log', 'LOAD SUCCESS');
} catch (e) {
  fs.writeFileSync('electron_test.log', e.stack || e.toString());
}
process.exit(0);
