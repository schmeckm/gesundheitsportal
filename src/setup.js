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

const setupRow = () => db.prepare('SELECT completed_at FROM setup WHERE id = 1').get();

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

// Legt den ersten Admin nur an, solange noch kein Konto existiert. Spätere Starts ändern nichts.
export function initializeFirstUser() {
  db.exec('CREATE TABLE IF NOT EXISTS setup (id INTEGER PRIMARY KEY CHECK (id = 1), completed_at INTEGER)');
  const users = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (users > 0) {
    if (!setupRow()) markSetup(true);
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
    res.json({ pending: setupPending(), profile });
  });

  app.post('/api/setup/complete', json, (req, res) => {
    if (!ownerOnly(req, res)) return;
    if (!setupPending()) return res.status(409).json({ error: 'Die Einrichtung ist schon abgeschlossen.' });
    markSetup(true);
    try { fs.rmSync(firstStartFile(), { force: true }); } catch {}
    res.json({ pending: false });
  });
}
