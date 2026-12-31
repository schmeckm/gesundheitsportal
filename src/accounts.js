// Konten: Die erste Person (OWNER) legt weitere an, setzt Passwörter zurück und löscht Konten.
// Die Daten der anderen sieht auch sie im Portal nicht.
import express from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { db, OWNER } from './db.js';

const NAME = /^[\p{L}\p{N}][\p{L}\p{N}._@-]{1,39}$/u;

// Startpasswort zum Weitergeben, ohne verwechselbare Zeichen (rund 80 Bit). Beim ersten Anmelden muss ein eigenes gesetzt werden.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const startPassword = () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('')).join('-');

const list = () => db.prepare('SELECT person_id AS id, username, must_change FROM users ORDER BY person_id').all()
  .map((u) => ({ ...u, must_change: !!u.must_change, owner: u.id === OWNER }));
const log = (field, name) => db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('user', ?, ?, 'manuell', person())").run(name, field);

// confirmPassword(req, res): prüft das eigene Passwort aus der Anfrage, antwortet bei einem Fehler selbst und liefert dann false
export function accountRoutes(app, confirmPassword) {
  const json = express.json({ limit: '1kb' });
  app.use('/api/accounts', (req, res, next) => {
    if (req.person !== OWNER) return res.status(403).json({ error: 'Konten verwaltet nur, wer das Portal eingerichtet hat.' });
    next();
  });
  // Das eigene Konto lässt sich hier weder zurücksetzen noch löschen
  const other = (req, res) => {
    const user = db.prepare('SELECT person_id, username FROM users WHERE person_id = ? AND person_id != ?').get(req.params.id, OWNER);
    if (!user) res.status(404).json({ error: 'Konto nicht gefunden' });
    return user;
  };

  app.get('/api/accounts', (req, res) => res.json(list()));

  app.post('/api/accounts', json, (req, res) => {
    const username = String(req.body?.username || '').trim().normalize('NFC');
    if (!NAME.test(username)) return res.status(400).json({ error: 'Der Benutzername braucht 2 bis 40 Zeichen: Buchstaben, Ziffern, Punkt, Strich oder @, keine Leerzeichen.' });
    if (list().some((u) => u.username.toLowerCase() === username.toLowerCase())) return res.status(409).json({ error: 'Diesen Benutzernamen gibt es schon.' });
    const password = startPassword();
    const hash = bcrypt.hashSync(password, 12);
    db.transaction(() => {
      const id = db.prepare('INSERT INTO persons DEFAULT VALUES').run().lastInsertRowid;
      db.prepare('INSERT INTO users (username, pass_hash, person_id, must_change) VALUES (?, ?, ?, 1)').run(username, hash, id);
      log('Konto angelegt', username);
    })();
    res.json({ username, password, accounts: list() });
  });

  app.post('/api/accounts/:id/reset', json, (req, res) => {
    const user = other(req, res);
    if (!user || !confirmPassword(req, res)) return;
    const password = startPassword();
    const hash = bcrypt.hashSync(password, 12);
    db.transaction(() => {
      db.prepare('UPDATE users SET pass_hash = ?, must_change = 1 WHERE person_id = ?').run(hash, user.person_id);
      db.prepare('DELETE FROM sessions WHERE username = ?').run(user.username);
      db.prepare('DELETE FROM main.passkeys WHERE person_id = ?').run(user.person_id); // sonst bliebe ein alter Zugang offen
      log('Passwort zurückgesetzt', user.username);
    })();
    res.json({ username: user.username, password, accounts: list() });
  });

  // Löscht das Konto mit allen Daten und Scans. Die Zeilen in den Datentabellen verschwinden über ON DELETE CASCADE.
  app.post('/api/accounts/:id/delete', json, (req, res) => {
    const user = other(req, res);
    if (!user || !confirmPassword(req, res)) return;
    const files = db.prepare("SELECT stored_path FROM main.documents WHERE person_id = ? AND stored_path != ''").all(user.person_id);
    db.transaction(() => {
      db.prepare('DELETE FROM sessions WHERE username = ?').run(user.username);
      db.prepare('DELETE FROM persons WHERE id = ?').run(user.person_id);
      log('Konto gelöscht', user.username);
    })();
    let left = 0;
    for (const f of files) {
      try { fs.rmSync(f.stored_path, { force: true }); } catch (err) { left++; console.error('Scan nicht gelöscht:', err.code || err.message); }
    }
    res.json({ accounts: list(), left });
  });
}
