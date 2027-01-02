// Eigenes Konto: Sitzungen, Anmeldeverlauf, vollständiger Export und selbst löschen.
// Das erste Konto bleibt, sonst wäre das Portal ohne Verwaltung.
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, OWNER, PERSONAL, account } from './db.js';
import { onlyCarerOf } from './family.js';
import { removeScans, scansOf } from './scans.js';
import { decrypt } from './crypto.js';
import { zipStore } from './zip.js';

const ua = (req) => String(req.headers['user-agent'] || '').slice(0, 180) || null;

export function noteLogin(username, ok, req) {
  db.prepare('INSERT INTO login_history (username, at, ok, user_agent) VALUES (?, ?, ?, ?)').run(username, Date.now(), ok ? 1 : 0, ua(req));
  db.prepare('DELETE FROM login_history WHERE username = ? AND id NOT IN (SELECT id FROM login_history WHERE username = ? ORDER BY at DESC LIMIT 50)').run(username, username);
}

export function touchSession(tokenHash, req) {
  db.prepare('UPDATE sessions SET last_seen = ?, user_agent = COALESCE(user_agent, ?) WHERE token_hash = ?').run(Date.now(), ua(req), tokenHash);
}

export function accountSelfRoutes(app, confirmPassword) {
  const json = express.json({ limit: '1kb' });

  app.get('/api/sessions', (req, res) => {
    for (const row of db.prepare('SELECT token_hash FROM sessions WHERE username = ? AND (sid IS NULL OR sid = \'\')').all(req.user)) {
      db.prepare('UPDATE sessions SET sid = ?, created_at = COALESCE(created_at, expires_at - ?), last_seen = COALESCE(last_seen, created_at, expires_at - ?) WHERE token_hash = ?')
        .run(crypto.randomBytes(12).toString('base64url'), 7 * 24 * 60 * 60 * 1000, 7 * 24 * 60 * 60 * 1000, row.token_hash);
    }
    const rows = db.prepare('SELECT sid, created_at, last_seen, user_agent, expires_at, token_hash FROM sessions WHERE username = ? AND expires_at > ? ORDER BY last_seen DESC, created_at DESC').all(req.user, Date.now());
    res.json({
      sessions: rows.map((s) => ({ id: s.sid, created_at: s.created_at, last_seen: s.last_seen, user_agent: s.user_agent, expires_at: s.expires_at, current: s.token_hash === req.session })),
      history: db.prepare('SELECT at, ok, user_agent FROM login_history WHERE username = ? ORDER BY at DESC LIMIT 20').all(req.user).map((h) => ({ ...h, ok: !!h.ok })),
    });
  });

  app.post('/api/sessions/end', json, (req, res) => {
    const id = String(req.body?.id || '');
    const row = db.prepare('SELECT token_hash FROM sessions WHERE username = ? AND sid = ?').get(req.user, id);
    if (!row) return res.status(404).json({ error: 'Diese Sitzung gibt es nicht mehr.' });
    db.prepare('DELETE FROM sessions WHERE username = ? AND sid = ?').run(req.user, id);
    res.json({ ok: true, current: row.token_hash === req.session });
  });

  app.post('/api/sessions/end-others', json, (req, res) => {
    if (!confirmPassword(req, res)) return;
    db.prepare('DELETE FROM sessions WHERE username = ? AND token_hash != ?').run(req.user, req.session);
    res.json({ ok: true });
  });

  app.get('/api/account/export', (req, res) => {
    const person = req.account;
    const dump = { exported_at: new Date().toISOString(), username: req.user, person };
    for (const table of PERSONAL) dump[table] = db.prepare(`SELECT * FROM main.${table} WHERE person_id = ?`).all(person);
    for (const device of dump.health_devices) delete device.token_hash;
    const files = [{ name: 'akte.json', data: Buffer.from(JSON.stringify(dump, null, 2)) }];
    for (const stored of scansOf(person)) {
      try {
        files.push({ name: `scans/${path.basename(stored).replace(/\.enc$/, '')}`, data: decrypt(fs.readFileSync(stored)) });
      } catch { /* fehlende oder unlesbare Datei auslassen */ }
    }
    const zip = zipStore(files);
    res.set({ 'content-type': 'application/zip', 'content-disposition': 'attachment; filename="heimakte-export.zip"', 'cache-control': 'no-store' });
    res.send(zip);
  });

  app.post('/api/account/delete', json, (req, res) => {
    if (req.account === OWNER) return res.status(403).json({ error: 'Das erste Konto lässt sich nicht selbst löschen.' });
    const alone = onlyCarerOf(req.account);
    if (alone) return res.status(409).json({ error: `Du führst ${alone === 1 ? 'eine Akte' : `${alone} Akten`} ohne eigenes Konto allein. Dort muss zuerst jemand mitführen.` });
    if (!confirmPassword(req, res)) return;
    const files = scansOf(req.account);
    const username = req.user;
    db.transaction(() => {
      db.prepare('DELETE FROM sessions WHERE username = ?').run(username);
      db.prepare('DELETE FROM password_resets WHERE username = ?').run(username);
      db.prepare('DELETE FROM login_history WHERE username = ?').run(username);
      db.prepare('DELETE FROM persons WHERE id = ?').run(req.account);
      db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('user', ?, 'Konto selbst gelöscht', 'manuell', ?)").run(username, OWNER);
    })();
    res.json({ ok: true, left: removeScans(files) });
  });
}
