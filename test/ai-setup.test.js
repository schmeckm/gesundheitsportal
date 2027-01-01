import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import Database from './open-db.js';

// Alle Werte sind erfunden
test('KI-Schlüssel: ohne .env in den Einstellungen eintragen, nicht im Log', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-ai-set-'));
  const PORT = 3983;
  const url = `http://127.0.0.1:${PORT}`;
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  let srv;
  let log = '';
  const stop = () => new Promise((r) => { if (!srv || srv.exitCode !== null) return r(); srv.once('exit', r); srv.kill(); });
  t.after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env });
  for (const s of [srv.stdout, srv.stderr]) s.on('data', (d) => { log += d; });
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const login = await fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'test', password: 'erstes-passwort' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const call = (method, path, body) => fetch(url + path, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const KEY = 'sk-test-settings-key-1234';

  assert.deepEqual(await (await call('GET', '/api/admin/ai-key')).json(), { set: false, source: null, hint: '' });
  assert.equal((await call('PUT', '/api/admin/ai-key', { key: 'kurz' })).status, 400);
  const saved = await (await call('PUT', '/api/admin/ai-key', { key: KEY })).json();
  assert.deepEqual(saved, { set: true, source: 'settings', hint: '1234' });
  assert.equal((await (await call('GET', '/api/ai-consent')).json()).providers.some((p) => p.id === 'claude'), true);
  const cleared = await (await call('DELETE', '/api/admin/ai-key')).json();
  assert.deepEqual(cleared, { set: false, source: null, hint: '' });
  assert.ok(!log.includes(KEY), 'nicht im Log');
});

test('KI-Schlüssel aus der .env gilt für die Installation und lässt sich in den Einstellungen nicht ersetzen', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-ai-env-'));
  const PORT = 3984;
  const url = `http://127.0.0.1:${PORT}`;
  const KEY = 'sk-test-env-key-abcd';
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: KEY };
  let srv;
  const stop = () => new Promise((r) => { if (!srv || srv.exitCode !== null) return r(); srv.once('exit', r); srv.kill(); });
  t.after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env });
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const login = await fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'test', password: 'erstes-passwort' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const call = (method, path, body) => fetch(url + path, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  assert.deepEqual(await (await call('GET', '/api/admin/ai-key')).json(), { set: true, source: 'env', hint: 'abcd' });
  assert.equal((await call('PUT', '/api/admin/ai-key', { key: 'sk-test-settings-should-not-win' })).status, 409);
  assert.equal((await call('GET', '/api/admin/ai-key')).status, 200);
  const db = new Database(path.join(dir, 't.db'));
  db.prepare('INSERT INTO persons (id) VALUES (2)').run();
  db.prepare('INSERT INTO users (username, pass_hash, person_id) VALUES (?, ?, 2)').run('kind', bcrypt.hashSync('passwort-kind', 4));
  db.close();
  const child = await fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'kind', password: 'passwort-kind' }) });
  const childCookie = child.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(`${url}/api/admin/ai-key`, { headers: { cookie: childCookie } })).status, 403);
});
