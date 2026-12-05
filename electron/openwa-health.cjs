const http = require('http');
const net = require('net');

/**
 * Checks that an existing OpenWA listener serves BOTH `/api/health` and the
 * bundled web dashboard HTML on `/`. Prevents Electron from reusing an older
 * or dashboard-less server that answers `/` with NestJS 404 JSON.
 */
function checkLocalDashboardServing(port = 2785, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port,
        path: '/',
        timeout: timeoutMs,
        headers: { Accept: 'text/html,application/xhtml+xml' },
      },
      (res) => {
        const contentType = String(res.headers['content-type'] || '').toLowerCase();
        const isHtml = res.statusCode >= 200 && res.statusCode < 400 && contentType.includes('text/html');
        res.resume();
        resolve(isHtml);
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

/**
 * Verifies that the local OpenWA server on `port` accepts our active desktop API key.
 */
function checkLocalOpenWAAuth(port = 2785, apiKey = '', timeoutMs = 1500) {
  if (!apiKey) return Promise.resolve(false);
  return new Promise((resolve) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port: Number(port),
        path: '/api/sessions',
        timeout: timeoutMs,
        headers: { 'x-api-key': apiKey },
      },
      (res) => {
        const ok = res.statusCode >= 200 && res.statusCode < 300;
        res.resume();
        resolve(ok);
      },
    );
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

function isPortAvailableForListen(port) {
  return new Promise((resolve) => {
    let settled = false;
    const srv = net.createServer();
    const finish = (available) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        srv.close();
      } catch {}
      resolve(available);
    };
    const timer = setTimeout(() => finish(false), 800);
    srv.once('error', () => finish(false));
    srv.once('listening', () => {
      try {
        srv.close(() => finish(true));
      } catch {
        finish(true);
      }
    });
    try {
      srv.listen(Number(port));
    } catch {
      finish(false);
    }
  });
}

async function findAvailableOpenWAPort(startPort = 2785, maxOffset = 25) {
  for (let offset = 0; offset <= maxOffset; offset += 1) {
    const candidate = Number(startPort) + offset;
    if (await isPortAvailableForListen(candidate)) {
      return candidate;
    }
  }
  return Number(startPort);
}

async function prepareOpenWAServerTarget({
  preferredPort = 2785,
  isHealthyFn,
  stopFn,
  apiKey,
  candidateKeys = [],
  logPrefix = '[Electron]',
}) {
  const apiHealthy = await isHealthyFn(preferredPort, 1000);
  if (apiHealthy) {
    const dashboardOk = await checkLocalDashboardServing(preferredPort, 1500);
    const authOk = apiKey ? await checkLocalOpenWAAuth(preferredPort, apiKey, 1500) : true;
    if (dashboardOk && authOk) {
      return { alreadyRunning: true, port: preferredPort };
    }

    console.warn(
      `${logPrefix} Existing listener on port ${preferredPort} cannot be reused (dashboardOk=${dashboardOk}, authOk=${authOk}); attempting graceful stop.`,
    );

    const keysToTry = Array.from(new Set([apiKey, ...candidateKeys, 'dev-admin-key'].filter(Boolean)));
    if (keysToTry.length === 0) keysToTry.push('');

    for (const keyCandidate of keysToTry) {
      try {
        const accepted = await stopFn(null, { port: preferredPort, apiKey: keyCandidate });
        if (accepted) break;
      } catch (err) {
        console.warn(`${logPrefix} Could not stop listener on port ${preferredPort}:`, err?.message || err);
      }
    }

    for (let i = 0; i < 12; i += 1) {
      if (await isPortAvailableForListen(preferredPort)) {
        return { alreadyRunning: false, port: preferredPort };
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  if (await isPortAvailableForListen(preferredPort)) {
    return { alreadyRunning: false, port: preferredPort };
  }

  const fallbackPort = await findAvailableOpenWAPort(preferredPort + 1, 25);
  console.warn(
    `${logPrefix} Port ${preferredPort} is still occupied; using isolated local OpenWA port ${fallbackPort}.`,
  );
  return { alreadyRunning: false, port: fallbackPort };
}

async function resolveReusableOrRestartOpenWA({ port = 2785, isHealthyFn, stopFn, apiKey, candidateKeys = [], logPrefix }) {
  const target = await prepareOpenWAServerTarget({
    preferredPort: port,
    isHealthyFn,
    stopFn,
    apiKey,
    candidateKeys,
    logPrefix,
  });
  return target.alreadyRunning && target.port === port;
}

module.exports = {
  checkLocalDashboardServing,
  checkLocalOpenWAAuth,
  isPortAvailableForListen,
  findAvailableOpenWAPort,
  prepareOpenWAServerTarget,
  resolveReusableOrRestartOpenWA,
};
