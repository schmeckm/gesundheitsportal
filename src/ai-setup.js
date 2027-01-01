// KI-Schlüssel für Claude, einer für die ganze Installation und alle Konten.
// Steht ANTHROPIC_API_KEY in der .env, gilt dieser. Fehlt er, trägt ein Admin ihn in den Einstellungen ein.
import express from 'express';
import { db } from './db.js';
import { encrypt, decrypt } from './crypto.js';

const envKey = () => (process.env.ANTHROPIC_API_KEY || '').trim();

const stored = () => {
  const enc = db.prepare('SELECT anthropic_key_enc AS enc FROM portal_settings WHERE id = 1').get()?.enc;
  if (!enc) return '';
  try { return decrypt(enc).toString('utf8'); } catch { return ''; }
};

export function currentAnthropicKey() {
  return envKey() || stored();
}

const hint = (token) => (token.length > 4 ? token.slice(-4) : '');

export function aiSetupView() {
  const env = envKey();
  const own = stored();
  const token = env || own;
  return { set: !!token, source: !token ? null : env ? 'env' : 'settings', hint: hint(token) };
}

const log = (field) => db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('ai', 'Claude', ?, 'manuell', person())").run(field);

function save(raw) {
  if (envKey()) {
    const blocked = new Error('Der Schlüssel steht in der .env und gilt für alle Konten. Dort änderst du ihn.');
    blocked.status = 409;
    throw blocked;
  }
  const token = String(raw || '').trim();
  if (token.length < 20 || token.length > 200 || /\s/.test(token)) {
    const err = new Error('Der Schlüssel fehlt oder ist ungültig.');
    err.status = 400;
    throw err;
  }
  db.prepare('UPDATE portal_settings SET anthropic_key_enc = ? WHERE id = 1').run(encrypt(Buffer.from(token, 'utf8')));
  log('Schlüssel gespeichert');
}

function clear() {
  db.prepare('UPDATE portal_settings SET anthropic_key_enc = NULL WHERE id = 1').run();
  log('Schlüssel aus den Einstellungen entfernt');
}

// Nach accountRoutes einbinden: /api/admin ist dort nur für Admins offen.
export function aiSetupRoutes(app) {
  app.get('/api/admin/ai-key', (req, res) => res.json(aiSetupView()));
  app.put('/api/admin/ai-key', express.json({ limit: '1kb' }), (req, res) => {
    try {
      save(req.body?.key);
      res.json(aiSetupView());
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message });
    }
  });
  app.delete('/api/admin/ai-key', (req, res) => {
    clear();
    res.json(aiSetupView());
  });
}
