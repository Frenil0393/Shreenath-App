// App-owned development adapter; the upstream dashboard stays unchanged.
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const upstream = fileURLToPath(new URL('../OpenWA/', import.meta.url));
const dashboard = resolve(upstream, 'dashboard');
const require = createRequire(resolve(upstream, 'package.json'));
const { parse } = require('dotenv');
const { createServer } = await import(pathToFileURL(resolve(dashboard, 'node_modules/vite/dist/node/index.js')).href);
const bootstrapPath = '/__shreenath_auto_login.js';

function configuredKey() {
  const env = { ...process.env };
  for (const file of ['.env', 'data/.env.generated']) {
    const path = resolve(upstream, file);
    if (!existsSync(path)) continue;
    for (const [name, value] of Object.entries(parse(readFileSync(path)))) {
      if (!env[name]?.trim()) env[name] = value;
    }
  }
  return env.API_MASTER_KEY?.trim() || '';
}

const server = await createServer({
  root: dashboard,
  configFile: resolve(dashboard, 'vite.config.ts'),
  server: { host: '127.0.0.1', port: 2886, strictPort: true, cors: false },
  plugins: [
    {
      name: 'shreenath-local-openwa-login',
      transformIndexHtml() {
        // A classic script runs before React's module, avoiding a login-screen flash.
        return [{ tag: 'script', attrs: { src: bootstrapPath }, injectTo: 'head-prepend' }];
      },
      configureServer(vite) {
        vite.middlewares.use((req, res, next) => {
          if (req.url?.split('?')[0] !== bootstrapPath) return next();
          const host = req.headers.host || '';
          const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '');
          let sameOriginReferer = !req.headers.referer;
          try {
            if (req.headers.referer) sameOriginReferer = new URL(req.headers.referer).origin === `http://${host}`;
          } catch {
            sameOriginReferer = false;
          }
          // Never expose the local credential to LAN hosts or cross-site script requests.
          if (
            req.method !== 'GET' ||
            !local ||
            !['localhost:2886', '127.0.0.1:2886'].includes(host) ||
            req.headers['sec-fetch-site'] === 'cross-site' ||
            (req.headers.origin && req.headers.origin !== `http://${host}`) ||
            !sameOriginReferer
          ) {
            res.writeHead(403);
            res.end();
            return;
          }
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store, private');
          res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          void (async () => {
            try {
              const key = configuredKey();
              if (!key) {
                res.end('/* No local API key configured; use the upstream login. */');
                return;
              }
              const response = await fetch('http://127.0.0.1:2785/api/auth/validate', {
                method: 'POST',
                headers: { 'X-API-Key': key },
                signal: AbortSignal.timeout(5000),
              });
              const data = await response.json();
              if (!response.ok || !data.valid) {
                res.end('/* Local API key could not be validated. */');
                return;
              }
              const quotedKey = JSON.stringify(key).replace(/</g, '\\u003c');
              const role = ['admin', 'operator', 'viewer'].includes(data.role) ? data.role : 'viewer';
              res.end(
                `try { sessionStorage.setItem('openwa_api_key', ${quotedKey}); localStorage.setItem('openwa_user_role', ${JSON.stringify(role)}); } catch { /* Storage unavailable: retain normal login. */ }`,
              );
            } catch {
              res.end('/* OpenWA is starting; retain normal login until the next page load. */');
            }
          })();
        });
      },
    },
  ],
});
await server.listen();
server.printUrls();
const shutdown = async () => {
  await server.close();
  process.exitCode = 0;
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
