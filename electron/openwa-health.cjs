const http = require('http');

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

async function resolveReusableOrRestartOpenWA({ port = 2785, isHealthyFn, stopFn, apiKey, logPrefix }) {
  const apiHealthy = await isHealthyFn(port, 1000);
  if (!apiHealthy) return false;

  const dashboardOk = await checkLocalDashboardServing(port, 1500);
  if (dashboardOk) {
    return true;
  }

  console.warn(`${logPrefix} Existing OpenWA on port ${port} is missing the web dashboard; restarting with bundled server.`);
  try {
    await stopFn(null, { port, apiKey });
  } catch (err) {
    console.warn(`${logPrefix} Could not stop dashboard-less listener cleanly:`, err && err.message ? err.message : err);
  }
  return false;
}

module.exports = {
  checkLocalDashboardServing,
  resolveReusableOrRestartOpenWA,
};
