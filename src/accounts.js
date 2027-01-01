// Verwaltung: Admins legen Konten an, setzen Passwörter zurück und löschen Konten. Akten sehen sie dadurch nicht.
// Die erste Person (OWNER) ist immer Admin, bestimmt als Einzige weitere und lässt sich nicht löschen.
import express from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { db, OWNER, account, asPerson } from './db.js';
import { costsByAccount } from './ai-costs.js';
import { operations } from './operations.js';
import { backupView } from './backup-status.js';
import { onlyCarerOf } from './family.js';
import { removeScans, scansOf } from './scans.js';

const NAME = /^[\p{L}\p{N}][\p{L}\p{N}._@-]{1,39}$/u;

// Startpasswort zum Weitergeben, ohne verwechselbare Zeichen (rund 80 Bit). Beim ersten Anmelden muss ein eigenes gesetzt werden.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const startPassword = () => Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('')).join('-');

const list = () => db.prepare('SELECT person_id AS id, username, must_change, admin, last_login_at FROM users ORDER BY person_id').all()
  .map((u) => ({ ...u, must_change: !!u.must_change, owner: u.id === OWNER, admin: u.id === OWNER || !!u.admin }));
const log = (field, name) => db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('user', ?, ?, 'manuell', person())").run(name, field);
// Auch im Konto, das es betrifft, damit die Person es unter «Änderungen» sieht
const logFor = (user, field) => { log(field, user.username); asPerson(user.person_id, () => log(field, user.username)); };

// confirmPassword(req, res): prüft das eigene Passwort aus der Anfrage, antwortet bei einem Fehler selbst und liefert dann false
export function accountRoutes(app, confirmPassword) {
  const json = express.json({ limit: '1kb' });
  app.use(['/api/accounts', '/api/admin'], (req, res, next) => {
    if (!account().admin) return res.status(403).json({ error: 'Die Verwaltung ist nur für Admins.' });
    next();
  });
  // Das eigene Konto lässt sich hier weder zurücksetzen noch löschen
  const other = (req, res) => {
    const user = db.prepare('SELECT person_id, username, admin FROM users WHERE person_id = ? AND person_id != ?').get(req.params.id, req.account);
    if (!user) res.status(404).json({ error: 'Konto nicht gefunden' });
    return user;
  };

  app.get('/api/accounts', (req, res) => res.json(list()));

  // Alles für die Seite «Verwaltung». Keine Inhalte und keine Namen aus Akten.
  app.get('/api/admin', (req, res) => {
    res.set('Cache-Control', 'no-store').json({ accounts: list(), costs: costsByAccount(), backup: backupView(), operations: operations(db) });
  });

  app.get('/api/admin/backup', (req, res) => res.json(backupView()));

  app.post('/api/accounts/:id/admin', json, (req, res) => {
    if (req.account !== OWNER) return res.status(403).json({ error: 'Admins bestimmt nur, wer das Portal eingerichtet hat.' });
    const user = other(req, res);
    if (!user) return;
    if (typeof req.body?.admin !== 'boolean') return res.status(400).json({ error: 'Ungültige Anfrage' });
    if (!confirmPassword(req, res)) return;
    db.transaction(() => {
      db.prepare('UPDATE users SET admin = ? WHERE person_id = ?').run(req.body.admin ? 1 : 0, user.person_id);
      logFor(user, req.body.admin ? 'Admin-Rechte erhalten' : 'Admin-Rechte entzogen');
    })();
    res.json({ accounts: list() });
  });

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
      db.prepare('DELETE FROM password_resets WHERE username = ?').run(user.username);
      logFor(user, 'Passwort zurückgesetzt');
    })();
    res.json({ username: user.username, password, accounts: list() });
  });

  // Löscht das Konto mit allen Daten und Scans. Die Zeilen in den Datentabellen verschwinden über ON DELETE CASCADE.
  app.post('/api/accounts/:id/delete', json, (req, res) => {
    const user = other(req, res);
    if (!user) return;
    if (user.person_id === OWNER) return res.status(403).json({ error: 'Das erste Konto lässt sich nicht löschen.' });
    if (user.admin && req.account !== OWNER) return res.status(403).json({ error: 'Ein Admin-Konto löscht nur, wer das Portal eingerichtet hat.' });
    const alone = onlyCarerOf(user.person_id);
    if (alone) return res.status(409).json({ error: `Dieses Konto führt ${alone === 1 ? 'eine Akte' : `${alone} Akten`} ohne eigenes Konto allein. Dort muss zuerst jemand mitführen, sonst käme niemand mehr daran.` });
    if (!confirmPassword(req, res)) return;
    const files = scansOf(user.person_id);
    db.transaction(() => {
      db.prepare('DELETE FROM sessions WHERE username = ?').run(user.username);
      db.prepare('DELETE FROM password_resets WHERE username = ?').run(user.username);
      db.prepare('DELETE FROM persons WHERE id = ?').run(user.person_id);
      log('Konto gelöscht', user.username);
    })();
    res.json({ accounts: list(), left: removeScans(files) });
  });
}
