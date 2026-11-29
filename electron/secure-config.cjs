/**
 * Secure Configuration Handler
 * Manages sensitive configuration with environment variable fallback
 * and runtime verification
 */

const fs = require('fs');
const path = require('path');

class SecureConfig {
  constructor() {
    this.appDataFolder = process.env.APPDATA || path.join(process.env.HOME || process.env.USERPROFILE, 'AppData', 'Roaming');
    this.configDir = path.join(this.appDataFolder, 'ShreenathAuto', 'config');
    this.configFile = path.join(this.configDir, '.config');
    this.initialized = false;
  }

  /**
   * Get or initialize the API key from secure storage or environment
   * Falls back to legacy embedded key only if explicitly enabled
   */
  getOpenWAKey() {
    // Priority 1: Environment variable (most secure for production)
    if (process.env.OPENWA_API_KEY) {
      return process.env.OPENWA_API_KEY;
    }

    // Priority 2: Secure config file (created during first run)
    if (this.readConfigValue('openwa_key')) {
      return this.readConfigValue('openwa_key');
    }

    // Priority 3: Generate & store a fresh per-device local key
    if (process.env.ENABLE_LEGACY_KEY === 'true') {
      const crypto = require('crypto');
      const generated = `owa_k1_${crypto.randomBytes(32).toString('hex')}`;
      this.writeConfigValue('openwa_key', generated);
      return generated;
    }

    // No key found - security issue
    throw new Error(
      'OpenWA API key not configured. Set OPENWA_API_KEY environment variable ' +
      'or place .config file in %APPDATA%\\ShreenathAuto\\config\\. ' +
      'Set ENABLE_LEGACY_KEY=true only for development.'
    );
  }

  /**
   * Read a config value from secure storage
   */
  readConfigValue(key) {
    try {
      if (!fs.existsSync(this.configFile)) {
        return null;
      }

      const data = JSON.parse(fs.readFileSync(this.configFile, 'utf8'));
      return data[key] || null;
    } catch (err) {
      console.error('[Config] Error reading config:', err.message);
      return null;
    }
  }

  /**
   * Write a config value to secure storage
   */
  writeConfigValue(key, value) {
    try {
      if (!fs.existsSync(this.configDir)) {
        fs.mkdirSync(this.configDir, { recursive: true });
      }

      let data = {};
      if (fs.existsSync(this.configFile)) {
        data = JSON.parse(fs.readFileSync(this.configFile, 'utf8'));
      }

      data[key] = value;
      fs.writeFileSync(this.configFile, JSON.stringify(data, null, 2), 'utf8');
      
      // Protect config file on Windows
      if (process.platform === 'win32') {
        require('child_process').execSync(`icacls "${this.configFile}" /grant:r %USERNAME%:F /inheritance:r`, { stdio: 'pipe' });
      } else {
        fs.chmodSync(this.configFile, 0o600);
      }

      return true;
    } catch (err) {
      console.error('[Config] Error writing config:', err.message);
      return false;
    }
  }

  /**
   * Verify application integrity
   */
  verifyAppIntegrity(appPath) {
    const checks = {
      distExists: fs.existsSync(appPath),
      indexHtmlExists: fs.existsSync(path.join(appPath, 'index.html')),
      iconExists: fs.existsSync(path.join(appPath, 'icon.ico')),
      assetsExists: fs.existsSync(path.join(appPath, 'assets')),
    };

    const allValid = Object.values(checks).every(v => v === true);
    
    if (!allValid) {
      console.error('[Verify] App integrity check failed:', checks);
    }

    return allValid;
  }

  /**
   * Check if OpenWA.zip is corrupted
   */
  verifyOpenWAZip(zipPath) {
    try {
      if (!fs.existsSync(zipPath)) {
        console.error('[Verify] OpenWA.zip not found:', zipPath);
        return false;
      }

      const stats = fs.statSync(zipPath);
      if (stats.size < 1000000) {
        console.error('[Verify] OpenWA.zip appears corrupted (too small):', stats.size, 'bytes');
        return false;
      }

      // Check ZIP file header (PK\x03\x04)
      const buffer = Buffer.alloc(4);
      const fd = fs.openSync(zipPath, 'r');
      fs.readSync(fd, buffer, 0, 4, 0);
      fs.closeSync(fd);

      const isValidZip = buffer[0] === 0x50 && buffer[1] === 0x4b && 
                         buffer[2] === 0x03 && buffer[3] === 0x04;

      if (!isValidZip) {
        console.error('[Verify] OpenWA.zip header invalid - corrupted file');
        return false;
      }

      return true;
    } catch (err) {
      console.error('[Verify] Error checking OpenWA.zip:', err.message);
      return false;
    }
  }

  /**
   * Verify OpenWA server is responding
   */
  async verifyOpenWAServer(port = 2785, retries = 3) {
    const http = require('http');
    const checkOnce = () =>
      new Promise((resolve) => {
        const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
          res.resume();
          resolve(res.statusCode >= 200 && res.statusCode < 300);
        });
        req.setTimeout(5000, () => {
          req.destroy();
          resolve(false);
        });
        req.on('error', () => resolve(false));
      });

    for (let i = 0; i < retries; i++) {
      try {
        if (await checkOnce()) {
          console.log('[Verify] OpenWA server is healthy');
          return true;
        }
      } catch (err) {
        console.log(`[Verify] OpenWA server check attempt ${i + 1}/${retries} failed:`, err.message);
      }
      if (i < retries - 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }

    console.error('[Verify] OpenWA server failed to respond');
    return false;
  }
}

module.exports = { SecureConfig };
