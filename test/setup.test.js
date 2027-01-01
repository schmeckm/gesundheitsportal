// Ersteinrichtung. Personen und Zugangsdaten sind erfunden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const wait = async (url) => {
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  throw new Error('Server startet nicht');
};

test('Erster Start verlangt ein eigenes Passwort, richtet ein und legt danach nichts neu an', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-setup-'));
  const PORT = 4121;
  const url = `http://127.0.0.1:${PORT}`;
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  let log = '';
  const start = (extra = {}) => {
    const srv = spawn(process.execPath, ['src/server.js'], { env: { ...env, ...extra } });
    for (const s of [srv.stdout, srv.stderr]) s.on('data', (d) => { log += d; });
    return srv;
  };
  let srv = start();
  t.after(async () => { await new Promise((r) => { srv.once('exit', r); srv.kill(); }); fs.rmSync(dir, { recursive: true, force: true }); });
  await wait(url);

  const call = async (cookie, method, p, body) => {
    const r = await fetch(url + p, { method, headers: { cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], body: await r.json() };
  };

  let login = await call('', 'POST', '/api/login', { username: 'anna', password: 'passwort-anna' });
  assert.equal(login.body.must_change, true);
  assert.equal((await call(login.cookie, 'GET', '/api/setup')).status, 403);
  assert.equal((await call(login.cookie, 'POST', '/api/password', { current: 'passwort-anna', next: 'eigenes-passwort' })).status, 200);
  const notice = await call(login.cookie, 'GET', '/api/notice');
  assert.equal((await call(login.cookie, 'POST', '/api/notice', { version: notice.body.version })).status, 200);
  assert.equal((await call(login.cookie, 'GET', '/api/setup')).body.pending, true);
  assert.equal((await call(login.cookie, 'PUT', '/api/profile', { height_cm: '172', birth_date: '1980-05-05', sex: 'divers', blood_type: 'A+' })).status, 200);
  const personal = await call(login.cookie, 'POST', '/api/accounts', { username: 'alltag' });
  assert.equal(personal.status, 200);
  assert.equal((await call(login.cookie, 'POST', '/api/family/records', { name: 'Kind' })).status, 200);
  assert.equal((await call(login.cookie, 'POST', '/api/setup/complete', {})).status, 200);
  assert.equal((await call(login.cookie, 'GET', '/api/setup')).body.pending, false);
  assert.equal((await call(login.cookie, 'POST', '/api/setup/complete', {})).status, 409);

  const pair = await call(login.cookie, 'POST', '/api/pair', {});
  assert.equal(pair.status, 200);
  const claimed = await call('', 'POST', '/api/pair/claim', { code: pair.body.code });
  assert.equal(claimed.status, 200);
  assert.equal(claimed.body.username, 'anna');
  assert.equal((await call('', 'POST', '/api/pair/claim', { code: pair.body.code })).status, 401);

  await new Promise((r) => { srv.once('exit', r); srv.kill(); });
  srv = start({ APP_USER: 'fremd', APP_PASSWORD: 'anderes-passwort' });
  await wait(url);
  assert.equal((await call('', 'POST', '/api/login', { username: 'anna', password: 'eigenes-passwort' })).status, 200);
  assert.equal((await call('', 'POST', '/api/login', { username: 'fremd', password: 'anderes-passwort' })).status, 401);

  // Passwort vergessen: neuer Wert in den Einstellungen, er wirkt genau einmal
  const old = (await call('', 'POST', '/api/login', { username: 'anna', password: 'eigenes-passwort' })).cookie;
  const again = async () => { await new Promise((r) => { srv.once('exit', r); srv.kill(); }); srv = start({ APP_PASSWORD_RESET: 'vergessen-passwort' }); await wait(url); };
  await again();
  assert.equal((await call(old, 'GET', '/api/me')).status, 401);
  assert.equal((await call('', 'POST', '/api/login', { username: 'anna', password: 'eigenes-passwort' })).status, 401);
  const reset = await call('', 'POST', '/api/login', { username: 'anna', password: 'vergessen-passwort' });
  assert.equal(reset.body.must_change, true);
  assert.equal((await call(reset.cookie, 'POST', '/api/password', { current: 'vergessen-passwort', next: 'ganz-neues-passwort' })).status, 200);
  await again();
  assert.equal((await call('', 'POST', '/api/login', { username: 'anna', password: 'ganz-neues-passwort' })).status, 200);
  const db = new Database(env.DB_PATH);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n, 2);
  assert.equal(db.prepare('SELECT value FROM profile WHERE key = ? AND person_id = 1').get('height_cm').value, '172');
  db.close();
  assert.ok(!log.includes('passwort-anna') && !log.includes('eigenes-passwort') && !log.includes('vergessen-passwort') && !log.includes(personal.body.password));
});

test('APP_SETUP=generate erzeugt einmalige Zugangsdaten und schreibt sie nicht ins Log', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-generate-'));
  const PORT = 4122;
  const url = `http://127.0.0.1:${PORT}`;
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_SETUP: 'generate', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  let log = '';
  const srv = spawn(process.execPath, ['src/server.js'], { env });
  for (const s of [srv.stdout, srv.stderr]) s.on('data', (d) => { log += d; });
  t.after(async () => { await new Promise((r) => { srv.once('exit', r); srv.kill(); }); fs.rmSync(dir, { recursive: true, force: true }); });
  await wait(url);
  const text = fs.readFileSync(path.join(dir, 'first-start.txt'), 'utf8');
  const username = text.match(/Benutzername: (\S+)/)[1];
  const password = text.match(/Startpasswort: (\S+)/)[1];
  assert.match(username, /^admin-/);
  assert.match(password, /^([a-z2-9]{4}-){3}[a-z2-9]{4}$/);
  const login = await fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.equal(login.status, 200);
  assert.equal((await login.json()).must_change, true);
  assert.ok(!log.includes(password) && !log.includes(username));
});
