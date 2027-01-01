// Eigene Daten und Geräte: alles herunterladen, das Konto löschen, angemeldete Geräte ansehen und abmelden.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { db, OWNER, PERSONAL, account } from './db.js';
import { decrypt } from './crypto.js';
import { onlyCarerOf } from './family.js';
import { removeScans, scansOf } from './scans.js';
import { requestWipe, restart } from './restart.js';
import { zipWriter } from './zip.js';

// Zugangsdaten gehören nicht in die Auskunft, sie wären dort nur ein Risiko
const SKIP = ['gmail_account', 'photos'];
const HIDE = new Set(['token_hash', 'public_key', 'credential_id', 'counter', 'stored_path', 'fingerprint', 'thumb', 'person_id']);

// «Safari auf iPhone», mehr wird vom Browser nicht gespeichert
export function deviceLabel(agent = '') {
  const os = [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Macintosh/, 'Mac'], [/Linux/, 'Linux']].find(([r]) => r.test(agent))?.[1];
  const browser = [[/Edg/, 'Edge'], [/Firefox|FxiOS/, 'Firefox'], [/OPR/, 'Opera'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']].find(([r]) => r.test(agent))?.[1];
  return [browser, os].filter(Boolean).join(' auf ') || 'Unbekanntes Gerät';
}

const sessions = (req) => db.prepare('SELECT token_hash, created_at, seen_at, label, expires_at FROM sessions WHERE username = ? AND expires_at > ? ORDER BY COALESCE(seen_at, created_at, 0) DESC').all(req.user, Date.now())
  .map((s) => ({ id: s.token_hash.slice(0, 16), label: s.label || 'Unbekanntes Gerät', since: s.created_at, seen: s.seen_at, current: s.token_hash === req.session }));

const plain = (row) => Object.fromEntries(Object.entries(row).filter(([k, v]) => !HIDE.has(k) && !Buffer.isBuffer(v)));
const safe = (s) => String(s || 'Datei').replace(/[\\/:*?"<>|\p{Cc}]+/gu, '_').slice(0, 120);

export function myDataRoutes(app, confirmPassword) {
  const json = express.json({ limit: '1kb' });

  app.get('/api/sessions', (req, res) => res.json(sessions(req)));
  app.post('/api/sessions/others', json, (req, res) => {
    db.prepare('DELETE FROM sessions WHERE username = ? AND token_hash != ?').run(req.user, req.session);
    res.json(sessions(req));
  });
  app.post('/api/sessions/:id/delete', json, (req, res) => {
    if (!/^[0-9a-f]{16}$/.test(req.params.id)) return res.status(404).json({ error: 'Gerät nicht gefunden' });
    db.prepare('DELETE FROM sessions WHERE username = ? AND substr(token_hash, 1, 16) = ?').run(req.user, req.params.id);
    res.json(sessions(req));
  });

  // Alle Daten des eigenen Kontos: Tabellen als JSON, Befunde und Bilder im Original. Nichts daran ist verschlüsselt.
  app.post('/api/my-data/export', json, async (req, res) => {
    if (!confirmPassword(req, res)) return;
    // Alles vor dem ersten await lesen, danach könnte sich der Stand ändern
    const tables = PERSONAL.filter((t) => !SKIP.includes(t)).map((t) => [t, JSON.stringify(db.prepare(`SELECT * FROM ${t}`).all().map(plain), null, 1)]);
    const docs = db.prepare("SELECT id, filename, stored_path FROM documents WHERE stored_path != ''").all();
    const photo = db.prepare('SELECT image FROM photos').get()?.image;
    db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('user', 'Alle Daten', 'heruntergeladen', 'manuell', person())").run();
    res.set({ 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="meine-gesundheitsdaten.zip"' });
    try {
      const zip = zipWriter(res);
      const unread = [];
      for (const [name, text] of tables) await zip.add(`daten/${name}.json`, Buffer.from(text));
      if (photo) await zip.add('profilbild.jpg', decrypt(photo));
      for (const d of docs) {
        let file;
        try { file = decrypt(fs.readFileSync(d.stored_path)); } catch { unread.push(d.filename); continue; }
        await zip.add(`befunde/${d.id}-${safe(d.filename)}`, file);
      }
      await zip.add('LIESMICH.txt', Buffer.from([
        `Alle Daten von ${account().username} aus dem Gesundheitsportal, ${new Date().toLocaleString('de-CH')}.`, '',
        'Diese Datei ist nicht verschlüsselt. Bewahre sie sicher auf.', '',
        'daten/    jede Tabelle als JSON-Datei, lesbar mit jedem Texteditor',
        'befunde/  deine hochgeladenen Dateien im Original',
        ...(unread.length ? ['', `Nicht lesbar waren: ${unread.join(', ')}`] : []),
        '', 'Zum Umziehen oder Wiederherstellen ist diese Datei nicht gedacht, dafür gibt es das Backup.',
      ].join('\r\n')));
      await zip.end();
    } catch (err) {
      console.error('Datenexport abgebrochen:', err.code || err.message);
      res.destroy();
    }
  });

  // Das eigene Konto mit allem, was dazugehört. Beim ersten Konto ist das die ganze Installation.
  app.post('/api/my-data/delete', json, (req, res) => {
    if (req.body?.confirm !== 'LÖSCHEN') return res.status(400).json({ error: 'Bitte zur Bestätigung LÖSCHEN eintippen.' });
    if (req.account === OWNER) {
      const others = db.prepare('SELECT COUNT(*) AS n FROM users WHERE person_id != ?').get(OWNER).n;
      if (others) return res.status(409).json({ error: `Auf diesem Portal ${others === 1 ? 'gibt es noch ein weiteres Konto' : `gibt es noch ${others} weitere Konten`}. Lösche sie zuerst unter «Verwaltung». Mit dem ersten Konto verschwindet das ganze Portal.` });
      if (!confirmPassword(req, res)) return;
      requestWipe();
      res.clearCookie('gp_session', { path: '/' });
      return res.json({ wiped: true, restarts: restart() });
    }
    const alone = onlyCarerOf(req.account);
    if (alone) return res.status(409).json({ error: `Du führst ${alone === 1 ? 'eine Akte' : `${alone} Akten`} ohne eigenes Konto allein. Lösche sie zuerst unter «Familie», oder lass dort jemanden mitführen.` });
    if (!confirmPassword(req, res)) return;
    const files = scansOf(req.account);
    db.transaction(() => {
      db.prepare('DELETE FROM sessions WHERE username = ?').run(req.user);
      db.prepare('DELETE FROM persons WHERE id = ?').run(req.account);
      db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('user', ?, 'Konto selbst gelöscht', 'manuell', ?)").run(req.user, OWNER);
    })();
    res.clearCookie('gp_session', { path: '/' });
    res.json({ deleted: true, left: removeScans(files) });
  });
}
