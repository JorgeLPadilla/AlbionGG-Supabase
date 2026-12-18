import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5174,
    // La API del killboard de Albion no permite llamadas desde el navegador (sin CORS):
    // en desarrollo pasa por este proxy de Vite.
    proxy: {
      '/albion-api/americas': {
        target: 'https://gameinfo.albiononline.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/albion-api\/americas/, '/api/gameinfo'),
      },
      '/albion-api/europe': {
        target: 'https://gameinfo-ams.albiononline.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/albion-api\/europe/, '/api/gameinfo'),
      },
      '/albion-api/asia': {
        target: 'https://gameinfo-sgp.albiononline.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/albion-api\/asia/, '/api/gameinfo'),
      },
    },
  },
});
