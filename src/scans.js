// Scans einer ganzen Akte entfernen, wenn sie mit ihrem Konto oder in der Familie gelöscht wird
import fs from 'node:fs';
import { db } from './db.js';

// Vor dem Löschen der Zeilen aufrufen, danach sind die Pfade weg
export const scansOf = (person) => db.prepare("SELECT stored_path FROM main.documents WHERE person_id = ? AND stored_path != ''").all(person).map((d) => d.stored_path);

// Liefert, wie viele sich nicht löschen liessen
export function removeScans(files) {
  let left = 0;
  for (const f of files) {
    try { fs.rmSync(f, { force: true }); } catch (err) { left++; console.error('Scan nicht gelöscht:', err.code || err.message); }
  }
  return left;
}
