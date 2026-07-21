const { app, BrowserWindow, ipcMain, utilityProcess } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const fsSync = require('fs');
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

async function ensureDirectory(directoryPath) {
  await fs.mkdir(directoryPath, { recursive: true });
}

ipcMain.handle('shreenath-save-files', async (_event, payload) => {
  await ensureDirectory(DESKTOP_PDF_FOLDER);
  if (payload?.backup) {
    await ensureDirectory(DESKTOP_BACKUP_FOLDER);
  }

  const result = { targetFolder: DESKTOP_EXPORT_ROOT };

  if (payload?.pdf?.fileName && payload.pdf.data) {
    const pdfBuffer = Buffer.from(payload.pdf.data);
    const pdfPath = path.join(DESKTOP_PDF_FOLDER, payload.pdf.fileName);
    await fs.writeFile(pdfPath, pdfBuffer);
    result.pdfPath = pdfPath;
  }

  if (payload?.backup?.fileName && payload.backup.data) {
    const backupBuffer = Buffer.from(payload.backup.data);
    const backupPath = path.join(DESKTOP_BACKUP_FOLDER, payload.backup.fileName);
    await fs.writeFile(backupPath, backupBuffer);
    result.backupPath = backupPath;
  }

  return result;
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

  // Load the Vite-built index.html from the dist folder
  const indexPath = path.join(__dirname, '..', 'dist', 'index.html');
  win.loadFile(indexPath).catch((err) => {
    console.error('Failed to load index.html', err);
  });
}

app.whenReady().then(() => {
  // Verify app integrity before starting
  const distPath = path.join(__dirname, '..', 'dist');
  if (!config.verifyAppIntegrity(distPath)) {
    console.error('[Electron] App integrity verification failed - corrupted installation');
  }

  // Start local OpenWA server
  try {
    let waServerPath;
    const destOpenWAFolder = path.join(app.getPath('userData'), 'OpenWA');
    const fsLib = require('fs');
    const { execSync } = require('child_process');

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
      if (fsLib.existsSync(zipPath)) {
        const zipData = fsLib.readFileSync(zipPath);
        zipHash = crypto.createHash('md5').update(zipData).digest('hex');
      }

      const needsExtraction = !fsLib.existsSync(serverScript) || 
                              !fsLib.existsSync(hashFile) || 
                              fsLib.readFileSync(hashFile, 'utf8') !== zipHash;

      if (needsExtraction) {
        console.log('[Electron] Extracting OpenWA.zip to AppData (this will take ~10-15 seconds)...');
        try {
          if (fsLib.existsSync(destOpenWAFolder)) {
            fsLib.rmSync(destOpenWAFolder, { recursive: true, force: true });
          }
          fsLib.mkdirSync(destOpenWAFolder, { recursive: true });

          // Extract using adm-zip (cross-platform, no tar.exe dependency)
          const AdmZip = require('adm-zip');
          const zip = new AdmZip(zipPath);
          zip.extractAllTo(destOpenWAFolder, true);
          console.log('[Electron] OpenWA.zip extracted (pass 1).');

          // CRITICAL: Verify dist/main.js was actually extracted.
          // adm-zip can silently skip entries on large zips (OOM during node_modules).
          // If dist/ is missing, do a targeted extraction of only dist/ and dashboard/.
          if (!fsLib.existsSync(serverScript)) {
            console.warn('[Electron] dist/main.js missing after extraction — running targeted dist/ extraction...');
            const zlib = require('zlib');
            const { Transform } = require('stream');
            // Use adm-zip entry-by-entry extraction for dist/ and dashboard/ only
            const entries = zip.getEntries();
            for (const entry of entries) {
              const entryName = entry.entryName;
              if (!entryName.startsWith('dist/') && !entryName.startsWith('dashboard/')) continue;
              const destPath = path.join(destOpenWAFolder, entryName);
              if (entry.isDirectory) {
                fsLib.mkdirSync(destPath, { recursive: true });
              } else {
                const parentDir = path.dirname(destPath);
                if (!fsLib.existsSync(parentDir)) fsLib.mkdirSync(parentDir, { recursive: true });
                const content = zip.readFile(entry);
                if (content) fsLib.writeFileSync(destPath, content);
              }
            }
            console.log('[Electron] Targeted dist/ extraction complete.');
          }

          // Only write the hash file if dist/main.js is confirmed present
          if (fsLib.existsSync(serverScript)) {
            fsLib.writeFileSync(hashFile, zipHash, 'utf8');
            console.log('[Electron] OpenWA.zip extraction verified successfully.');
          } else {
            console.error('[Electron] dist/main.js still missing after targeted extraction — will retry on next launch.');
          }
        } catch (extractErr) {
          console.error('[Electron] Failed to extract OpenWA.zip:', extractErr);
        }
      }
      waServerPath = serverScript;
    } else {
      waServerPath = path.join(__dirname, '..', 'OpenWA', 'dist', 'main.js');
    }
    const dataFolder = path.join(app.getPath('userData'), 'OpenWA_Data');
    if (!fsLib.existsSync(dataFolder)) {
      fsLib.mkdirSync(dataFolder, { recursive: true });
    }
    console.log('[Electron] Starting local WhatsApp OpenWA server at:', waServerPath);
    console.log('[Electron] OpenWA Data Folder:', dataFolder);
    
    // Set environment variables for the forked child process
    const childEnv = {
      ...process.env,
      PORT: '2785',
      NODE_ENV: 'development',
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
      ALLOW_DEV_API_KEY: 'true',
      SERVE_DASHBOARD: 'true',
      CORS_ORIGINS: '*',
      VERIFY_STARTUP: 'true',
      OPENWA_DATA_DIR: dataFolder,
    };

    if (!OPENWA_API_KEY) {
      OPENWA_API_KEY = `owa_k1_${require('crypto').randomBytes(32).toString('hex')}`;
      childEnv.API_MASTER_KEY = OPENWA_API_KEY;
      console.log('[Electron] Using default development OpenWA API Key');
    }
    
    const targetCwd = path.join(__dirname, '..', 'OpenWA');

    const logFileDir = path.join(app.getPath('userData'), 'logs');
    if (!fsLib.existsSync(logFileDir)) {
      fsLib.mkdirSync(logFileDir, { recursive: true });
    }
    const logFilePath = path.join(logFileDir, 'openwa.log');
    try {
      fsLib.writeFileSync(logFilePath, ''); // Clear log file on startup
    } catch (e) {}



    // In production, we run the compiled main.js file with node in a utility process (supports asar)
    waServerProcess = utilityProcess.fork(waServerPath, [], { 
      stdio: 'pipe',
      env: childEnv,
      cwd: destOpenWAFolder
    });

    if (waServerProcess.stdout) {
      waServerProcess.stdout.on('data', (data) => {
        try {
          fsLib.appendFileSync(logFilePath, `[INFO] ${data.toString()}`);
        } catch (e) {}
        console.log(`[OpenWA Out] ${data.toString().trim()}`);
      });
    }
 
    if (waServerProcess.stderr) {
      waServerProcess.stderr.on('data', (data) => {
        try {
          fsLib.appendFileSync(logFilePath, `[ERROR] ${data.toString()}`);
        } catch (e) {}
        console.error(`[OpenWA Err] ${data.toString().trim()}`);
      });
    }
 
    waServerProcess.on('error', (err) => {
      try {
        fsLib.appendFileSync(logFilePath, `[FATAL PROCESS ERROR] ${err.message}\n`);
      } catch (e) {}
      console.error('[OpenWA Process Error]', err);
    });
 
    waServerProcess.on('exit', (code, signal) => {
      try {
        fsLib.appendFileSync(logFilePath, `[PROCESS EXIT] Code: ${code}, Signal: ${signal}\n`);
      } catch (e) {}
      console.log(`[OpenWA Exit] Code: ${code}, Signal: ${signal}`);
    });

    // Verify server is running after startup (give it 15s to fully boot)
    setTimeout(async () => {
      try {
        fsLib.appendFileSync(logFilePath, '[HEALTH CHECK] Verifying OpenWA server on port 2785...\n');
        const isHealthy = await config.verifyOpenWAServer(2785, 5);
        if (!isHealthy) {
          console.error('[Electron] OpenWA server failed startup verification');
          fsLib.appendFileSync(logFilePath, '[VERIFICATION FAILED] OpenWA server did not respond to health check\n');
        } else {
          fsLib.appendFileSync(logFilePath, '[VERIFICATION OK] OpenWA server is healthy\n');
        }
      } catch (err) {
        console.error('[Electron] Error verifying OpenWA server:', err.message);
      }
    }, 15000);

  } catch (e) {
    console.error('[Electron] Failed to start OpenWA server:', e);
    const fsLib = require('fs');
    const logFileDir = path.join(app.getPath('userData'), 'logs');
    const logFilePath = path.join(logFileDir, 'openwa.log');
    if (fsLib.existsSync(logFileDir)) {
        fsLib.appendFileSync(logFilePath, `[FATAL STARTUP ERROR] ${e.message}\n${e.stack}\n`);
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
