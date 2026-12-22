import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { serviceWorker } from './pwa/plugin.mjs';

export default defineConfig({
  // A built copy finds its files next to it, so it can be hosted in any folder.
  base: './',
  plugins: [react(), tailwindcss(), serviceWorker()],
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
  server: {
    // The browser keeps the library under this exact address, so never start on another port.
    port: 5173,
    strictPort: true,
    open: false,
  },
});
