// Angaben zur Datei für die Kostenschätzung. Die KI wird dafür nicht aufgerufen.
import { api, post } from './api.js';

export const mimeFromName = (name, type) => {
  if (['application/pdf', 'image/jpeg', 'image/png'].includes(type)) return type;
  const m = /\.(pdf|jpe?g|png)$/i.exec(String(name || ''));
  if (!m) return type || '';
  return m[1].toLowerCase() === 'pdf' ? 'application/pdf' : m[1].toLowerCase() === 'png' ? 'image/png' : 'image/jpeg';
};

async function pdfPages(file) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({
    data: await file.arrayBuffer(), wasmUrl: '/pdfjs/wasm/', iccUrl: '/pdfjs/iccs/', standardFontDataUrl: '/pdfjs/standard_fonts/', cMapUrl: '/pdfjs/cmaps/', cMapPacked: true,
  });
  try {
    return (await task.promise).numPages;
  } finally {
    await task.destroy();
  }
}

async function imageSize(file) {
  const bmp = await createImageBitmap(file);
  const size = { width: bmp.width, height: bmp.height };
  bmp.close();
  return size;
}

export async function fileFacts(file) {
  const mime = mimeFromName(file.name, file.type);
  const facts = { mime, size: file.size };
  try {
    if (mime === 'application/pdf') facts.pages = await pdfPages(file);
    else if (mime === 'image/jpeg' || mime === 'image/png') Object.assign(facts, await imageSize(file));
  } catch { /* dann schätzt der Server aus der Grösse */ }
  return facts;
}

export async function combinedFacts(files) {
  const parts = await Promise.all(files.map(fileFacts));
  return {
    mime: 'application/pdf',
    size: parts.reduce((n, f) => n + f.size, 0),
    pages: parts.reduce((n, f) => n + (f.pages || 1), 0),
  };
}

export const estimateFiles = (files) => post('/api/documents/estimate', { files });
export const estimateStored = (id) => api(`/api/documents/${id}/estimate`);
