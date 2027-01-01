import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 3987;
const URL_ = `http://127.0.0.1:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-'));
const base = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT) };
const full = { ...base, APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
const start = (env) => spawnSync(process.execPath, ['src/server.js'], { env, encoding: 'utf8', timeout: 10000 });

test('Start bricht mit klarer Meldung ab, wenn Pflichtwerte fehlen', () => {
  const r = start(base);
  assert.equal(r.status, 1);
  assert.match(start({ ...full, APP_ENCRYPTION_KEY: 'zu-kurz' }).stderr, /APP_ENCRYPTION_KEY/);
  assert.match(r.stderr, /APP_USER/);
  assert.match(start({ ...full, TSH_REMINDER_DAYS: 'abc' }).stderr, /TSH_REMINDER_DAYS/);
});

test('Erinnerungsfrist aus der .env und Passwortwechsel', async (t) => {
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env: { ...full, LAB_REMINDER_DAYS: '5' }, stdio: 'ignore' });
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  const call = (p, body, cookie) => fetch(URL_ + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
  const login = async (password) => { const r = await call('/api/login', { username: 'test', password }); return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
  const a = await login('erstes-passwort');
  const b = await login('erstes-passwort');

  const day = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
  await call('/api/values', { parameter: 'Testwert', value: '1', measured_on: day }, a.cookie);
  assert.match((await (await call('/api/reminders', null, a.cookie)).json()).join(), /Letzte Laborkontrolle/);

  assert.equal((await call('/api/password', { current: 'x', next: 'zweites-passwort' })).status, 401);
  assert.equal((await call('/api/password', { current: 'falsch', next: 'zweites-passwort' }, a.cookie)).status, 403);
  assert.equal((await call('/api/password', { current: 'erstes-passwort', next: 'kurz' }, a.cookie)).status, 400);
  assert.equal((await call('/api/password', { current: 'erstes-passwort', next: 'zweites-passwort' }, a.cookie)).status, 200);
  assert.equal((await call('/api/me', null, a.cookie)).status, 200, 'eigene Sitzung bleibt');
  assert.equal((await call('/api/me', null, b.cookie)).status, 401, 'andere Sitzung endet');
  assert.equal((await login('erstes-passwort')).status, 401);
  assert.equal((await login('zweites-passwort')).status, 200);
});
