// Mehrere Originale (PDF, JPG, PNG) zu einem PDF zusammenfügen. Alles im Arbeitsspeicher, nichts landet unverschlüsselt auf der Platte.
import { PDFDocument, degrees } from '@cantoo/pdf-lib';

const A4 = [595.28, 841.89];
const MARGIN = 24;

// Handyfotos liegen oft gedreht in der Datei, die richtige Lage steht im EXIF-Feld 0x0112
export function jpegRotation(buf) {
  try {
    for (let p = 2; buf[p] === 0xff && buf[p + 1] !== 0xda; p += 2 + buf.readUInt16BE(p + 2)) {
      if (buf[p + 1] !== 0xe1 || buf.toString('latin1', p + 4, p + 10) !== 'Exif\0\0') continue;
      const tiff = p + 10;
      const le = buf.toString('latin1', tiff, tiff + 2) === 'II';
      const u16 = (o) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
      const ifd = tiff + (le ? buf.readUInt32LE(tiff + 4) : buf.readUInt32BE(tiff + 4));
      for (let i = 0; i < u16(ifd); i++) {
        const entry = ifd + 2 + i * 12;
        if (u16(entry) === 0x0112) return { 3: 180, 6: 90, 8: 270 }[u16(entry + 8)] || 0;
      }
    }
  } catch { /* beschädigtes EXIF: Bild so zeigen, wie es gespeichert ist */ }
  return 0;
}

async function addImage(out, buf, isJpeg) {
  const img = isJpeg ? await out.embedJpg(buf) : await out.embedPng(buf);
  const turn = isJpeg ? jpegRotation(buf) : 0; // im Uhrzeigersinn
  const sideways = turn === 90 || turn === 270;
  const [w, h] = sideways ? [img.height, img.width] : [img.width, img.height];
  const [pw, ph] = w > h ? [A4[1], A4[0]] : A4;
  const scale = Math.min((pw - 2 * MARGIN) / w, (ph - 2 * MARGIN) / h);
  const [dw, dh] = [w * scale, h * scale];
  const x = (pw - dw) / 2;
  const y = (ph - dh) / 2;
  // Gedreht wird um die linke untere Ecke, deshalb der Versatz
  const at = { 0: [x, y], 90: [x, y + dh], 180: [x + dw, y + dh], 270: [x + dw, y] }[turn];
  out.addPage([pw, ph]).drawImage(img, { x: at[0], y: at[1], width: img.width * scale, height: img.height * scale, rotate: degrees(-turn) });
}

async function addFile(out, buf) {
  if (buf[0] === 0xff && buf[1] === 0xd8) return addImage(out, buf, true);
  if (buf.readUInt32BE(0) === 0x89504e47) return addImage(out, buf, false);
  // Mit leerem Passwort öffnen auch PDFs, die nur gegen Ändern geschützt sind
  const src = await PDFDocument.load(buf, { password: '', updateMetadata: false });
  for (const page of await out.copyPages(src, src.getPageIndices())) out.addPage(page);
  return undefined;
}

// Hängt Originale an ein PDF an. docs: [{ id, read() }] in der gewünschten Reihenfolge. Zurück kommen die ids, die sich nicht einfügen liessen.
export async function addOriginals(out, docs) {
  const failed = [];
  for (const doc of docs) {
    try {
      await addFile(out, doc.read());
    } catch (err) {
      console.error(`Befund ${doc.id} nicht ins PDF übernommen: ${err.code || err.message}`);
      failed.push(doc.id);
    }
  }
  return failed;
}

export async function mergeOriginals(docs) {
  const out = await PDFDocument.create();
  out.setTitle('Befunde');
  const failed = await addOriginals(out, docs);
  return { pdf: failed.length ? null : Buffer.from(await out.save()), failed };
}
