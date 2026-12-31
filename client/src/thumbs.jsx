import React, { useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { api } from './api.js';

// Vorschaubilder zeichnet der Browser einmal aus dem Original. Der Server legt sie verschlüsselt ab, beim nächsten Mal kommen sie von dort.
const WIDTH = 240;
const HEIGHT = 300;
const failed = new Set();
let queue = Promise.resolve(); // nacheinander, damit grosse Scans den Speicher nicht füllen

function canvasFor(w, h) {
  const canvas = document.createElement('canvas');
  const scale = WIDTH / w;
  canvas.width = WIDTH;
  canvas.height = Math.max(1, Math.min(HEIGHT, Math.round(h * scale))); // lange Seiten: nur der obere Teil
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, ctx, scale };
}

async function drawImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const { canvas, ctx, scale } = canvasFor(img.naturalWidth, img.naturalHeight);
    ctx.drawImage(img, 0, 0, WIDTH, img.naturalHeight * scale);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function drawPdf(blob, nr) {
  // Erst bei Bedarf laden, die Bibliothek ist gross
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({
    data: await blob.arrayBuffer(), wasmUrl: '/pdfjs/wasm/', iccUrl: '/pdfjs/iccs/', standardFontDataUrl: '/pdfjs/standard_fonts/', cMapUrl: '/pdfjs/cmaps/', cMapPacked: true,
  });
  try {
    const page = await (await task.promise).getPage(nr || 1);
    const { width, height } = page.getViewport({ scale: 1 });
    const { canvas, scale } = canvasFor(width, height);
    await page.render({ canvas, viewport: page.getViewport({ scale }) }).promise;
    return canvas;
  } finally {
    await task.destroy();
  }
}

async function make(doc) {
  const blob = await api(`/api/documents/${doc.id}/file`, { blob: true });
  const canvas = await (doc.mime === 'application/pdf' ? drawPdf(blob, doc.page) : drawImage(blob));
  const jpeg = await new Promise((r) => { canvas.toBlob(r, 'image/jpeg', 0.75); });
  await api(`/api/documents/${doc.id}/thumb`, { method: 'PUT', body: jpeg, headers: { 'content-type': 'image/jpeg' } });
}

export function Vorschau({ doc }) {
  const ref = useRef(null);
  const [ready, setReady] = useState(!!doc.has_thumb);

  useEffect(() => {
    if (ready || doc.status === 'pending' || failed.has(doc.id)) return undefined;
    let gone = false;
    // Erst zeichnen, wenn die Zeile in die Nähe des Bildschirms kommt
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      seen.disconnect();
      queue = queue.then(async () => {
        if (gone) return;
        try {
          await make(doc);
          if (!gone) setReady(true);
        } catch (err) {
          failed.add(doc.id);
          console.warn(`Kein Vorschaubild für Befund ${doc.id}:`, err.message);
        }
      });
    }, { rootMargin: '200px' });
    seen.observe(ref.current);
    return () => { gone = true; seen.disconnect(); };
  }, [doc.id, doc.status, ready]);

  return (
    <span ref={ref} className="doc-thumb">
      {ready ? <img src={`/api/documents/${doc.id}/thumb`} alt="" loading="lazy" onError={() => { failed.add(doc.id); setReady(false); }} /> : <FileText size={26} aria-hidden="true" />}
    </span>
  );
}
