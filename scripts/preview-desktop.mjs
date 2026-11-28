// UI server without production Firebase credentials. preview:desktop starts OpenWA
// alongside it; preview:ui runs only this server for isolated visual development.
import { createServer } from 'vite';
const server = await createServer({ envFile: false, server: { host: '127.0.0.1', port: 3014, strictPort: true } });
await server.listen();
server.printUrls();
