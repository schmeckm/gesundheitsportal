import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';

const PORT = 4067;
const URL_ = `http://127.0.0.1:${PORT}`;

// Personen und Werte sind erfunden
test('Konten: anlegen, eigenes Passwort erzwingen, zurücksetzen, löschen', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-konto-'));
  const f = (n, text = '') => { fs.writeFileSync(path.join(dir, n), text); return path.join(dir, n); };
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    IMPORT_TOKEN: 'x'.repeat(32), TELEGRAM_BOT_TOKEN: '1:test', TELEGRAM_CHAT_ID: '1', ANTHROPIC_API_KEY: 'test', MOCK_MODE: f('mode', 'ok'), MOCK_LOG: f('log'), MOCK_REPLY: f('reply', JSON.stringify({ doc_type: 'Laborbefund', doc_date: '2020-01-01', values: [] })),
  };
  const srv = spawn(process.execPath, ['--import', './test/mock-telegram.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  let db;
  t.after(() => { db?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  db = new Database(env.DB_PATH);

  const call = async (cookie, method, p, body, headers = {}) => {
    const r = await fetch(URL_ + p, { method, headers: { cookie, ...(body && { 'content-type': 'application/json' }), ...headers }, body: body && JSON.stringify(body) });
    return { status: r.status, cookie: r.headers.get('set-cookie')?.split(';')[0], body: await r.json() };
  };
  const login = (username, password) => call('', 'POST', '/api/login', { username, password });
  const anna = (await login('anna', 'passwort-anna')).cookie;

  const issue = async () => (await call(anna, 'POST', '/api/pair', {})).body.code;
  const claim = code => call('', 'POST', '/api/pair/claim', { code });
  assert.equal((await call('', 'POST', '/api/pair', {})).status, 401);
  const oldCode = await issue();
  const newCode = await issue();
  assert.equal((await claim(oldCode)).status, 401);
  const mobile = await claim(newCode);
  assert.equal(mobile.status, 200);
  assert.equal((await call(mobile.cookie, 'GET', '/api/me')).body.account, 1);
  assert.equal((await claim(newCode)).status, 401);
  await call(mobile.cookie, 'POST', '/api/logout', {});
  const expired = await issue();
  db.prepare('UPDATE pair_codes SET expires_at = 0').run();
  assert.equal((await claim(expired)).status, 401);

  const admin = await call(anna, 'GET', '/api/admin');
  assert.equal(admin.status, 200);
  const ops = admin.body.operations;
  assert.ok(ops.ready && ops.encrypted && ops.databaseBytes > 0);
  assert.equal(ops.restorePending, false);
  assert.ok(ops.disk.total >= ops.disk.available && ops.disk.available >= 0);
  for (const secret of [dir, env.APP_ENCRYPTION_KEY, env.APP_PASSWORD, 'anna']) {
    assert.equal(JSON.stringify(ops).includes(secret), false);
  }
  assert.equal((await call('', 'GET', '/api/admin')).status, 401);

  // Anlegen
  for (const username of ['', 'x', 'mit leer', '<b>', 'x'.repeat(41)]) assert.equal((await call(anna, 'POST', '/api/accounts', { username })).status, 400, username);
  assert.equal((await call(anna, 'POST', '/api/accounts', { username: 'ANNA' })).status, 409);
  const made = (await call(anna, 'POST', '/api/accounts', { username: 'berta' })).body;
  assert.match(made.password, /^([a-z2-9]{4}-){3}[a-z2-9]{4}$/);
  assert.ok(!fs.readFileSync(env.DB_PATH).includes(made.password) && !JSON.stringify(db.prepare('SELECT * FROM audit_log').all()).includes(made.password));

  // Mit dem Startpasswort geht nur der Passwortwechsel
  let r = await login('berta', made.password);
  let berta = r.cookie;
  assert.deepEqual(r.body, { username: 'berta', account: 2, person: 2, owner: false, admin: false, must_change: true, records: [{ id: 2, name: 'berta', own: true }], requests: 0, care: false, country: null, notice: true, ask_ai: false });
  assert.equal((await call(berta, 'GET', '/api/documents')).status, 403);
  assert.equal((await call(berta, 'POST', '/api/password', { current: made.password, next: made.password })).status, 400);
  assert.equal((await call(berta, 'POST', '/api/password', { current: made.password, next: 'passwort-berta' })).status, 200);
  assert.deepEqual((await call(berta, 'GET', '/api/documents')).body, []);

  // Konten verwaltet nur Anna, und nur mit ihrem Passwort. Ihr eigenes Konto ist geschützt.
  assert.equal((await call(berta, 'GET', '/api/admin')).status, 403);
  assert.equal((await call(berta, 'GET', '/api/accounts')).status, 403);
  assert.equal((await call(berta, 'POST', '/api/accounts', { username: 'carla' })).status, 403);
  assert.equal((await call(berta, 'POST', '/api/accounts/1/delete', { password: 'passwort-berta' })).status, 403);
  assert.equal((await call(anna, 'POST', '/api/accounts/2/delete', { password: 'falsch' })).status, 403);
  assert.equal((await call(anna, 'POST', '/api/accounts/1/delete', { password: 'passwort-anna' })).status, 404);

  // Telegram, Import-Schlüssel und Backup gehören Anna. Bertas auffälliger Wert meldet sich nicht in Annas Chat.
  const high = { parameter: 'Testwert', value: '9', ref_high: '5', measured_on: '2020-01-01' };
  await call(berta, 'POST', '/api/values', high);
  assert.deepEqual((await call(berta, 'GET', '/api/telegram')).body, { available: false });
  assert.equal((await call(berta, 'POST', '/api/telegram/test', {})).status, 403);
  assert.equal((await call(berta, 'GET', '/api/import/apple')).body.active, false);
  assert.doesNotMatch(JSON.stringify((await call(berta, 'GET', '/api/reminders')).body), /Backup/);
  assert.equal(fs.readFileSync(env.MOCK_LOG, 'utf8'), '');
  await call(anna, 'POST', '/api/values', high);
  for (let i = 0; i < 30 && !fs.readFileSync(env.MOCK_LOG, 'utf8'); i++) await new Promise((x) => setTimeout(x, 50));
  assert.equal(fs.readFileSync(env.MOCK_LOG, 'utf8').trim().split('\n').length, 1);

  // Geräteschlüssel schreiben immer in die eigene Akte, auch ohne globalen Schlüssel.
  const route = '/api/account/health-devices';
  const device = (action, id, name) => call(berta, 'POST', route, { action, id, name });
  const send = (token, qty, headers = {}) => call('', 'POST', '/api/import/apple',
    { person_id: 1, data: { metrics: [{ name: 'step_count', units: 'count', data: [{ date: '2026-03-01', qty }] }] } },
    { authorization: 'Bearer ' + token, ...headers });
  assert.equal((await call('', 'GET', route)).status, 401);
  const added = await device('add', null, 'Telefon');
  assert.equal(added.status, 200);
  const { token, devices: [phone] } = added.body;
  assert.match(token, /^ha_[0-9a-f]{64}$/);
  assert.equal((await device('add', null, 'Telefon')).status, 409);
  assert.deepEqual((await call(anna, 'GET', route)).body.devices, []);
  assert.equal((await call(anna, 'POST', route, { action: 'remove', id: phone.id })).status, 404);
  assert.equal((await send(token, 1, { 'automation-period': 'Since Last Sync' })).status, 400);
  const selection = '/api/dashboard/selection';
  const keys = [JSON.stringify(['Schritte', 'Schritte'])];
  assert.equal((await call('', 'GET', selection)).status, 401);
  assert.equal((await call(berta, 'PUT', selection, { keys: [...keys,...keys] })).status, 400);
  assert.equal((await call(berta, 'PUT', selection, { keys })).status, 200);
  assert.deepEqual((await call(berta, 'GET', selection)).body.keys, keys);
  assert.deepEqual((await call(anna, 'GET', selection)).body.keys, []);
  const check = { day: '2026-03-01', energie: 4 };
  assert.equal((await call(berta,'POST','/api/checkins',check)).status, 200);
  const historyOf = async cookie => (await call(cookie,'GET','/api/thyroid/history')).body;
  assert.equal((await historyOf(berta))[0].checkin.energie,4);
  assert.deepEqual(await historyOf(anna),[]);
  const stale = async cookie => (await call(cookie, 'GET', '/api/reminders?ohne=termine')).body.some(x => x.includes('48 Stunden'));
  assert.equal(await stale(berta), false);
  db.prepare('UPDATE health_devices SET created_at=? WHERE id=?').run(Date.now() - 49 * 3600000, phone.id);
  assert.equal(await stale(berta), true);
  assert.equal(await stale(anna), false);
  assert.equal((await send(token, 1234)).body.imported, 1);
  assert.equal(await stale(berta), false);
  const daily = () => db.prepare("SELECT id,person_id,value FROM measurements WHERE parameter='Schritte'").all();
  assert.deepEqual(daily().map(r => [r.person_id, r.value]), [[2, 1234]]);
  const status = (await call(berta, 'GET', route)).body;
  assert.ok(status.devices[0].last_success);
  assert.equal(status.history[1].issue, 'partial');
  assert.ok(!JSON.stringify(status).includes(token) && !JSON.stringify(status).includes('token_hash'));
  const second = (await device('add', null, 'Tablet')).body;
  assert.equal((await device('prefer', phone.id)).status, 200);
  assert.equal((await send(second.token, 22)).body.protected, 1);
  assert.equal((await send(token, 2222)).body.imported, 1);
  assert.equal((await call(berta, 'PATCH', '/api/values/' + daily()[0].id, { value: '3210' })).status, 200);
  assert.equal((await send(token, 9999)).body.protected, 1);
  assert.equal(daily()[0].value, 3210);
  const rotated = (await device('rotate', phone.id)).body.token;
  assert.equal((await send(token, 1)).status, 401);
  assert.equal((await send(rotated, 1)).status, 200);
  assert.equal((await device('remove', phone.id)).status, 200);
  assert.equal((await send(rotated, 1)).status, 401);
  assert.equal((await send(second.token, 1)).status, 200);
  assert.equal((await device('remove', second.devices[1].id)).status, 200);

  for (const channel of ['healthkit', 'connect']) {
    const incoming = { channel, data: { metrics: [{ name: 'step_count', units: 'count', data: [{ date: '2026-03-01', qty: 9 }] }] } };
    const result = await call(berta, 'POST', '/api/import/health', incoming);
    assert.equal(result.body.protected, 1);
    const history = (await call(berta, 'GET', route)).body.history;
    assert.equal(history[0].channel, channel);
    assert.equal(history[0].protected_count, 1);
    assert.equal(history[0].ignored, 0);
  }
  assert.deepEqual((await call(anna, 'GET', route)).body.history, []);
  assert.equal(daily()[0].value, 3210);

  // Eine noch offene Seite von Anna schreibt nicht in Bertas Akte
  assert.equal((await call(berta, 'POST', '/api/questions', { text: 'x' }, { 'x-person': '1' })).status, 401);
  assert.equal((await call(berta, 'POST', '/api/questions', { text: 'x' }, { 'x-person': '2' })).status, 200);

  // Zurücksetzen: überall abgemeldet, Daten bleiben
  const reset = (await call(anna, 'POST', '/api/accounts/2/reset', { password: 'passwort-anna' })).body;
  assert.equal((await call(berta, 'GET', '/api/me')).status, 401);
  assert.equal((await login('berta', 'passwort-berta')).status, 401);
  berta = (await login('berta', reset.password)).cookie;
  await call(berta, 'POST', '/api/password', { current: reset.password, next: 'passwort-berta' });
  assert.equal((await call(berta, 'GET', '/api/questions')).body.length, 1);

  // Löschen: Konto, Daten und Scans von Berta sind weg, Annas bleiben
  for (const cookie of [anna, berta]) {
    const fd = new FormData();
    fd.append('file', new Blob(['%PDF-1.4 Testbefund'], { type: 'application/pdf' }), 'test.pdf');
    assert.equal((await fetch(`${URL_}/api/documents`, { method: 'POST', headers: { cookie }, body: fd })).status, 200);
  }
  assert.equal(fs.readdirSync(env.SCAN_DIR).length, 2);
  r = await call(anna, 'POST', '/api/accounts/2/delete', { password: 'passwort-anna' });
  assert.deepEqual([r.body.accounts.map((a) => a.username), r.body.left], [['anna'], 0]);
  assert.equal((await call(berta, 'GET', '/api/me')).status, 401);
  assert.deepEqual(fs.readdirSync(env.SCAN_DIR), ['1.enc']);
  for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) {
    if (db.prepare(`PRAGMA table_info(${name})`).all().some((c) => c.name === 'person_id')) assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${name} WHERE person_id IS NOT 1`).get().n, 0, name);
  }
  assert.equal((await call(anna, 'GET', '/api/documents')).body.length, 1);

  // Dieselbe Kennung wird nie wieder vergeben
  await call(anna, 'POST', '/api/accounts', { username: 'berta' });
  assert.equal(db.prepare("SELECT person_id FROM users WHERE username = 'berta'").get().person_id, 3);
});
