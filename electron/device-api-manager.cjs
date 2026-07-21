/**
 * Device API Key Manager & Session Handler
 * Fetches device-specific API keys and manages sessions
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class DeviceAPIManager {
  constructor() {
    this.appDataFolder = process.env.APPDATA || path.join(process.env.HOME || process.env.USERPROFILE, 'AppData', 'Roaming');
    this.appFolder = path.join(this.appDataFolder, 'ShreenathAuto');
    this.configDir = path.join(this.appFolder, 'config');
    this.sessionsDir = path.join(this.appFolder, 'sessions');
    this.deviceFile = path.join(this.configDir, 'device.json');
    this.initialized = false;
    
    this.ensureDirectories();
  }

  ensureDirectories() {
    if (!fs.existsSync(this.configDir)) {
      fs.mkdirSync(this.configDir, { recursive: true });
    }
    if (!fs.existsSync(this.sessionsDir)) {
      fs.mkdirSync(this.sessionsDir, { recursive: true });
    }
  }

  /**
   * Generate unique device ID based on system info
   */
  generateDeviceId() {
    const os = require('os');
    const hostname = os.hostname();
    const platform = os.platform();
    const interfaces = os.networkInterfaces();
    
    // Get MAC address as device identifier
    let macAddress = 'unknown';
    for (const name of Object.keys(interfaces)) {
      const iface = interfaces[name];
      for (const addr of iface) {
        if (addr.family === 'IPv4' && !addr.internal) {
          macAddress = addr.mac;
          break;
        }
      }
    }

    // Create device ID hash
    const deviceString = `${hostname}-${platform}-${macAddress}`;
    const deviceId = crypto.createHash('sha256').update(deviceString).digest('hex').slice(0, 16);
    return deviceId;
  }

  /**
   * Get or create device info
   */
  getDeviceInfo() {
    if (fs.existsSync(this.deviceFile)) {
      try {
        return JSON.parse(fs.readFileSync(this.deviceFile, 'utf8'));
      } catch (err) {
        console.error('[DeviceAPI] Error reading device file:', err.message);
      }
    }

    // Create new device
    const device = {
      deviceId: this.generateDeviceId(),
      createdAt: new Date().toISOString(),
      registeredAt: null,
      apiKey: null,
      apiKeyStatus: 'pending', // pending, registered, verified, expired
      deviceName: `Device-${Math.random().toString(36).substr(2, 9)}`,
    };

    this.saveDeviceInfo(device);
    return device;
  }

  /**
   * Save device info
   */
  saveDeviceInfo(device) {
    try {
      fs.writeFileSync(this.deviceFile, JSON.stringify(device, null, 2), 'utf8');
      // Secure permissions
      if (process.platform === 'win32') {
        try {
          require('child_process').execSync(`icacls "${this.deviceFile}" /grant:r %USERNAME%:F /inheritance:r`, { stdio: 'pipe' });
        } catch (e) {}
      } else {
        fs.chmodSync(this.deviceFile, 0o600);
      }
      return true;
    } catch (err) {
      console.error('[DeviceAPI] Error saving device info:', err.message);
      return false;
    }
  }

  /**
   * Fetch API key from server for this device
   */
  async fetchDeviceAPIKey() {
    try {
      const device = this.getDeviceInfo();
      
      // Try to fetch from backend
      const response = await Promise.race([
        fetch(`http://localhost:2785/api/device/register`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            deviceId: device.deviceId,
            deviceName: device.deviceName,
            platform: require('os').platform(),
            arch: require('os').arch(),
          }),
        }),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Timeout')), 10000)
        ),
      ]);

      if (!response.ok) {
        throw new Error(`Server returned ${response.status}`);
      }

      const data = await response.json();
      
      if (data.apiKey) {
        device.apiKey = data.apiKey;
        device.apiKeyStatus = 'registered';
        device.registeredAt = new Date().toISOString();
        this.saveDeviceInfo(device);
        console.log('[DeviceAPI] Successfully registered device and received API key');
        return {
          success: true,
          apiKey: data.apiKey,
          message: 'Device registered and API key received',
        };
      } else {
        throw new Error('No API key in response');
      }
    } catch (err) {
      console.error('[DeviceAPI] Failed to fetch API key:', err.message);
      return {
        success: false,
        error: err.message,
        message: 'Failed to register device. Server may be unavailable.',
      };
    }
  }

  /**
   * Verify API key with backend
   */
  async verifyAPIKey() {
    try {
      const device = this.getDeviceInfo();
      
      if (!device.apiKey) {
        return {
          valid: false,
          message: 'No API key configured',
        };
      }

      const response = await Promise.race([
        fetch(`http://localhost:2785/api/device/verify`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${device.apiKey}`,
          },
          body: JSON.stringify({
            deviceId: device.deviceId,
          }),
        }),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Timeout')), 5000)
        ),
      ]);

      if (response.ok) {
        device.apiKeyStatus = 'verified';
        this.saveDeviceInfo(device);
        return {
          valid: true,
          message: 'API key verified successfully',
          deviceId: device.deviceId,
        };
      } else if (response.status === 401) {
        device.apiKeyStatus = 'expired';
        this.saveDeviceInfo(device);
        return {
          valid: false,
          message: 'API key expired or invalid',
        };
      } else {
        throw new Error(`Server returned ${response.status}`);
      }
    } catch (err) {
      console.error('[DeviceAPI] Error verifying API key:', err.message);
      return {
        valid: false,
        message: `Verification failed: ${err.message}`,
      };
    }
  }

  /**
   * Get all available sessions for this device
   */
  async listSessions() {
    try {
      const device = this.getDeviceInfo();
      
      if (!device.apiKey) {
        return {
          sessions: [],
          message: 'No API key configured',
        };
      }

      const response = await Promise.race([
        fetch(`http://localhost:2785/api/sessions`, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${device.apiKey}`,
          },
        }),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Timeout')), 5000)
        ),
      ]);

      if (response.ok) {
        const data = await response.json();
        return {
          sessions: data.sessions || [],
          total: data.total || 0,
          message: 'Sessions retrieved successfully',
        };
      } else {
        throw new Error(`Server returned ${response.status}`);
      }
    } catch (err) {
      console.error('[DeviceAPI] Error listing sessions:', err.message);
      return {
        sessions: [],
        error: err.message,
        message: 'Failed to retrieve sessions',
      };
    }
  }

  /**
   * Create new WhatsApp session
   */
  async createSession(sessionName) {
    try {
      const device = this.getDeviceInfo();
      
      if (!device.apiKey) {
        return {
          success: false,
          message: 'No API key configured',
        };
      }

      const response = await Promise.race([
        fetch(`http://localhost:2785/api/sessions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${device.apiKey}`,
          },
          body: JSON.stringify({
            name: sessionName,
            deviceId: device.deviceId,
          }),
        }),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Timeout')), 5000)
        ),
      ]);

      if (response.ok) {
        const data = await response.json();
        return {
          success: true,
          session: data,
          qrCode: data.qrCode, // QR code for WhatsApp scan
          message: 'Session created. Scan QR code to connect WhatsApp.',
        };
      } else {
        throw new Error(`Server returned ${response.status}`);
      }
    } catch (err) {
      console.error('[DeviceAPI] Error creating session:', err.message);
      return {
        success: false,
        error: err.message,
        message: 'Failed to create session',
      };
    }
  }

  /**
   * Start existing session
   */
  async startSession(sessionId) {
    try {
      const device = this.getDeviceInfo();
      
      if (!device.apiKey) {
        return {
          success: false,
          message: 'No API key configured',
        };
      }

      const response = await Promise.race([
        fetch(`http://localhost:2785/api/sessions/${sessionId}/start`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${device.apiKey}`,
          },
        }),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Timeout')), 5000)
        ),
      ]);

      if (response.ok) {
        const data = await response.json();
        return {
          success: true,
          session: data,
          message: 'Session started successfully',
        };
      } else {
        throw new Error(`Server returned ${response.status}`);
      }
    } catch (err) {
      console.error('[DeviceAPI] Error starting session:', err.message);
      return {
        success: false,
        error: err.message,
        message: 'Failed to start session',
      };
    }
  }

  /**
   * Get session status
   */
  async getSessionStatus(sessionId) {
    try {
      const device = this.getDeviceInfo();
      
      if (!device.apiKey) {
        return {
          status: 'unauthorized',
          message: 'No API key configured',
        };
      }

      const response = await Promise.race([
        fetch(`http://localhost:2785/api/sessions/${sessionId}/status`, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${device.apiKey}`,
          },
        }),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Timeout')), 5000)
        ),
      ]);

      if (response.ok) {
        const data = await response.json();
        return {
          status: data.status, // connecting, connected, disconnected, error
          isActive: data.isActive,
          lastActivity: data.lastActivity,
          phoneNumber: data.phoneNumber,
          message: 'Status retrieved successfully',
        };
      } else {
        return {
          status: 'error',
          message: 'Failed to get session status',
        };
      }
    } catch (err) {
      console.error('[DeviceAPI] Error getting session status:', err.message);
      return {
        status: 'error',
        error: err.message,
        message: 'Failed to retrieve session status',
      };
    }
  }

  /**
   * Get current device API key status
   */
  getAPIKeyStatus() {
    const device = this.getDeviceInfo();
    return {
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      hasAPIKey: !!device.apiKey,
      apiKeyStatus: device.apiKeyStatus, // pending, registered, verified, expired
      registeredAt: device.registeredAt,
      createdAt: device.createdAt,
    };
  }
}

module.exports = { DeviceAPIManager };
