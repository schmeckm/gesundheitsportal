// Mehrere Fotos als Seiten eines Befunds: Reihenfolge und Grösse vor dem Hochladen
const byName = new Intl.Collator('de', { numeric: true });
export const sortPages = (files) => [...files].sort((a, b) => byName.compare(a.name, b.name));

export function movePage(files, i, step) {
  const out = [...files];
  const [f] = out.splice(i, 1);
  out.splice(i + step, 0, f);
  return out;
}

export const total = (files) => files.reduce((n, f) => n + f.size, 0);
export const MAX_PAGES_BYTES = 22 * 1024 * 1024; // wie im Server
const EDGE = 2600; // so bleibt auch kleine Schrift lesbar

// Verkleinert Fotos nur, wenn alle zusammen zu gross wären. PDFs bleiben, wie sie sind.
export async function fitPages(files) {
  if (total(files) <= MAX_PAGES_BYTES) return files;
  const out = [];
  for (const f of files) out.push(f.type.startsWith('image/') && f.size > 1024 * 1024 ? await shrink(f) : f);
  return out;
}

async function shrink(file) {
  const bmp = await createImageBitmap(file); // berücksichtigt die Drehung aus der Kamera
  const scale = Math.min(1, EDGE / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'white'; // durchsichtige PNG würden sonst schwarz
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.85));
  return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.[^.]*$/, '.jpg'), { type: 'image/jpeg' }) : file;
}
