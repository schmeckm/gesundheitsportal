// Health Auto Export: Admins schalten den automatischen Apple-Import in den Einstellungen ein.
// Der Schlüssel liegt verschlüsselt in portal_settings. Fehlt er dort, gilt weiter IMPORT_TOKEN aus der .env.
import crypto from 'node:crypto';
import express from 'express';
import { db } from './db.js';
import { encrypt, decrypt } from './crypto.js';
import { IMPORT_TOKEN } from './config.js';

const row = () => db.prepare('SELECT import_token_enc AS enc, import_disabled AS off FROM portal_settings WHERE id = 1').get() || {};

const stored = () => {
  const enc = row().enc;
  if (!enc) return '';
  try { return decrypt(enc).toString('utf8'); } catch { return ''; }
};

// Leer, solange der Weg gesperrt ist. Die Prüfung beim Import braucht keine Sitzung.
export function currentImportToken() {
  if (row().off) return '';
  return stored() || IMPORT_TOKEN;
}

const newToken = () => crypto.randomBytes(32).toString('hex');
const saveToken = (token) => db.prepare('UPDATE portal_settings SET import_token_enc = ?, import_disabled = 0 WHERE id = 1').run(encrypt(Buffer.from(token, 'utf8')));
const log = (field) => db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('import', 'Health Auto Export', ?, 'manuell', person())").run(field);

export function importSetupView() {
  const token = currentImportToken();
  const source = !token ? null : stored() ? 'settings' : 'env';
  return { active: !!token, source, token: token || null, path: '/api/import/apple' };
}

function enable() {
  if (currentImportToken()) return;
  if (stored() || IMPORT_TOKEN) db.prepare('UPDATE portal_settings SET import_disabled = 0 WHERE id = 1').run();
  else saveToken(newToken());
  log('eingeschaltet');
}

function disable() {
  if (!currentImportToken() && row().off) return;
  db.prepare('UPDATE portal_settings SET import_disabled = 1 WHERE id = 1').run();
  log('ausgeschaltet');
}

function rotate() {
  saveToken(newToken());
  log('Schlüssel erneuert');
}

// Nach accountRoutes einbinden: /api/admin ist dort nur für Admins offen.
export function importSetupRoutes(app) {
  app.get('/api/admin/import-apple', (req, res) => res.json(importSetupView()));
  app.post('/api/admin/import-apple', express.json({ limit: '1kb' }), (req, res) => {
    const action = req.body?.action;
    if (action === 'enable') enable();
    else if (action === 'disable') disable();
    else if (action === 'rotate') rotate();
    else return res.status(400).json({ error: 'Unbekannte Aktion.' });
    res.json(importSetupView());
  });
}
