import './test-key.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseLive, validToken } from '../src/apple-auto.js';

// Alle Werte sind erfunden, das Format folgt der Anleitung von Health Auto Export.
const TOKEN = 'a1'.repeat(32);
const metric = (name, units, ...data) => ({ name, units, data });
const at = (day, qty) => ({ date: `${day} 00:00:00 +0100`, qty, source: 'Test' });
const body = (...metrics) => ({ data: { metrics } });

test('Schlüssel: nur der richtige zählt, ohne gesetzten Schlüssel nie', () => {
  assert.equal(validToken(`Bearer ${TOKEN}`, TOKEN), true);
  for (const h of [undefined, '', TOKEN, 'Bearer ', `Bearer ${TOKEN}x`, `Basic ${TOKEN}`]) assert.equal(validToken(h, TOKEN), false, String(h));
  for (const h of ['Bearer ', 'Bearer undefined', undefined]) assert.equal(validToken(h, ''), false);
});

test('Tageswerte mit denselben Namen und Einheiten wie beim Datei-Upload', () => {
  const r = parseLive(body(
    metric('weight_body_mass', 'lb', at('2026-03-01', 154)), metric('active_energy', 'kJ', at('2026-03-01', 418.4)),
    metric('resting_heart_rate', 'count/min', at('2026-03-01', 58.4)), metric('dietary_energy', 'kcal', at('2026-03-01', 2100), at('2026-03-02', 0)),
    metric('sleep_analysis', 'hr', { date: '2026-03-01 00:00:00 +0100', totalSleep: 7.255, asleep: 0.5, core: 6.755 }),
    metric('protein', 'g', at('2026-03-01', 90), at('kaputt', 90), at('2026-03-02', null)), metric('step_count', 'xyz', at('2026-03-01', 5)),
    metric('vo2_max', 'ml/(kg·min)', at('2026-03-01', 41.26)), metric('apple_exercise_time', 'min', at('2026-03-01', 34), at('2026-03-02', 0)),
    metric('flights_climbed', 'count', at('2026-03-01', 4)),
  ));
  assert.deepEqual(r.rows.map((x) => [x.parameter, x.value, x.unit]), [
    ['Gewicht', 69.9, 'kg'], ['Aktive Energie', 100, 'kcal'], ['Ruhepuls', 58, 'Schläge/min'],
    ['Energie (Ernährung)', 2100, 'kcal'], ['Schlaf', 7.26, 'h'], ['Kernschlaf', 6.76, 'h'], ['Eiweiss (Ernährung)', 90, 'g'],
    ['VO₂max', 41.3, 'ml/kg/min'], ['Trainingsminuten', 34, 'min'], ['Trainingsminuten', 0, 'min'],
  ]);
  assert.deepEqual([r.ignored, r.skipped], [3, ['flights_climbed']]);
});

test('Einstellungen der App, die falsche Tageswerte ergäben, werden abgelehnt', () => {
  assert.throws(() => parseLive(body(metric('step_count', 'count', at('2026-03-01', 10), at('2026-03-01', 20)))), /Summarize Data/);
  assert.throws(() => parseLive(body(metric('sleep_analysis', 'hr', { ...at('2026-03-01', 0.5), value: 'Awake' }))), /Summarize Data/);
  assert.throws(() => parseLive(body(), 'Since Last Sync'), /Default/);
  assert.throws(() => parseLive({}), /Format/);
});

test('Server: gesperrt ohne Schlüssel, 401 bei falschem, Schlüssel öffnet sonst nichts, nichts davon im Log', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-auto-'));
  const PORT = 3979;
  const url = `http://127.0.0.1:${PORT}`;
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  let srv;
  let log = '';
  const start = async (extra) => {
    srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env: { ...env, ...extra } });
    for (const s of [srv.stdout, srv.stderr]) s.on('data', (d) => { log += d; });
    for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  };
  const stop = () => new Promise((r) => { srv.once('exit', r); srv.kill(); });
  t.after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const send = (headers, b = JSON.stringify(body(metric('step_count', 'count', at('2026-03-01', 4321)), metric('dietary_energy', 'kcal', at('2026-03-01', 2100))))) =>
    fetch(`${url}/api/import/apple`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: b });
  const login = async () => (await fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'test', password: 'erstes-passwort' }) })).headers.get('set-cookie').split(';')[0];
  const auth = { authorization: `Bearer ${TOKEN}` };

  await start({ IMPORT_TOKEN: '' });
  assert.equal((await send(auth)).status, 403);
  assert.equal((await send({ authorization: 'Bearer ' })).status, 403);
  assert.equal((await send({ cookie: await login() })).status, 403, 'auch angemeldet kein Umweg');
  await stop();

  const weak = spawnSync(process.execPath, ['src/server.js'], { env: { ...env, IMPORT_TOKEN: 'zu-kurz' }, encoding: 'utf8', timeout: 10000 });
  assert.equal(weak.status, 1);
  assert.match(weak.stderr, /IMPORT_TOKEN/);
  assert.doesNotMatch(weak.stderr, /zu-kurz/);

  await start({ IMPORT_TOKEN: TOKEN });
  const cookie = await login();
  const get = async (p) => (await fetch(url + p, { headers: { cookie } })).json();
  assert.deepEqual(await get('/api/import/apple'), { active: true, last: null });
  assert.deepEqual((await get('/api/nutrition')).days, []);
  assert.equal((await send({})).status, 401);
  assert.equal((await send({ authorization: `Bearer ${'b2'.repeat(32)}` })).status, 401);
  assert.equal((await fetch(`${url}/api/values?parameter=Schritte`, { headers: auth })).status, 401);
  assert.equal((await fetch(`${url}/api/import/apple/file`, { method: 'POST', headers: auth, body: 'x' })).status, 401);
  assert.equal((await send(auth, '{"geheim": 4711')).status, 400);
  assert.equal((await send({ ...auth, 'automation-period': 'Since Last Sync' })).status, 400);
  assert.deepEqual(await get('/api/values?parameter=Schritte'), []);

  for (let i = 0; i < 2; i++) assert.deepEqual(await (await send(auth)).json(), { imported: 2, ignored: 0, skipped: [] });
  assert.deepEqual((await get('/api/values?parameter=Schritte')).map((v) => [v.value, v.unit]), [[4321, 'Schritte']]);
  assert.ok((await get('/api/import/apple')).last);
  const food = await get('/api/nutrition');
  assert.deepEqual(food.days, [{ day: '2026-03-01', values: { 'Energie (Ernährung)': 2100 } }]);
  assert.deepEqual(food.names[3], { name: 'Zucker (Ernährung)', label: 'davon Zucker', unit: 'g' });
  assert.equal((await fetch(`${url}/api/nutrition`, { headers: auth })).status, 401);
  await send(auth, JSON.stringify(body(metric('vo2_max', 'mL/min·kg', at('2026-03-01', 41)), metric('apple_exercise_time', 'min', at('2026-03-02', 25)), metric('hrv', 'ms'))));
  assert.deepEqual(await get('/api/fitness'), { last: '2026-03-02', series: { 'VO₂max': [{ day: '2026-03-01', value: 41 }], Ruhepuls: [], HRV: [], Trainingsminuten: [{ day: '2026-03-02', value: 25 }] } });
  for (const secret of [TOKEN, 'b2b2', '4711', '4321']) assert.ok(!log.includes(secret), 'nicht im Log');
});

test('Einstellungen: ohne .env einschalten, Schlüssel gilt, Ausschalten sperrt wieder', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-auto-set-'));
  const PORT = 3981;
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
  const send = (token) => fetch(`${url}/api/import/apple`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(body(metric('step_count', 'count', at('2026-03-01', 1111)))) });

  assert.equal((await send(TOKEN)).status, 403);
  assert.deepEqual(await (await call('GET', '/api/admin/import-apple')).json(), { active: false, source: null, token: null, path: '/api/import/apple' });
  const on = await (await call('POST', '/api/admin/import-apple', { action: 'enable' })).json();
  assert.equal(on.active, true);
  assert.equal(on.source, 'settings');
  assert.match(on.token, /^[0-9a-f]{64}$/);
  assert.equal((await send(on.token)).status, 200);
  assert.equal((await (await call('GET', '/api/import/apple')).json()).active, true);
  const rotated = await (await call('POST', '/api/admin/import-apple', { action: 'rotate' })).json();
  assert.notEqual(rotated.token, on.token);
  assert.equal((await send(on.token)).status, 401);
  assert.equal((await send(rotated.token)).status, 200);
  await call('POST', '/api/admin/import-apple', { action: 'disable' });
  assert.equal((await send(rotated.token)).status, 403);
  assert.equal((await (await call('GET', '/api/admin/import-apple')).json()).active, false);
  assert.ok(!log.includes(on.token) && !log.includes(rotated.token), 'nicht im Log');
});

test('Ernährung, VO₂max und Trainingsminuten gehen nicht an die Anthropic-API, erscheinen aber im Portal', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-auto-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  process.env.DB_PATH = path.join(dir, 't.db');
  const { db, asPerson } = await import('../src/db.js');
  const analysis = await import('../src/analysis.js');
  const body = await import('../src/body.js');
  const buildSummary = (o) => asPerson(1, () => analysis.buildSummary(o));
  const bodyView = () => asPerson(1, body.bodyView);
  const today = new Date().toISOString().slice(0, 10);
  const add = db.prepare("INSERT INTO main.measurements (measured_on, parameter, value, unit, source, person_id) VALUES (?, ?, ?, ?, ?, 1)");
  add.run(today, 'Schritte', 5000, 'Schritte', 'apple');
  add.run(today, 'Zucker (Ernährung)', 40, 'g', 'apple');
  add.run(today, 'VO₂max', 41, 'ml/kg/min', 'apple');
  add.run(today, 'Trainingsminuten', 30, 'min', 'apple');
  add.run(today, 'Testwert', 1, 'mg/l', 'lab');
  assert.match(JSON.stringify(buildSummary()), /Schritte/);
  assert.doesNotMatch(JSON.stringify(buildSummary()), /Ernährung|VO₂max|Trainingsminuten/);
  assert.match(JSON.stringify(buildSummary({ nutrition: true }).korrelationen), /Ernährung/);
  assert.match(JSON.stringify(bodyView()), /Ernährung/);
  assert.match(JSON.stringify(bodyView()), /VO₂max/);
});
