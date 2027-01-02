// Handy verbinden: ein angemeldetes Konto erzeugt einen kurzen Code. Die App tauscht ihn gegen eine Sitzung.
// Der Code steht nur im Fragment der Adresse und gilt zwei Minuten.
import crypto from 'node:crypto';
import express from 'express';
import { db } from './db.js';

const TTL = 2 * 60 * 1000;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function pairClaimRoute(app, startSession) {
  db.exec(`CREATE TABLE IF NOT EXISTS pair_codes (
    token_hash TEXT PRIMARY KEY,
    person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  )`);
  const json = express.json({ limit: '1kb' });

  app.post('/api/pair/claim', json, (req, res) => {
    res.set('Cache-Control', 'no-store');
    const code = String(req.body?.code || '');
    const row = code && db.prepare('SELECT person_id, expires_at FROM pair_codes WHERE token_hash = ?').get(sha256(code));
    db.prepare('DELETE FROM pair_codes WHERE token_hash = ? OR expires_at <= ?').run(sha256(code || 'x'), Date.now());
    if (!row || row.expires_at <= Date.now()) return res.status(401).json({ error: 'Der Verbindungscode ist ungültig oder abgelaufen.' });
    const user = db.prepare('SELECT username, person_id, must_change, admin, notice_version FROM users WHERE person_id = ?').get(row.person_id);
    if (!user) return res.status(401).json({ error: 'Der Verbindungscode ist ungültig oder abgelaufen.' });
    startSession(res, user);
  });
}

export function pairRoutes(app) {
  app.post('/api/pair', (req, res) => {
    const code = crypto.randomBytes(16).toString('base64url');
    db.prepare('DELETE FROM pair_codes WHERE expires_at <= ? OR person_id = ?').run(Date.now(), req.account);
    db.prepare('INSERT INTO pair_codes (token_hash, person_id, expires_at) VALUES (?, ?, ?)').run(sha256(code), req.account, Date.now() + TTL);
    res.set('Cache-Control', 'no-store');
    res.json({ code, expires_in: TTL / 1000 });
  });
}
