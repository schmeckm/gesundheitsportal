import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Build landet in ../dist, Express liefert es aus. Im Entwicklungsmodus läuft /api über den Server auf Port 3000.
export default defineConfig({
  plugins: [react()],
  build: { outDir: '../dist', emptyOutDir: true },
  server: { proxy: { '/api': 'http://localhost:3000', '/healthz': 'http://localhost:3000' } },
});
