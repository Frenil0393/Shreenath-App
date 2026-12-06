// App-owned launcher. OpenWA itself stays identical to its official release.
import { spawn } from 'node:child_process';
import { createServer, createConnection } from 'node:net';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { resolvePuppeteerExecutablePath } = require('../electron/openwa-lifecycle.cjs');

const root = fileURLToPath(new URL('../', import.meta.url));
const upstream = resolve(root, 'OpenWA');
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(
    'OpenWA v0.10.10 requires Node.js 22.13 or newer. Start this command with a supported Node.js runtime.',
  );
  process.exit(1);
}
const register = resolve(upstream, 'node_modules/ts-node/register/transpile-only.js');
const vite = resolve(upstream, 'dashboard/node_modules/vite/bin/vite.js');
if (!existsSync(register) || !existsSync(vite)) {
  console.error('OpenWA dependencies are missing. Run npm ci --prefix OpenWA, then npm run openwa:dev.');
  process.exit(1);
}
// npm's best-effort patch can be skipped on Windows; verify it before loading the engine.
await import('./prepare-openwa.cjs');
async function available(port) {
  // On Windows a loopback-only bind can succeed while an IPv6 wildcard server
  // already owns the port. Probe both families before attempting any new launch.
  for (const host of ['127.0.0.1', '::1']) {
    const occupied = await new Promise((resolveProbe) => {
      const socket = createConnection({ host, port });
      const finish = (value) => {
        socket.destroy();
        resolveProbe(value);
      };
      socket.once('connect', () => finish(true));
      socket.once('error', (error) => finish(!['ECONNREFUSED', 'EAFNOSUPPORT', 'ENETUNREACH'].includes(error.code)));
      socket.setTimeout(1500, () => finish(true));
    });
    if (occupied) return false;
  }
  return new Promise((resolvePort) => {
    const server = createServer();
    server.once('error', (error) => {
      if (error.code === 'EADDRINUSE') resolvePort(false);
      else {
        console.error(`Cannot bind local port ${port}: ${error.code}.`);
        resolvePort(false);
      }
    });
    server.listen({ port, host: '::', exclusive: true }, () => server.close(() => resolvePort(true)));
  });
}
const children = [];
let stopping = false;
let keepAlive;
function readLocalDevApiKey() {
  if (process.env.OPENWA_API_KEY) return process.env.OPENWA_API_KEY;
  if (process.env.API_MASTER_KEY) return process.env.API_MASTER_KEY;
  const keyFile = resolve(upstream, 'data/.api-key');
  try {
    if (existsSync(keyFile)) return readFileSync(keyFile, 'utf8').trim();
  } catch {}
  return '';
}
let apiChild = null;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  clearInterval(keepAlive);

  const finish = () => {
    for (const child of children) {
      try {
        child.kill();
      } catch {}
    }
    process.exitCode = code;
  };

  if (!apiChild || apiChild.exitCode !== null) {
    finish();
    return;
  }

  let settled = false;
  const done = () => {
    if (settled) return;
    settled = true;
    clearTimeout(forceTimer);
    finish();
  };
  apiChild.once('exit', done);
  const forceTimer = setTimeout(done, 4500);

  const controller = new AbortController();
  const reqTimer = setTimeout(() => controller.abort(), 1500);
  const devKey = readLocalDevApiKey();
  fetch('http://127.0.0.1:2785/api/infra/restart', {
    method: 'POST',
    headers: {
      ...(devKey ? { 'x-api-key': devKey } : {}),
      'content-type': 'application/json',
    },
    body: '{}',
    signal: controller.signal,
  })
    .then((res) => {
      if (!res.ok) done();
    })
    .catch(() => done())
    .finally(() => clearTimeout(reqTimer));
}
function launch(label, args, cwd, extraEnv = {}) {
  const child = spawn(process.execPath, args, {
    cwd,
    windowsHide: true,
    stdio: 'inherit',
    env: { ...process.env, ...extraEnv },
  });
  children.push(child);
  if (label === 'OpenWA API') apiChild = child;
  child.once('error', (error) => {
    console.error(label + ': ' + error.message);
    stop(1);
  });
  child.once('exit', (code) => {
    if (!stopping) {
      console.error(label + ' stopped (' + code + ').');
      stop(code || 1);
    }
  });
}
async function waitUntilReady(label, port, path, accepts) {
  const deadline = Date.now() + 120000;
  let reason = 'not responding';
  console.log(`${label}: waiting for a response on 127.0.0.1:${port}…`);
  while (!stopping && Date.now() < deadline) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(`http://127.0.0.1:${port}${path}`, { signal: controller.signal });
      const body = await response.text();
      if (response.ok && accepts(body)) {
        console.log(`${label} ready: http://127.0.0.1:${port}`);
        return;
      }
      reason = `unexpected response (HTTP ${response.status})`;
    } catch (error) {
      reason = error.cause?.code || error.name;
    } finally {
      clearTimeout(timer);
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 2000));
  }
  if (!stopping)
    throw new Error(
      `${label} did not become ready on port ${port}: ${reason}. An occupied port alone does not mean OpenWA is working. Check the owning process and restart OpenWA from this Windows terminal.`,
    );
}

async function start() {
  // Existing processes are reused only after they answer the readiness request.
  const detectedBrowser = resolvePuppeteerExecutablePath();
  if (await available(2785)) {
    launch('OpenWA API', ['-r', register, 'src/main.ts'], upstream, {
      NODE_ENV: 'development',
      PORT: '2785',
      SERVE_DASHBOARD: 'false',
      SHUTDOWN_DELAY_MS: '0',
      WWEBJS_WEB_VERSION: process.env.WWEBJS_WEB_VERSION || 'none',
      WWEBJS_FALLBACK_WEB_VERSION:
        process.env.WWEBJS_FALLBACK_WEB_VERSION || '2.3000.1056554060-alpha',
      PUPPETEER_ARGS:
        process.env.PUPPETEER_ARGS || '--no-sandbox,--disable-setuid-sandbox,--disable-dev-shm-usage',
      ...(detectedBrowser ? { PUPPETEER_EXECUTABLE_PATH: detectedBrowser } : {}),
    });
  } else console.log('Port 2785 is occupied; checking whether its API responds.');
  if (await available(2886)) {
    launch('OpenWA dashboard', [resolve(root, 'scripts/openwa-dashboard.mjs')], resolve(upstream, 'dashboard'));
  } else console.log('Port 2886 is occupied; checking whether its dashboard responds.');
  await Promise.all([
    waitUntilReady('OpenWA API', 2785, '/api/health', (body) => {
      try {
        const result = JSON.parse(body);
        return result.status === 'ok' && typeof result.version === 'string';
      } catch {
        return false;
      }
    }),
    waitUntilReady('OpenWA dashboard', 2886, '/', (body) => body.includes('id="root"')),
  ]);
  // Keep concurrently -k alive when both services belong to an existing launcher.
  if (!stopping && !children.length) keepAlive = setInterval(() => {}, 60000);
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
start().catch((error) => {
  console.error(error.message);
  stop(1);
});
