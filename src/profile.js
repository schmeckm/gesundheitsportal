// Profil: Grösse, Geburtsdatum, Geschlecht, Blutgruppe und Profilbild. Nichts davon geht an die Anthropic-API.
import express from 'express';
import { db } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { isDay } from './trends.js';

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });

// Jedes Feld: prüfen und als Text für die Datenbank liefern, sonst null. Leer löscht den Eintrag.
const oneOf = (list) => (v) => (list.includes(v) ? v : null);
const FIELDS = {
  height_cm: { error: 'Größe bitte zwischen 100 und 230 cm angeben', clean: (v) => (Number(v) >= 100 && Number(v) <= 230 ? String(Number(v)) : null) },
  birth_date: { error: 'Bitte ein gültiges Geburtsdatum angeben', clean: (v) => (typeof v === 'string' && isDay(v) && v >= '1900-01-01' && v <= today() ? v : null) },
  sex: { error: 'Bitte ein Geschlecht aus der Liste wählen', clean: oneOf(['weiblich', 'männlich', 'divers']) },
  blood_type: { error: 'Bitte eine Blutgruppe aus der Liste wählen', clean: oneOf(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', '0+', '0-']) },
};

const stored = () => Object.fromEntries(db.prepare('SELECT key, value FROM profile').all().map((r) => [r.key, r.value]));

// Angaben aus dem Apple-Export, die gültig sind und vom Profil abweichen. Gespeichert wird erst, was die Person bestätigt.
export function suggestProfile(found) {
  const now = stored();
  return Object.entries(FIELDS).flatMap(([key, { clean }]) => {
    const value = found[key] === undefined ? null : clean(found[key]);
    return value === null || value === now[key] ? [] : [{ key, value, current: now[key] ?? null }];
  });
}

export const profileRouter = express.Router();

profileRouter.get('/profile', (req, res) => res.json(stored()));

// Nur was mitgeschickt wird, ändert sich
profileRouter.put('/profile', express.json({ limit: '2kb' }), (req, res) => {
  const given = Object.keys(FIELDS).filter((key) => req.body?.[key] !== undefined);
  if (!given.length) return res.status(400).json({ error: 'Keine Angaben' });
  const values = given.map((key) => [key, req.body[key] === '' ? '' : FIELDS[key].clean(req.body[key])]);
  const bad = values.find(([, v]) => v === null);
  if (bad) return res.status(400).json({ error: FIELDS[bad[0]].error });
  const set = db.prepare('INSERT INTO main.profile (key, value, person_id) VALUES (?, ?, person()) ON CONFLICT(person_id, key) DO UPDATE SET value = excluded.value');
  const remove = db.prepare('DELETE FROM main.profile WHERE person_id = person() AND key = ?');
  db.transaction(() => { for (const [key, v] of values) { if (v) set.run(key, v); else remove.run(key); } })();
  res.json({ ok: true });
});

// ---- Profilbild: Der Browser schneidet es zu und verkleinert es, hier liegt es verschlüsselt ----
profileRouter.get('/profile/photo', (req, res) => {
  const row = db.prepare('SELECT image FROM photos').get();
  if (!row) return res.status(204).end();
  let image;
  try {
    image = decrypt(row.image);
  } catch {
    return res.status(500).json({ error: 'Das Profilbild ist nicht lesbar.' });
  }
  res.type('image/jpeg').send(image);
});

profileRouter.put('/profile/photo', express.raw({ type: 'image/jpeg', limit: '300kb' }), (req, res) => {
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf[0] !== 0xff || buf[1] !== 0xd8) return res.status(400).json({ error: 'Kein JPEG' });
  db.prepare('INSERT INTO main.photos (image, person_id) VALUES (?, person()) ON CONFLICT(person_id) DO UPDATE SET image = excluded.image').run(encrypt(buf));
  res.json({ ok: true });
});

profileRouter.delete('/profile/photo', (req, res) => {
  db.prepare('DELETE FROM main.photos WHERE person_id = person()').run();
  res.json({ ok: true });
});
