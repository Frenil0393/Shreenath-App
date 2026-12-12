const fs = require('fs');
const path = require('path');

const DEFAULT_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function isAllowedLegacyCertHost(hostname) {
  if (!hostname || typeof hostname !== 'string') return false;
  const host = hostname.toLowerCase();
  return /(^|\.)(whatsapp\.com|whatsapp\.net|fbcdn\.net|facebook\.com|githubusercontent\.com)$/.test(host);
}

function resolveWsModule() {
  if (process.env.OPENWA_WS_MODULE && fs.existsSync(process.env.OPENWA_WS_MODULE)) {
    return require(process.env.OPENWA_WS_MODULE);
  }
  const candidates = [
    path.join(process.resourcesPath || '', 'OpenWA', 'node_modules', 'ws'),
    path.resolve(__dirname, '..', 'OpenWA', 'node_modules', 'ws'),
  ];
  for (const modPath of candidates) {
    if (modPath && fs.existsSync(modPath)) {
      return require(modPath);
    }
  }
  return require('ws');
}

function getArgValue(prefix) {
  const hit = process.argv.find((arg) => typeof arg === 'string' && arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : '';
}

function runBrowserHost() {
  const { app, BrowserWindow, session } = require('electron');
  const waUserDataDir = getArgValue('--wa-user-data=');
  if (waUserDataDir) {
    try {
      fs.mkdirSync(waUserDataDir, { recursive: true });
      app.setPath('userData', waUserDataDir);
      app.setPath('sessionData', waUserDataDir);
    } catch (err) {
      console.error('[Win7 BrowserHost] Failed to set userData path:', err && err.message ? err.message : err);
    }
  }

  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('disable-gpu');
  app.commandLine.appendSwitch('disable-gpu-compositing');
  app.commandLine.appendSwitch('disable-software-rasterizer');
  app.commandLine.appendSwitch('disable-dev-shm-usage');
  app.commandLine.appendSwitch('disable-accelerated-2d-canvas');
  app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');
  // Trim headless Chromium background footprint on 32-bit Windows 7 without stalling active CDP traffic.
  app.commandLine.appendSwitch('mute-audio');
  app.commandLine.appendSwitch('no-first-run');
  app.commandLine.appendSwitch('disable-default-apps');
  app.commandLine.appendSwitch('disable-extensions');
  app.commandLine.appendSwitch('disable-sync');
  app.commandLine.appendSwitch('disable-component-update');
  app.commandLine.appendSwitch('disable-domain-reliability');
  app.commandLine.appendSwitch('js-flags', '--max-old-space-size=384');

  const loggedCertHosts = new Set();
  app.on('certificate-error', (event, _webContents, urlStr, error, _certificate, callback) => {
    try {
      const host = new URL(urlStr).hostname;
      if (isAllowedLegacyCertHost(host)) {
        if (!loggedCertHosts.has(host)) {
          loggedCertHosts.add(host);
          console.error(`[Win7 BrowserHost] Bypassing legacy cert error (${error}) for ${host}`);
        }
        event.preventDefault();
        callback(true);
        return;
      }
    } catch {}
    callback(false);
  });

  const { WebSocketServer } = resolveWsModule();

  app.on('window-all-closed', () => {
    // Keep headless CDP host alive until Puppeteer closes the browser or exits
  });

  app.on('child-process-gone', (_event, details) => {
    if (details && details.reason !== 'clean-exit') {
      console.error('[Win7 BrowserHost] child-process-gone:', details.type, details.reason, details.exitCode);
    }
  });

  app.whenReady().then(async () => {
    const ses = session.defaultSession;
    ses.setUserAgent(DEFAULT_CHROME_UA);
    const ALLOWED_PERMISSIONS = new Set([
      'persistent-storage',
      'notifications',
      'clipboard-read',
      'clipboard-sanitized-write',
    ]);
    if (typeof ses.setPermissionRequestHandler === 'function') {
      ses.setPermissionRequestHandler((webContents, permission, callback) => {
        try {
          const url = webContents?.getURL?.() || '';
          const host = url ? new URL(url).hostname : '';
          if (ALLOWED_PERMISSIONS.has(permission) && isAllowedLegacyCertHost(host)) {
            callback(true);
            return;
          }
        } catch {}
        callback(false);
      });
    }
    if (typeof ses.setPermissionCheckHandler === 'function') {
      ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
        try {
          const host = requestingOrigin ? new URL(requestingOrigin).hostname : '';
          if (ALLOWED_PERMISSIONS.has(permission) && isAllowedLegacyCertHost(host)) {
            return true;
          }
        } catch {}
        return false;
      });
    }
    if (typeof ses.setCertificateVerifyProc === 'function') {
      ses.setCertificateVerifyProc((request, callback) => {
        if (!request || request.errorCode === 0) {
          callback(-3);
          return;
        }
        if (isAllowedLegacyCertHost(request.hostname)) {
          if (!loggedCertHosts.has(request.hostname)) {
            loggedCertHosts.add(request.hostname);
            console.error(
              `[Win7 BrowserHost] Allowing legacy Win7 cert (${request.errorCode}) for ${request.hostname}`,
            );
          }
          callback(0);
          return;
        }
        callback(-3);
      });
    }

    const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    await new Promise((resolve) => wss.once('listening', resolve));
    const { port } = wss.address();

    const targets = new Map();
    const childSessions = new Map();
    let seq = 1;
    let closing = false;
    let flushInFlight = null;

    const flushPersistentSessionData = async () => {
      if (flushInFlight) return flushInFlight;
      flushInFlight = Promise.allSettled([
        typeof ses.flushStorageData === 'function'
          ? Promise.resolve(ses.flushStorageData()).catch(() => {})
          : Promise.resolve(),
        ses.cookies && typeof ses.cookies.flushStore === 'function'
          ? Promise.resolve(ses.cookies.flushStore()).catch(() => {})
          : Promise.resolve(),
      ]).finally(() => {
        flushInFlight = null;
      });
      return flushInFlight;
    };

    // Periodically commit IndexedDB/LocalStorage/Cookies to disk (every 5m to avoid Win7 HDD churn; shutdownHost flushes on exit).
    const periodicFlushTimer = setInterval(() => {
      if (!closing) void flushPersistentSessionData();
    }, 5 * 60 * 1000);
    periodicFlushTimer.unref?.();

    const markNormalProfileExit = () => {
      if (!waUserDataDir) return;
      for (const baseDir of [waUserDataDir, path.join(waUserDataDir, 'Default')]) {
        const prefsFile = path.join(baseDir, 'Preferences');
        try {
          if (!fs.existsSync(prefsFile)) continue;
          const prefs = JSON.parse(fs.readFileSync(prefsFile, 'utf8'));
          if (prefs && typeof prefs === 'object') {
            if (!prefs.profile || typeof prefs.profile !== 'object') prefs.profile = {};
            if (prefs.profile.exit_type !== 'Normal' || prefs.profile.exited_cleanly !== true) {
              prefs.profile.exit_type = 'Normal';
              prefs.profile.exited_cleanly = true;
              fs.writeFileSync(prefsFile, JSON.stringify(prefs), 'utf8');
            }
          }
        } catch {}
      }
    };

    const shutdownHost = async () => {
      if (closing) return;
      closing = true;
      clearInterval(periodicFlushTimer);

      const hardExitTimer = setTimeout(() => {
        markNormalProfileExit();
        app.exit(0);
      }, 3500);
      hardExitTimer.unref?.();

      const closePromises = [];
      for (const rec of targets.values()) {
        try {
          if (rec.win && !rec.win.isDestroyed()) {
            try {
              if (rec.win.webContents && !rec.win.webContents.isDestroyed() && rec.win.webContents.debugger.isAttached()) {
                rec.win.webContents.debugger.detach();
              }
            } catch {}
            closePromises.push(
              new Promise((resolve) => {
                let done = false;
                const finish = () => {
                  if (done) return;
                  done = true;
                  resolve();
                };
                const t = setTimeout(finish, 600);
                t.unref?.();
                rec.win.once('closed', finish);
                try {
                  rec.win.close();
                } catch {
                  finish();
                }
              }),
            );
          }
        } catch {}
      }

      await Promise.allSettled(closePromises);
      for (const rec of targets.values()) {
        try {
          if (rec.win && !rec.win.isDestroyed()) rec.win.destroy();
        } catch {}
      }
      targets.clear();
      childSessions.clear();

      await flushPersistentSessionData();
      try {
        wss.close();
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 120));
      markNormalProfileExit();
      clearTimeout(hardExitTimer);
      app.exit(0);
    };

    app.once('before-quit', (event) => {
      if (!closing) {
        event.preventDefault();
        void shutdownHost();
      }
    });
    process.once('SIGTERM', () => void shutdownHost());
    process.once('SIGINT', () => void shutdownHost());

    const parentPid = Number(process.env.OPENWA_PARENT_PID || 0);
    if (Number.isInteger(parentPid) && parentPid > 0) {
      const parentWatchTimer = setInterval(() => {
        try {
          process.kill(parentPid, 0);
        } catch (err) {
          if (err && err.code === 'ESRCH') {
            clearInterval(parentWatchTimer);
            shutdownHost();
          }
        }
      }, 3000);
      parentWatchTimer.unref?.();
    }

    const makeTargetInfo = (targetId, win, attached) => {
      const wc = win && !win.isDestroyed() ? win.webContents : null;
      return {
        targetId,
        type: 'page',
        title: wc ? wc.getTitle() : '',
        url: wc ? wc.getURL() || 'about:blank' : 'about:blank',
        attached,
        canAccessOpener: false,
        browserContextId: 'default',
      };
    };

    const wakeTargetActivity = (rec) => {
      if (!rec || !rec.win || rec.win.isDestroyed()) return;
      try {
        rec.win.webContents.setBackgroundThrottling(false);
      } catch {}
      if (rec.idleTimer) clearTimeout(rec.idleTimer);
      rec.idleTimer = setTimeout(() => {
        rec.idleTimer = null;
        if (!closing && rec.win && !rec.win.isDestroyed()) {
          try {
            rec.win.webContents.setBackgroundThrottling(true);
          } catch {}
        }
      }, 15000);
      rec.idleTimer.unref?.();
    };

    const createPageTarget = (initialUrl = 'about:blank') => {
      const targetId = `E22_TARGET_${seq++}`;
      const cdpSessionId = `E22_SESSION_${seq}`;
      ses.setUserAgent(DEFAULT_CHROME_UA);

      const win = new BrowserWindow({
        show: false,
        width: 1280,
        height: 820,
        webPreferences: {
          sandbox: false,
          nodeIntegration: false,
          contextIsolation: true,
          backgroundThrottling: true,
          spellcheck: false,
          session: ses,
        },
      });
      win.webContents.setUserAgent(DEFAULT_CHROME_UA);
      win.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (errorCode !== -3 && isMainFrame) {
          console.error('[Win7 BrowserHost] did-fail-load:', errorCode, errorDescription, validatedURL);
        }
      });
      win.webContents.on('render-process-gone', (_event, details) => {
        console.error('[Win7 BrowserHost] render-process-gone:', details && details.reason, details && details.exitCode);
      });
      try {
        win.webContents.debugger.attach('1.3');
      } catch (err) {
        console.error('[Win7 BrowserHost] Failed to attach debugger:', err && err.message ? err.message : err);
      }

      const rec = { targetId, sessionId: cdpSessionId, win, wsClients: new Set(), idleTimer: null };
      targets.set(targetId, rec);
      wakeTargetActivity(rec);

      win.webContents.debugger.on('message', (_event, method, params, childSessId) => {
        if (method === 'Target.attachedToTarget' && params && params.sessionId) {
          childSessions.set(params.sessionId, rec);
        } else if (method === 'Target.detachedFromTarget' && params && params.sessionId) {
          childSessions.delete(params.sessionId);
        }
        const effectiveSessId = childSessId || rec.sessionId;
        const payload = JSON.stringify({ method, params, sessionId: effectiveSessId });
        for (const client of rec.wsClients) {
          if (client.readyState === 1) client.send(payload);
        }
      });

      win.on('closed', () => {
        if (rec.idleTimer) {
          clearTimeout(rec.idleTimer);
          rec.idleTimer = null;
        }
        targets.delete(targetId);
        for (const [cid, owner] of childSessions.entries()) {
          if (owner === rec) childSessions.delete(cid);
        }
        for (const client of rec.wsClients) {
          if (client.readyState === 1) {
            client.send(JSON.stringify({ method: 'Target.targetDestroyed', params: { targetId } }));
          }
        }
      });

      win.loadURL(initialUrl || 'about:blank').catch(() => {});
      return rec;
    };

    createPageTarget('about:blank');

    wss.on('connection', (ws) => {
      const reply = (id, result, sessionId) => {
        if (ws.readyState !== 1) return;
        ws.send(JSON.stringify(sessionId ? { id, result, sessionId } : { id, result }));
      };
      const replyErr = (id, message, sessionId) => {
        if (ws.readyState !== 1) return;
        ws.send(JSON.stringify(sessionId ? { id, error: { code: -32000, message }, sessionId } : { id, error: { code: -32000, message } }));
      };

      ws.on('message', async (raw) => {
        let msg;
        try {
          msg = JSON.parse(String(raw));
        } catch {
          return;
        }
        const { id, method, params = {}, sessionId } = msg;

        if (sessionId) {
          const topRec = Array.from(targets.values()).find((t) => t.sessionId === sessionId);
          const childRec = !topRec ? childSessions.get(sessionId) : null;
          const rec = topRec || childRec;
          if (!rec || !rec.win || rec.win.isDestroyed()) {
            return replyErr(id, 'Target closed', sessionId);
          }
          rec.wsClients.add(ws);
          wakeTargetActivity(rec);

          try {
            if (method === 'Emulation.setUserAgentOverride' || method === 'Network.setUserAgentOverride') {
              if (params.userAgent) {
                rec.win.webContents.setUserAgent(params.userAgent);
                rec.win.webContents.session.setUserAgent(params.userAgent);
              }
            }
            if (method === 'Network.setBypassServiceWorker') {
              return reply(id, {}, sessionId);
            }
            let effectiveParams = params;
            if (method === 'Fetch.enable') {
              if (childRec) {
                return reply(id, {}, sessionId);
              }
              effectiveParams = {
                ...params,
                patterns: [{ urlPattern: 'https://web.whatsapp.com/', resourceType: 'Document' }],
              };
            }
            if (method === 'Fetch.fulfillRequest' && Array.isArray(effectiveParams.responseHeaders)) {
              effectiveParams = {
                ...effectiveParams,
                responseHeaders: effectiveParams.responseHeaders.map((h) =>
                  h && h.name && h.name.toLowerCase() === 'content-type' && h.value === 'text/html'
                    ? { ...h, value: 'text/html; charset=utf-8' }
                    : h,
                ),
              };
            }
            const result = childRec
              ? await rec.win.webContents.debugger.sendCommand(method, effectiveParams, sessionId)
              : await rec.win.webContents.debugger.sendCommand(method, effectiveParams);
            return reply(id, result || {}, sessionId);
          } catch (err) {
            const errMsg = err && err.message ? err.message : String(err);
            if (method === 'Fetch.enable' && /wasn't found/i.test(errMsg)) {
              return reply(id, {}, sessionId);
            }
            return replyErr(id, errMsg, sessionId);
          }
        }

        if (method === 'Target.getBrowserContexts') {
          return reply(id, { browserContextIds: [] });
        }
        if (method === 'Target.setDiscoverTargets') {
          if (params.discover && ws.readyState === 1) {
            for (const rec of targets.values()) {
              ws.send(
                JSON.stringify({
                  method: 'Target.targetCreated',
                  params: { targetInfo: makeTargetInfo(rec.targetId, rec.win, rec.wsClients.size > 0) },
                }),
              );
            }
          }
          return reply(id, {});
        }
        if (method === 'Target.setAutoAttach') {
          for (const rec of targets.values()) {
            rec.wsClients.add(ws);
            if (ws.readyState === 1) {
              ws.send(
                JSON.stringify({
                  method: 'Target.attachedToTarget',
                  params: {
                    sessionId: rec.sessionId,
                    targetInfo: makeTargetInfo(rec.targetId, rec.win, true),
                    waitingForDebugger: false,
                  },
                }),
              );
            }
          }
          return reply(id, {});
        }
        if (method === 'Target.getTargets') {
          return reply(id, {
            targetInfos: Array.from(targets.values()).map((r) => makeTargetInfo(r.targetId, r.win, r.wsClients.size > 0)),
          });
        }
        if (method === 'Target.attachToTarget') {
          const rec = targets.get(params.targetId);
          if (!rec) return replyErr(id, 'No such target');
          rec.wsClients.add(ws);
          wakeTargetActivity(rec);
          if (ws.readyState === 1) {
            ws.send(
              JSON.stringify({
                method: 'Target.attachedToTarget',
                params: {
                  sessionId: rec.sessionId,
                  targetInfo: makeTargetInfo(rec.targetId, rec.win, true),
                  waitingForDebugger: false,
                },
              }),
            );
          }
          return reply(id, { sessionId: rec.sessionId });
        }
        if (method === 'Target.createTarget') {
          const rec = createPageTarget(params.url || 'about:blank');
          rec.wsClients.add(ws);
          if (ws.readyState === 1) {
            ws.send(
              JSON.stringify({
                method: 'Target.targetCreated',
                params: { targetInfo: makeTargetInfo(rec.targetId, rec.win, true) },
              }),
            );
            ws.send(
              JSON.stringify({
                method: 'Target.attachedToTarget',
                params: {
                  sessionId: rec.sessionId,
                  targetInfo: makeTargetInfo(rec.targetId, rec.win, true),
                  waitingForDebugger: false,
                },
              }),
            );
          }
          return reply(id, { targetId: rec.targetId });
        }
        if (method === 'Target.closeTarget') {
          const rec = targets.get(params.targetId);
          if (rec && rec.win && !rec.win.isDestroyed()) rec.win.destroy();
          targets.delete(params.targetId);
          return reply(id, { success: true });
        }
        if (method === 'Target.activateTarget') {
          return reply(id, {});
        }
        if (method === 'Browser.getVersion') {
          return reply(id, {
            protocolVersion: '1.3',
            product: `Chrome/${process.versions.chrome || '108.0.5359.215'}`,
            revision: '@electron',
            userAgent: DEFAULT_CHROME_UA,
            jsVersion: process.versions.v8,
          });
        }
        if (method === 'Browser.close') {
          reply(id, {});
          shutdownHost();
          return;
        }
        return reply(id, {});
      });
    });

    process.stdout.write(`MUX_WS=ws://127.0.0.1:${port}\n`);
  });
}

module.exports = { runBrowserHost };
