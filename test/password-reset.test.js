import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';

const PORT = 4133;
const URL_ = `http://localhost:${PORT}`;

// Konten, Mails und Werte sind erfunden
test('Passwort vergessen: Code per Mail, Admin bleibt, Notweg auf dem Server', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-reset-'));
  const f = (n, content = '') => { const p = path.join(dir, n); fs.writeFileSync(p, content); return p; };
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT),
    APP_USER: 'anna', APP_PASSWORD: 'passwort-anna', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    GOOGLE_LOG: f('google'), GOOGLE_STATE: f('state', 'send'),
  };
  const google = () => fs.readFileSync(env.GOOGLE_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const mails = () => google().filter((c) => c.path.endsWith('/messages/send'));
  const textOf = (raw) => Buffer.from(raw.split('\r\n\r\n').at(-1).replace(/\s/g, ''), 'base64').toString('utf8');
  let srv;
  let db;
  const start = async (agreed = true) => {
    const preload = agreed ? ['--import', './test/mock-google.mjs', '--import', './test/agreed.mjs', 'src/server.js'] : ['--import', './test/mock-google.mjs', 'src/server.js'];
    srv = spawn(process.execPath, preload, { env, stdio: 'ignore' });
    for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  };
  t.after(async () => {
    if (srv && srv.exitCode == null) await new Promise((r) => { srv.once('exit', r); srv.kill(); });
    try { db?.close(); } catch {}
    fs.rmSync(dir, { recursive: true, force: true });
  });
  await start();

  const call = async (cookie, method, p, body) => {
    const r = await fetch(URL_ + p, { method, headers: { cookie, origin: URL_, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], body: await r.json() };
  };
  const login = (username, password) => call('', 'POST', '/api/login', { username, password });
  let anna = (await login('anna', 'passwort-anna')).cookie;
  const made = (await call(anna, 'POST', '/api/accounts', { username: 'vater' })).body;
  let vater = (await login('vater', made.password)).cookie;
  assert.equal((await call(vater, 'POST', '/api/password', { current: made.password, next: 'passwort-vater' })).status, 200);

  const same = (await call('', 'POST', '/api/password/forgot', { username: 'niemand' })).body;
  assert.equal(same.ok, true);
  assert.equal(mails().length, 0);

  assert.equal((await call(vater, 'PUT', '/api/password/email', { email: 'keine-mail', password: 'passwort-vater' })).status, 400);
  assert.equal((await call(vater, 'PUT', '/api/password/email', { email: 'vater@example.com', password: 'falsch' })).status, 403);
  assert.deepEqual((await call(vater, 'PUT', '/api/password/email', { email: 'vater@example.com', password: 'passwort-vater' })).body, { email: 'vater@example.com' });
  assert.deepEqual((await call('', 'POST', '/api/password/forgot', { username: 'vater' })).body, same);
  assert.equal(mails().length, 0, 'ohne Versand beim ersten Konto geht keine Mail raus');

  await call(anna, 'PUT', '/api/gmail/client', { client_id: '1-a.apps.googleusercontent.com', client_secret: 'geheim' });
  const q = new URL((await call(anna, 'POST', '/api/gmail/login', { send: true })).body.url).searchParams;
  assert.equal((await call(anna, 'POST', '/api/gmail/connect', { state: q.get('state'), code: 'c' })).status, 200);

  const asked = await call('', 'POST', '/api/password/forgot', { username: 'vater' });
  assert.deepEqual(asked.body, same);
  assert.equal(mails().length, 1);
  const mail = textOf(mails()[0].body.raw);
  const code = mail.match(/Code: ([a-z2-9-]{9})/)[1];
  assert.match(mail, /vater/);
  assert.ok(!JSON.stringify(asked.body).includes(code));
  db = new Database(env.DB_PATH);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM password_resets').all()).includes(code.replace('-', '')));

  assert.equal((await call('', 'POST', '/api/password/recover', { username: 'vater', code: 'xxxx-xxxx', next: 'neues-passwort' })).status, 401);
  assert.equal((await call('', 'POST', '/api/password/recover', { username: 'vater', code, next: 'kurz' })).status, 400);
  assert.equal((await call('', 'POST', '/api/password/recover', { username: 'vater', code, next: 'neues-passwort' })).status, 200);
  assert.equal((await login('vater', 'passwort-vater')).status, 401);
  vater = (await login('vater', 'neues-passwort')).cookie;
  assert.equal((await call(vater, 'GET', '/api/me')).body.username, 'vater');
  assert.equal((await call('', 'POST', '/api/password/recover', { username: 'vater', code, next: 'nochmal-passwort' })).status, 401);

  // Admin setzt weiter zurück, die Daten bleiben
  await call(vater, 'POST', '/api/values', { parameter: 'Testwert', value: '7', measured_on: '2020-01-01' });
  const reset = (await call(anna, 'POST', '/api/accounts/2/reset', { password: 'passwort-anna' })).body;
  assert.equal((await login('vater', 'neues-passwort')).status, 401);
  vater = (await login('vater', reset.password)).cookie;
  await call(vater, 'POST', '/api/password', { current: reset.password, next: 'passwort-vater' });
  assert.equal((await call(vater, 'GET', '/api/values?parameter=Testwert')).body.length, 1);

  await new Promise((r) => { srv.once('exit', r); srv.kill(); });
  srv = null;
  const rec = spawnSync(process.execPath, ['src/recover.js'], { env, encoding: 'utf8' });
  assert.equal(rec.status, 0);
  assert.match(rec.stdout, /recover\.txt/);
  assert.ok(!rec.stdout.includes('Startpasswort:'));
  const text = fs.readFileSync(path.join(dir, 'recover.txt'), 'utf8');
  const startPw = text.match(/Startpasswort: (\S+)/)[1];
  await start(false);
  assert.equal((await login('anna', 'passwort-anna')).status, 401);
  const again = await login('anna', startPw);
  assert.equal(again.status, 200);
  assert.equal(again.body.must_change, true);
  anna = again.cookie;
  assert.equal((await call(anna, 'POST', '/api/password', { current: startPw, next: 'passwort-anna' })).status, 200);
  vater = (await login('vater', 'passwort-vater')).cookie;
  assert.equal((await call(vater, 'GET', '/api/values?parameter=Testwert')).body[0].value, 7);
});
