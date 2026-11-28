import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parse } from 'dotenv';
import type { IncomingMessage } from 'node:http';
import type { Plugin, ProxyOptions } from 'vite';

const upstream = fileURLToPath(new URL('../OpenWA/', import.meta.url));
const loopback = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function localRequest(req: IncomingMessage) {
  if (!loopback.has(req.socket.remoteAddress || '')) return false;
  try {
    const origin = new URL(`http://${req.headers.host}`);
    if (!['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)) return false;
    if (req.headers['sec-fetch-site'] === 'cross-site') return false;
    if (req.headers.origin && req.headers.origin !== origin.origin) return false;
    if (req.headers.referer && new URL(req.headers.referer).origin !== origin.origin) return false;
    return true;
  } catch {
    return false;
  }
}

function configuredKey() {
  if (process.env.API_MASTER_KEY?.trim()) return process.env.API_MASTER_KEY.trim();
  for (const file of ['.env', 'data/.env.generated']) {
    const path = resolve(upstream, file);
    if (!existsSync(path)) continue;
    const key = parse(readFileSync(path)).API_MASTER_KEY?.trim();
    if (key) return key;
  }
  return '';
}

// Local development only: retain API authentication without storing a key in frontend settings.
export const openWAProxyGuard = (): Plugin => ({
  name: 'shreenath-local-openwa-proxy',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (!req.url?.startsWith('/__openwa/')) return next();
      if (localRequest(req)) return next();
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'Local OpenWA access requires this PC and the app origin.' }));
    });
  },
});

export const openWAProxy: ProxyOptions = {
  target: 'http://127.0.0.1:2785',
  // A WhatsApp send can legitimately take longer than the old five-second proxy limit.
  proxyTimeout: 65000,
  timeout: 70000,
  changeOrigin: true,
  rewrite: (path) => path.replace(/^\/__openwa/, ''),
  configure(proxy) {
    proxy.on('proxyReq', (outgoing, req) => {
      if (!localRequest(req)) return;
      const key = configuredKey();
      if (key) outgoing.setHeader('X-API-Key', key);
    });
  },
};
