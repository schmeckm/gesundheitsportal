import React, { useEffect, useRef, useState } from 'react';

// PDF im Dialog zeichnen. Ein Rahmen mit Blob-Adresse bleibt leer, weil die Sicherheitsregel nur eigene Adressen in Rahmen erlaubt.
export function PdfPreview({ blob, title }) {
  const box = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let gone = false;
    const host = box.current;
    if (host) host.replaceChildren();
    setError('');
    setBusy(true);
    (async () => {
      const [pdfjs, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.min.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]);
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const task = pdfjs.getDocument({
        data: await blob.arrayBuffer(), wasmUrl: '/pdfjs/wasm/', iccUrl: '/pdfjs/iccs/', standardFontDataUrl: '/pdfjs/standard_fonts/', cMapUrl: '/pdfjs/cmaps/', cMapPacked: true,
      });
      try {
        const doc = await task.promise;
        for (let n = 1; n <= doc.numPages; n++) {
          if (gone) return;
          const page = await doc.getPage(n);
          const viewport = page.getViewport({ scale: 1.35 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          canvas.setAttribute('aria-label', `${title}, Seite ${n}`);
          await page.render({ canvas, viewport }).promise;
          if (!gone) host?.append(canvas);
        }
      } finally {
        await task.destroy();
      }
    })().then(() => { if (!gone) setBusy(false); }).catch(() => {
      if (!gone) {
        setBusy(false);
        setError('Die Vorschau liess sich nicht zeichnen. Öffne die Datei in einem neuen Tab.');
      }
    });
    return () => { gone = true; };
  }, [blob, title]);

  return (
    <div className="gmail-preview-pdf" role="region" aria-label={title}>
      {busy && <p className="muted small">Zeichne die Vorschau …</p>}
      {error && <p className="alert" role="alert">{error}</p>}
      <div ref={box} />
    </div>
  );
}
