const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { SecureConfig } = require('./secure-config.cjs');
const { DeviceAPIManager } = require('./device-api-manager.cjs');

const config = new SecureConfig();
const deviceApiManager = new DeviceAPIManager();

// Try to get API key from environment or device manager
let OPENWA_API_KEY = null;
try {
  // Priority 1: Environment variable
  if (process.env.OPENWA_API_KEY) {
    OPENWA_API_KEY = process.env.OPENWA_API_KEY;
  } else {
    // Priority 2: Device registered API key
    const deviceInfo = deviceApiManager.getAPIKeyStatus();
    if (deviceInfo.hasAPIKey) {
      OPENWA_API_KEY = deviceApiManager.getDeviceInfo().apiKey;
    }
  }
} catch (err) {
  console.error('[Electron] Config Error:', err.message);
}

const DESKTOP_EXPORT_ROOT = path.join('D:\\', 'Shreenath Files');
const DESKTOP_PDF_FOLDER = path.join(DESKTOP_EXPORT_ROOT, 'Pdf');
const DESKTOP_BACKUP_FOLDER = path.join(DESKTOP_EXPORT_ROOT, 'Backup');

let waServerProcess = null;

function ensureDirectorySync(directoryPath) {
  if (!fs.existsSync(directoryPath)) {
    fs.mkdirSync(directoryPath, { recursive: true });
  }
}

ipcMain.handle('shreenath-save-files', (_event, payload) => {
  return new Promise((resolve, reject) => {
    try {
      ensureDirectorySync(DESKTOP_PDF_FOLDER);
      if (payload?.backup) {
        ensureDirectorySync(DESKTOP_BACKUP_FOLDER);
      }

      const result = { targetFolder: DESKTOP_EXPORT_ROOT };

      if (payload?.pdf?.fileName && payload.pdf.data) {
        const pdfBuffer = Buffer.from(payload.pdf.data);
        const pdfPath = path.join(DESKTOP_PDF_FOLDER, payload.pdf.fileName);
        fs.writeFileSync(pdfPath, pdfBuffer);
        result.pdfPath = pdfPath;
      }

      if (payload?.backup?.fileName && payload.backup.data) {
        const backupBuffer = Buffer.from(payload.backup.data);
        const backupPath = path.join(DESKTOP_BACKUP_FOLDER, payload.backup.fileName);
        fs.writeFileSync(backupPath, backupBuffer);
        result.backupPath = backupPath;
      }

      resolve(result);
    } catch (err) {
      reject(err);
    }
  });
});

// ========== Device API & Session Management IPC Handlers ==========

// Get device info and API key status
ipcMain.handle('device:get-status', (_event) => {
  return deviceApiManager.getAPIKeyStatus();
});

// Fetch device API key from server
ipcMain.handle('device:fetch-api-key', async (_event) => {
  const result = await deviceApiManager.fetchDeviceAPIKey();
  if (result.success) {
    OPENWA_API_KEY = result.apiKey;
  }
  return result;
});

// Verify API key with backend
ipcMain.handle('device:verify-api-key', async (_event) => {
  return await deviceApiManager.verifyAPIKey();
});

// Get all sessions
ipcMain.handle('sessions:list', async (_event) => {
  return await deviceApiManager.listSessions();
});

// Create new session
ipcMain.handle('sessions:create', async (_event, sessionName) => {
  return await deviceApiManager.createSession(sessionName);
});

// Start session
ipcMain.handle('sessions:start', async (_event, sessionId) => {
  return await deviceApiManager.startSession(sessionId);
});

// Get session status
ipcMain.handle('sessions:status', async (_event, sessionId) => {
  return await deviceApiManager.getSessionStatus(sessionId);
});

// ========== End Device API Handlers ==========

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    icon: path.join(__dirname, '..', 'dist', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  win.loadFile(indexPath).catch((err) => {
    console.error('Failed to load index.html', err);
  });
}

app.on('ready', () => {
  // Verify app integrity before starting
  const distPath = path.join(__dirname, '..', 'dist');
  if (!config.verifyAppIntegrity(distPath)) {
    console.error('[Electron] App integrity verification failed - corrupted installation');
  }

  try {
    let waServerPath;
    const destOpenWAFolder = path.join(app.getPath('userData'), 'OpenWA');

    if (app.isPackaged) {
      const zipPath = path.join(process.resourcesPath, 'OpenWA.zip');
      const hashFile = path.join(destOpenWAFolder, 'OpenWA.zip.hash');
      const serverScript = path.join(destOpenWAFolder, 'dist', 'main.js');
      const crypto = require('crypto');

      // Verify OpenWA.zip integrity
      if (!config.verifyOpenWAZip(zipPath)) {
        console.error('[Electron] OpenWA.zip integrity check failed');
      }

      let zipHash = '';
      if (fs.existsSync(zipPath)) {
        const zipData = fs.readFileSync(zipPath);
        zipHash = crypto.createHash('md5').update(zipData).digest('hex');
      }

      const needsExtraction = !fs.existsSync(serverScript) || 
                              !fs.existsSync(hashFile) || 
                              fs.readFileSync(hashFile, 'utf8') !== zipHash;

      if (needsExtraction) {
        console.log('[Electron] Extracting OpenWA.zip to AppData (this will take ~10-15 seconds)...');
        try {
          if (fs.existsSync(destOpenWAFolder)) {
            fs.rmSync(destOpenWAFolder, { recursive: true, force: true });
          }
          fs.mkdirSync(destOpenWAFolder, { recursive: true });

          // Extract using adm-zip (compatible with Electron 22)
          const AdmZip = require('adm-zip');
          const zip = new AdmZip(zipPath);
          zip.extractAllTo(destOpenWAFolder, true);
          console.log('[Electron] OpenWA.zip extracted successfully.');
          
          fs.writeFileSync(hashFile, zipHash, 'utf8');
        } catch (extractErr) {
          console.error('[Electron] Failed to extract OpenWA.zip:', extractErr);
        }
      }
      waServerPath = serverScript;
    } else {
      waServerPath = path.join(__dirname, '..', 'OpenWA', 'dist', 'main.js');
    }

    const dataFolder = path.join(app.getPath('userData'), 'OpenWA_Data');
    if (!fs.existsSync(dataFolder)) {
      fs.mkdirSync(dataFolder, { recursive: true });
    }
    console.log('[Electron] Starting local WhatsApp OpenWA server at:', waServerPath);
    console.log('[Electron] OpenWA Data Folder:', dataFolder);
    
    // Set environment variables for the forked child process
    const childEnv = Object.assign({}, process.env, {
      PORT: '2785',
      NODE_ENV: 'production',
      AUTO_START_SESSIONS: 'true',
      DATABASE_TYPE: 'sqlite',
      DATABASE_NAME: path.join(dataFolder, 'openwa.sqlite'),
      DATABASE_SYNCHRONIZE: 'true',
      ENGINE_TYPE: 'whatsapp-web.js',
      SESSION_DATA_PATH: path.join(dataFolder, 'sessions'),
      PUPPETEER_HEADLESS: 'true',
      STORAGE_TYPE: 'local',
      STORAGE_LOCAL_PATH: path.join(dataFolder, 'media'),
      REDIS_ENABLED: 'false',
      QUEUE_ENABLED: 'false',
      CACHE_ENABLED: 'false',
      API_MASTER_KEY: OPENWA_API_KEY || '',
      VERIFY_STARTUP: 'true',
    });

    if (!OPENWA_API_KEY) {
      console.error('[Electron] WARNING: OpenWA API Key not configured - server may not work');
    }

    const logFileDir = path.join(app.getPath('userData'), 'logs');
    if (!fs.existsSync(logFileDir)) {
      fs.mkdirSync(logFileDir, { recursive: true });
    }
    const logFilePath = path.join(logFileDir, 'openwa.log');
    try {
      fs.writeFileSync(logFilePath, ''); // Clear log file on startup
    } catch (e) {}

    // Fork the server process using child_process (Electron 22 compatible)
    const { fork } = require('child_process');
    waServerProcess = fork(waServerPath, [], { 
      silent: true,
      env: childEnv,
      cwd: dataFolder
    });

    if (waServerProcess.stdout) {
      waServerProcess.stdout.on('data', (data) => {
        try {
          fs.appendFileSync(logFilePath, `[INFO] ${data.toString()}`);
        } catch (e) {}
        console.log(`[OpenWA Out] ${data.toString().trim()}`);
      });
    }
 
    if (waServerProcess.stderr) {
      waServerProcess.stderr.on('data', (data) => {
        try {
          fs.appendFileSync(logFilePath, `[ERROR] ${data.toString()}`);
        } catch (e) {}
        console.error(`[OpenWA Err] ${data.toString().trim()}`);
      });
    }
 
    waServerProcess.on('error', (err) => {
      try {
        fs.appendFileSync(logFilePath, `[FATAL PROCESS ERROR] ${err.message}\n`);
      } catch (e) {}
      console.error('[OpenWA Process Error]', err);
    });
 
    waServerProcess.on('exit', (code, signal) => {
      try {
        fs.appendFileSync(logFilePath, `[PROCESS EXIT] Code: ${code}, Signal: ${signal}\n`);
      } catch (e) {}
      console.log(`[OpenWA Exit] Code: ${code}, Signal: ${signal}`);
    });

    // Verify server is running after startup
    setTimeout(async () => {
      try {
        const isHealthy = await config.verifyOpenWAServer(2785, 3);
        if (!isHealthy) {
          console.error('[Electron] OpenWA server failed startup verification');
          fs.appendFileSync(logFilePath, '[VERIFICATION FAILED] OpenWA server did not respond to health check\n');
        }
      } catch (err) {
        console.error('[Electron] Error verifying OpenWA server:', err.message);
      }
    }, 5000);

  } catch (e) {
    console.error('[Electron] Failed to start OpenWA server:', e);
    const logFileDir = path.join(app.getPath('userData'), 'logs');
    const logFilePath = path.join(logFileDir, 'openwa.log');
    if (fs.existsSync(logFileDir)) {
        fs.appendFileSync(logFilePath, `[FATAL STARTUP ERROR] ${e.message}\n${e.stack}\n`);
    }
  }

  createWindow();

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (waServerProcess) {
    console.log('[Electron] Terminating local WhatsApp server...');
    waServerProcess.kill();
  }
  if (process.platform !== 'darwin') app.quit();
});
