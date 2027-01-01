// Freigaben: Wer den Link hat, sieht die ausgewählten Abschnitte der Arzt-Zusammenfassung, sonst nichts.
// Nur lesend, befristet, jederzeit widerrufbar. In der Datenbank steht nur der Hash des Schlüssels.
import express from 'express';
import crypto from 'node:crypto';
import { db, account, asPerson } from './db.js';

export const SECTIONS = ['fragen', 'historie', 'medikamente', 'auffaellig', 'labor', 'schilddruese', 'zeitachse', 'checkin'];
export const MAX_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// Abgewähltes verlässt den Server nicht, auch nicht über Zeitachse und Auffälligkeiten. Gleiche Regeln wie auf der Druckseite.
export function limitTo(c, sections) {
  const on = (s) => sections.includes(s);
  const types = { checkin: 'checkin', medikament: 'medikamente', historie: 'historie' };
  return {
    erstellt: c.erstellt,
    tag: c.tag,
    fragen: on('fragen') ? c.fragen : [],
    historie: on('historie') ? c.historie : [],
    medikamente: on('medikamente') ? c.medikamente : [],
    berichtsmedikamente: on('medikamente') ? c.berichtsmedikamente : [],
    ausreisser: on('auffaellig') ? c.ausreisser.filter((a) => a.typ !== 'Check-in' || on('checkin')) : [],
    laborwerte: on('labor') ? c.laborwerte : [],
    labor_ohne_datum: on('labor') ? c.labor_ohne_datum : 0,
    labor_ohne_zahl: on('labor') ? c.labor_ohne_zahl : [],
    schilddruese: on('schilddruese') ? c.schilddruese : { tage: [], bereich: c.schilddruese.bereich },
    zeitachse: on('zeitachse') ? c.zeitachse.filter((e) => !types[e.typ] || on(types[e.typ])) : [],
  };
}

const list = () => db.prepare('SELECT id, label, sections, created_at, expires_at, revoked_at, last_used_at, uses FROM shares ORDER BY id DESC LIMIT 50').all()
  .map((s) => ({ ...s, sections: JSON.parse(s.sections), active: !s.revoked_at && s.expires_at > Date.now() }));
const log = (field, label) => db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('share', ?, ?, 'manuell', person())").run(`Freigabe für ${label}`, field);

// Einziger Weg ohne Anmeldung: GET /api/share mit dem Schlüssel im Kopf der Anfrage, damit er in keinem Protokoll steht.
// Muss vor der Sitzungsprüfung stehen.
export function publicShare(app, chronology) {
  app.get('/api/share', (req, res) => {
    res.set('cache-control', 'private, no-store');
    const token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization || '')?.[1];
    // Suche über alle Personen, deshalb main.shares
    const s = token && db.prepare(`
      SELECT s.id, s.person_id, s.sections, s.expires_at, COALESCE(u.username, p.name) AS username
      FROM main.shares s JOIN persons p ON p.id = s.person_id LEFT JOIN users u ON u.person_id = s.person_id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?`).get(sha256(token), Date.now());
    if (!s) return res.status(404).json({ error: 'Diese Freigabe gibt es nicht, sie ist abgelaufen oder wurde widerrufen.' });
    db.prepare('UPDATE main.shares SET uses = uses + 1, last_used_at = ? WHERE id = ?').run(Date.now(), s.id);
    const sections = JSON.parse(s.sections);
    res.json({ ...limitTo(asPerson(s.person_id, chronology), sections), freigabe: { von: s.username, bis: s.expires_at, sections } });
  });
}

export const sharesRouter = express.Router();
const json = express.json({ limit: '5kb' });

sharesRouter.get('/shares', (req, res) => res.json(list()));

sharesRouter.post('/shares', json, (req, res) => {
  // Ein Link gilt weiter, auch wenn die Person das Mitführen ihrer Akte beendet. Deshalb erstellt ihn nur sie selbst.
  if (req.person !== account().id && db.prepare('SELECT 1 FROM users WHERE person_id = ?').get(req.person)) {
    return res.status(403).json({ error: 'Einen Link erstellt nur die Person selbst in ihrem Konto. Du kannst die Zusammenfassung ausdrucken oder als PDF an die Praxis senden.' });
  }
  const label = String(req.body?.label || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const days = req.body?.days;
  const chosen = Array.isArray(req.body?.sections) ? req.body.sections : [];
  const sections = SECTIONS.filter((s) => chosen.includes(s));
  if (!label) return res.status(400).json({ error: 'Bitte eintragen, für wen die Freigabe ist.' });
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) return res.status(400).json({ error: `Eine Freigabe gilt 1 bis ${MAX_DAYS} Tage.` });
  if (!sections.some((s) => s !== 'checkin')) return res.status(400).json({ error: 'Bitte mindestens einen Abschnitt auswählen.' });
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.transaction(() => {
    db.prepare('INSERT INTO main.shares (label, token_hash, sections, created_at, expires_at, person_id) VALUES (?, ?, ?, ?, ?, person())').run(label, sha256(token), JSON.stringify(sections), now, now + days * DAY);
    log('Freigabe erstellt', label);
  })();
  res.json({ token, shares: list() });
});

sharesRouter.post('/shares/:id/revoke', (req, res) => {
  const s = list().find((x) => String(x.id) === req.params.id);
  if (!s) return res.status(404).json({ error: 'Freigabe nicht gefunden' });
  if (s.active) {
    db.transaction(() => {
      db.prepare('UPDATE main.shares SET revoked_at = ? WHERE person_id = person() AND id = ?').run(Date.now(), s.id);
      log('Freigabe widerrufen', s.label);
    })();
  }
  res.json({ shares: list() });
});
