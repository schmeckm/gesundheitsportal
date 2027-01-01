// Erster Start: Admin anlegen, Passwortwechsel verlangen, danach der Einrichtungsassistent.
// Bestehende Installationen mit Konten bleiben unverändert und sehen den Assistenten nicht.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import express from 'express';
import { db, OWNER } from './db.js';
import { startPassword } from './accounts.js';

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const NAME = /^[\p{L}\p{N}][\p{L}\p{N}._@-]{1,39}$/u;
const dataDir = () => path.dirname(process.env.DB_PATH || './data/health.db');
const firstStartFile = () => path.join(dataDir(), 'first-start.txt');

const randomName = () => `admin-${Array.from({ length: 6 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('')}`;

const setupRow = () => db.prepare('SELECT completed_at, step FROM setup WHERE id = 1').get();

export const setupPending = () => {
  const row = setupRow();
  return !!row && !row.completed_at;
};

function markSetup(completed) {
  db.prepare('INSERT INTO setup (id, completed_at) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET completed_at = COALESCE(setup.completed_at, excluded.completed_at)')
    .run(completed ? Date.now() : null);
}

function writeFirstStart(username, password) {
  const file = firstStartFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `Benutzername: ${username}\nStartpasswort: ${password}\nNach dem ersten Anmelden ein eigenes Passwort setzen und diese Datei löschen.\n`, { mode: 0o600 });
  try { fs.chmodSync(file, 0o600); } catch {}
  console.log('Erste Zugangsdaten liegen in first-start.txt neben der Datenbank. Die Datei nach dem ersten Anmelden löschen.');
}

// Notausgang, wenn das erste Konto sein Passwort vergessen hat: APP_PASSWORD_RESET setzen und neu starten. Das kann nur, wer ohnehin Zugang zur Installation hat.
// Jeder Wert wirkt einmal. Bleibt er stehen, gilt nach dem nächsten Start trotzdem das eigene neue Passwort.
function resetPassword() {
  const password = process.env.APP_PASSWORD_RESET || '';
  if (!password) return;
  const used = db.prepare('SELECT reset_hash FROM setup WHERE id = 1').get()?.reset_hash;
  if (used && bcrypt.compareSync(password, used)) return;
  const hash = bcrypt.hashSync(password, 12);
  db.transaction(() => {
    db.prepare('DELETE FROM sessions WHERE username = (SELECT username FROM users WHERE person_id = ?)').run(OWNER);
    db.prepare('UPDATE users SET pass_hash = ?, must_change = 1 WHERE person_id = ?').run(hash, OWNER);
    db.prepare('UPDATE setup SET reset_hash = ? WHERE id = 1').run(hash);
  })();
  console.log('Das Passwort des ersten Kontos ist zurückgesetzt. APP_PASSWORD_RESET jetzt wieder entfernen.');
}

// Legt den ersten Admin nur an, solange noch kein Konto existiert. Spätere Starts ändern nichts.
export function initializeFirstUser() {
  db.exec('CREATE TABLE IF NOT EXISTS setup (id INTEGER PRIMARY KEY CHECK (id = 1), completed_at INTEGER)');
  const users = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (users > 0) {
    if (!setupRow()) markSetup(true);
    resetPassword();
    return;
  }

  const generate = process.env.APP_SETUP === 'generate';
  let username = String(process.env.APP_USER || '').trim();
  let password = String(process.env.APP_PASSWORD || '');
  let generated = false;
  if (generate && !username) username = randomName();
  if (generate && !password) {
    password = startPassword();
    generated = true;
  }
  if (!username || !password || !NAME.test(username)) return;

  db.prepare('INSERT INTO users (username, pass_hash, person_id, must_change) VALUES (?, ?, ?, 1)')
    .run(username, bcrypt.hashSync(password, 12), OWNER);
  markSetup(false);
  if (generated) writeFirstStart(username, password);
}

export function setupRoutes(app) {
  const json = express.json({ limit: '2kb' });
  const ownerOnly = (req, res) => {
    if (req.account !== OWNER) {
      res.status(403).json({ error: 'Die Einrichtung macht nur, wer das Portal zuerst angelegt hat.' });
      return false;
    }
    return true;
  };

  app.get('/api/setup', (req, res) => {
    if (req.account !== OWNER) return res.json({ pending: false });
    const profile = Object.fromEntries(db.prepare('SELECT key, value FROM profile').all().map((r) => [r.key, r.value]));
    res.json({ pending: setupPending(), step: setupRow()?.step || 1, username: req.user, profile });
  });

  // Nach einer Unterbrechung geht es beim selben Schritt weiter
  app.post('/api/setup/step', json, (req, res) => {
    if (!ownerOnly(req, res)) return;
    const step = Number(req.body?.step);
    if (!setupPending() || !Number.isInteger(step) || step < 1 || step > 8) return res.status(409).json({ error: 'Die Einrichtung ist schon abgeschlossen.' });
    db.prepare('UPDATE setup SET step = ? WHERE id = 1').run(step);
    res.json({ step });
  });

  // Der vorgegebene Name lässt sich bei der Einrichtung durch einen eigenen ersetzen
  app.post('/api/setup/username', json, (req, res) => {
    if (!ownerOnly(req, res)) return;
    if (!setupPending()) return res.status(409).json({ error: 'Die Einrichtung ist schon abgeschlossen.' });
    const name = String(req.body?.username || '').trim().normalize('NFC');
    if (!NAME.test(name)) return res.status(400).json({ error: 'Der Benutzername braucht 2 bis 40 Zeichen: Buchstaben, Ziffern, Punkt, Strich oder @, keine Leerzeichen.' });
    if (db.prepare('SELECT username FROM users WHERE person_id != ?').all(OWNER).some((u) => u.username.toLowerCase() === name.toLowerCase())) return res.status(409).json({ error: 'Diesen Benutzernamen gibt es schon.' });
    db.transaction(() => {
      db.prepare('UPDATE sessions SET username = ? WHERE username = ?').run(name, req.user);
      db.prepare('UPDATE users SET username = ? WHERE person_id = ?').run(name, OWNER);
    })();
    res.json({ username: name });
  });

  app.post('/api/setup/complete', json, (req, res) => {
    if (!ownerOnly(req, res)) return;
    if (!setupPending()) return res.status(409).json({ error: 'Die Einrichtung ist schon abgeschlossen.' });
    markSetup(true);
    try { fs.rmSync(firstStartFile(), { force: true }); } catch {}
    res.json({ pending: false });
  });
}
