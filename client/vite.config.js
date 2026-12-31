import { cpSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Hilfsdateien von pdf.js für Vorschaubilder: Schriften, Farbprofile und Decoder für gescannte PDFs (JBIG2, JPEG 2000).
// pdf.js lädt sie über feste Namen, deshalb unverändert nach dist/pdfjs.
const pdfjsFiles = {
  name: 'pdfjs-files',
  apply: 'build',
  closeBundle() {
    for (const dir of ['wasm', 'iccs', 'standard_fonts', 'cmaps']) cpSync(`node_modules/pdfjs-dist/${dir}`, `../dist/pdfjs/${dir}`, { recursive: true });
  },
};

// Build landet in ../dist, Express liefert es aus. Im Entwicklungsmodus läuft /api über den Server auf Port 3000.
export default defineConfig({
  plugins: [react(), pdfjsFiles],
  build: { outDir: '../dist', emptyOutDir: true },
  server: { proxy: { '/api': 'http://localhost:3000', '/healthz': 'http://localhost:3000' } },
});
