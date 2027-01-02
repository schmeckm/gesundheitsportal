// Passwort vergessen: Code an die hinterlegte E-Mail. Ohne Anmeldung immer dieselbe Antwort, damit niemand Konten erraten kann.
import express from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { db, asPerson } from './db.js';
import { portalCanSend, sendPortalMail } from './gmail.js';
import { attemptLimiter } from './protection.js';

const MIN_PASSWORD = 10;
const TTL = 60 * 60 * 1000;
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const EMAIL = /^[\w.!#$%&'*+/=?^`{|}~-]{1,64}@(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z\d-]{2,}$/i;
const SAME = { ok: true, message: 'Wenn für dieses Konto eine E-Mail hinterlegt ist und der Versand eingerichtet ist, kommt gleich ein Code. Der Code gilt eine Stunde. Sonst bitte einen Admin fragen.' };
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const cleanCode = (s) => String(s || '').toLowerCase().replace(/[^a-z2-9]/g, '');
const newCode = () => Array.from({ length: 2 }, () => Array.from({ length: 4 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('')).join('-');
const byAddress = attemptLimiter({ max: 5, windowMs: 15 * 60 * 1000 });
const TOO_MANY = { error: 'Zu viele Versuche. Bitte 15 Minuten warten.' };

const logFor = (user, field) => asPerson(user.person_id, () => {
  db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('user', ?, ?, 'manuell', person())").run(user.username, field);
});

function checkNext(next, res) {
  if (next.length < MIN_PASSWORD) {
    res.status(400).json({ error: `Das neue Passwort braucht mindestens ${MIN_PASSWORD} Zeichen.` });
    return false;
  }
  if (Buffer.byteLength(next) > 72) {
    res.status(400).json({ error: 'Das neue Passwort ist zu lang (höchstens 72 Byte).' });
    return false;
  }
  return true;
}

export function passwordResetPublic(app) {
  const json = express.json({ limit: '1kb' });

  app.post('/api/password/forgot', json, async (req, res) => {
    if (!byAddress.take(req.ip)) return res.status(429).json(TOO_MANY);
    const username = String(req.body?.username || '').trim();
    const user = username ? db.prepare('SELECT username, person_id, recovery_email FROM users WHERE username = ?').get(username) : null;
    if (user?.recovery_email && portalCanSend()) {
      const code = newCode();
      db.prepare('DELETE FROM password_resets WHERE username = ? OR expires_at <= ?').run(user.username, Date.now());
      db.prepare('INSERT INTO password_resets (token_hash, username, expires_at) VALUES (?, ?, ?)').run(sha256(cleanCode(code)), user.username, Date.now() + TTL);
      try {
        await sendPortalMail({
          to: user.recovery_email,
          subject: 'Heimakte: Code zum Zurücksetzen des Passworts',
          text: `Für das Konto ${user.username} wurde ein neues Passwort angefordert.\n\nCode: ${code}\n\nDer Code gilt eine Stunde. Wenn du das nicht warst, ignoriere diese Mail. Dein bisheriges Passwort bleibt gültig.\n`,
        });
      } catch {
        db.prepare('DELETE FROM password_resets WHERE username = ?').run(user.username);
      }
    }
    res.json(SAME);
  });

  app.post('/api/password/recover', json, (req, res) => {
    if (byAddress.full(req.ip)) return res.status(429).json(TOO_MANY);
    const username = String(req.body?.username || '').trim();
    const code = cleanCode(req.body?.code);
    const next = String(req.body?.next || '');
    if (!checkNext(next, res)) return;
    const row = code && db.prepare('SELECT username, expires_at FROM password_resets WHERE token_hash = ?').get(sha256(code));
    const user = row && row.username === username && row.expires_at > Date.now()
      ? db.prepare('SELECT username, person_id FROM users WHERE username = ?').get(username)
      : null;
    if (!user) {
      byAddress.take(req.ip);
      return res.status(401).json({ error: 'Der Code ist ungültig oder abgelaufen.' });
    }
    const hash = bcrypt.hashSync(next, 12);
    db.transaction(() => {
      db.prepare('UPDATE users SET pass_hash = ?, must_change = 0 WHERE username = ?').run(hash, user.username);
      db.prepare('DELETE FROM sessions WHERE username = ?').run(user.username);
      db.prepare('DELETE FROM main.passkeys WHERE person_id = ?').run(user.person_id);
      db.prepare('DELETE FROM password_resets WHERE username = ?').run(user.username);
      logFor(user, 'Passwort per E-Mail zurückgesetzt');
    })();
    res.json({ ok: true });
  });
}

export function passwordResetRoutes(app, confirmPassword) {
  const json = express.json({ limit: '1kb' });
  app.get('/api/password/email', (req, res) => {
    res.json({ email: db.prepare('SELECT recovery_email FROM users WHERE username = ?').get(req.user)?.recovery_email || null });
  });
  app.put('/api/password/email', json, (req, res) => {
    const email = String(req.body?.email || '').trim();
    if (email && !EMAIL.test(email)) return res.status(400).json({ error: 'Bitte eine gültige E-Mail-Adresse eintragen.' });
    if (!confirmPassword(req, res)) return;
    db.prepare('UPDATE users SET recovery_email = ? WHERE username = ?').run(email || null, req.user);
    asPerson(req.account, () => {
      db.prepare("INSERT INTO main.audit_log (entity, field, source, person_id) VALUES ('user', ?, 'manuell', person())")
        .run(email ? 'Wiederherstellungs-E-Mail hinterlegt' : 'Wiederherstellungs-E-Mail entfernt');
    });
    res.json({ email: email || null });
  });
}
