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
    proxy: {
      '/api': {
        target: BACKEND_URL,
        changeOrigin: true,
      },
    },
  },
});
