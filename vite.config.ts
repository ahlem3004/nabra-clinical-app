import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// In development the web app (origin http://localhost:5173) talks to the
// NestJS backend. The proxy forwards /api to the backend so the browser never
// makes a cross-origin call to localhost — it uses a relative /api path and
// the Vite dev server proxies it. Set VITE_API_BASE for a deployed backend.
const BACKEND_URL = process.env.VITE_BACKEND_URL ?? 'http://127.0.0.1:3000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    port: 5173,
    // The sandbox preview proxies the dev server through https://<port>-<id>.e2b.app,
    // so the browser's Host header is that preview host — not localhost. Vite's
    // dev-server host check (on by default since Vite 6) would answer such
    // requests with 403 "Blocked request". Allow forwarded preview hosts;
    // this affects ONLY the local dev server (never the production build).
    allowedHosts: true,
    proxy: {
      '/api': {
        target: BACKEND_URL,
        changeOrigin: true,
      },
    },
  },
});
