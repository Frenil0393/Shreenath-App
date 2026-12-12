import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { version } from './package.json';
import { openWAProxy, openWAProxyGuard } from './scripts/openwa-proxy';

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [react(), openWAProxyGuard()],
  build: {
    outDir: 'dist',
    target: 'chrome108',
    assetsDir: 'assets',
    sourcemap: false,
    // Improve desktop startup by splitting large vendor libs into separate chunks
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id) return undefined;
          if (id.includes('node_modules')) {
            if (id.includes('react')) return 'vendor-react';
            if (id.includes('motion') || id.includes('framer-motion')) return 'vendor-motion';
            if (id.includes('pdfjs-dist')) return 'vendor-pdfjs';
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('jspdf') || id.includes('html2canvas')) return 'vendor-pdf';
            if (id.includes('firebase')) return 'vendor-firebase';
            return 'vendor';
          }
        },
      },
    },
  },
  server: {
    port: 3000,
    host: true,
    proxy: {
      '/__openwa/api': openWAProxy,
      '/__openwa-dashboard': {
        target: 'http://127.0.0.1:2886',
        proxyTimeout: 5000,
        timeout: 6000,
        changeOrigin: true,
        rewrite: () => '/',
      },
    },
  },
});
