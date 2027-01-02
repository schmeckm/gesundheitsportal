import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import Database from './open-db.js';
import { isPlainSqlite } from '../src/sqlite.js';

test('Konto selbst: Export, Sitzungen, Löschen. Datenbank ist verschlüsselt.', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-konto-selbst-'));
  const PORT = 3976;
  const url = `http://127.0.0.1:${PORT}`;
  const key = Buffer.alloc(32, 1).toString('base64');
  process.env.APP_ENCRYPTION_KEY = key;
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna', APP_ENCRYPTION_KEY: key };
  let srv;
  const stop = () => new Promise((r) => { if (!srv || srv.exitCode !== null) return r(); srv.once('exit', r); srv.kill(); });
  t.after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env });
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  assert.equal(isPlainSqlite(env.DB_PATH), false);
  const db = new Database(env.DB_PATH);
  db.prepare('INSERT INTO persons (id) VALUES (2)').run();
  db.prepare('INSERT INTO users (username, pass_hash, person_id, must_change, notice_version) VALUES (?, ?, 2, 0, ?)').run('berta', bcrypt.hashSync('passwort-berta', 4), '2027-01-03');
  db.prepare("INSERT INTO questions (text, person_id) VALUES ('Testdiagnose', 2)").run();
  db.close();

  const login = async (username, password) => (await fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) })).headers.get('set-cookie').split(';')[0];
  const call = (cookie, method, p, body) => fetch(url + p, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });

  const anna = await login('anna', 'passwort-anna');
  assert.equal((await call(anna, 'POST', '/api/account/delete', { password: 'passwort-anna' })).status, 403);

  const berta = await login('berta', 'passwort-berta');
  const again = await login('berta', 'passwort-berta');
  const sessions = await (await call(berta, 'GET', '/api/sessions')).json();
  assert.ok(sessions.sessions.length >= 2);
  assert.ok(sessions.history.some((h) => h.ok));
  const other = sessions.sessions.find((s) => !s.current);
  assert.equal((await call(berta, 'POST', '/api/sessions/end', { id: other.id })).status, 200);
  assert.equal((await call(again, 'GET', '/api/me')).status, 401);

  const zip = Buffer.from(await (await call(berta, 'GET', '/api/account/export')).arrayBuffer());
  assert.equal(zip.subarray(0, 2).toString(), 'PK');
  assert.match(zip.toString('utf8'), /Testdiagnose/);

  const backup = await call(anna, 'GET', '/api/admin/backup/file');
  assert.equal(backup.status, 200);
  const bak = Buffer.from(await backup.arrayBuffer());
  assert.equal(bak.subarray(0, 2).toString(), 'PK');

  assert.equal((await call(berta, 'POST', '/api/account/delete', { password: 'passwort-berta' })).status, 200);
  assert.equal((await call(berta, 'GET', '/api/me')).status, 401);
});
