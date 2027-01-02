// Automatischer Import je Gerät. Alle Werte sind erfunden, das Format folgt der Anleitung von Health Auto Export.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';
import { parseLive } from '../src/apple-auto.js';

const m = (name, units, ...data) => ({ name, units, data });
const at = (day, qty, zone = '+0100', more = {}) => ({ date: `${day} 00:00:00 ${zone}`, qty, ...more });
const body = (metrics, workouts) => ({ data: { metrics, ...(workouts && { workouts }) } });
const values = (r) => Object.fromEntries(r.rows.map((x) => [x.parameter, [x.value, x.unit]]));

test('Körperwerte: Einheiten umrechnen, Original und Quelle behalten', () => {
  const day = '2026-03-01';
  const r = parseLive(body([
    m('body_fat_percentage', '%', at(day, 23.46)), m('lean_body_mass', 'lb', at(day, 120)), m('blood_oxygen_saturation', '%', at(day, 0.97)),
    m('blood_glucose', 'mg/dL', at(day, 90)), m('body_temperature', 'degF', at(day, 98.6)), m('walking_running_distance', 'mi', at(day, 2)),
    m('dietary_water', 'mL', at(day, 1500)), m('heart_rate', 'count/min', { date: `${day} 00:00:00 +0100`, Min: 50, Avg: 71.6, Max: 140 }),
    m('blood_pressure', 'mmHg', { date: `${day} 00:00:00 +0100`, systolic: 121, diastolic: 79, source: 'OMRON connect' }, { date: `${day} 12:00:00 +0100`, systolic: 125, diastolic: 81 }),
    m('sleep_analysis', 'hr', { date: `${day} 00:00:00 +0100`, totalSleep: 7.5, deep: 1.2, rem: 1.8, core: 4.5 }),
    m('respiratory_rate', 'Liter', at(day, 14)), m('weight_body_mass', 'lb', at(day, 154, '+0100', { source: 'Beurer\u0000 Waage' })),
  ]));
  assert.deepEqual(values(r), {
    'Körperfett': [23.5, '%'], Magermasse: [54.4, 'kg'], 'Sauerstoff im Blut': [97, '%'], 'Blutzucker (Messgerät)': [5, 'mmol/l'], 'Körpertemperatur': [37, '°C'],
    'Strecke zu Fuss': [3.22, 'km'], Wasser: [1.5, 'l'], 'Puls (Tagesmittel)': [72, 'Schläge/min'], 'Blutdruck systolisch': [123, 'mmHg'], 'Blutdruck diastolisch': [80, 'mmHg'],
    Schlaf: [7.5, 'h'], Tiefschlaf: [1.2, 'h'], 'REM-Schlaf': [1.8, 'h'], Kernschlaf: [4.5, 'h'], Gewicht: [69.9, 'kg'],
  });
  assert.equal(r.ignored, 1); // falsche Einheit
  const weight = r.rows.find((x) => x.parameter === 'Gewicht');
  assert.deepEqual([weight.raw, weight.device], ['154 lb', 'Beurer Waage']);
  assert.equal(parseLive(body([m('step_count', 'constructor', at(day, 5))])).ignored, 1);
});

test('Zeitzone und Sommerzeit: Es gilt der Tag vor Ort', () => {
  // 29. März 2026: Umstellung in der Schweiz. Dazu ein Tag in Tokio und einer in New York.
  const r = parseLive(body([m('step_count', 'count', at('2026-03-28', 1, '+0100'), at('2026-03-29', 2, '+0100'), at('2026-03-30', 3, '+0200'), at('2026-10-25', 4, '+0200'), at('2026-10-26', 5, '+0100'), at('2026-11-01', 6, '+0900'), at('2026-11-02', 7, '-0500'))]));
  assert.deepEqual(r.rows.map((x) => [x.day, x.value]), [['2026-03-28', 1], ['2026-03-29', 2], ['2026-03-30', 3], ['2026-10-25', 4], ['2026-10-26', 5], ['2026-11-01', 6], ['2026-11-02', 7]]);
});

const run = { id: 'A-1', name: 'Laufen', start: '2026-03-01 07:30:00 +0100', end: '2026-03-01 08:02:30 +0100', duration: 1950, activeEnergyBurned: { qty: 1255.2, units: 'kJ' }, distance: { qty: 3.1, units: 'mi' }, avgHeartRate: { qty: 148.4, units: 'bpm' }, heartRate: { max: { qty: 171 } } };

test('Server: Gerät verbinden, senden, wiederholen, erneuern, sperren, aufbewahren', async (t) => {
  const PORT = 4131;
  const url = `http://127.0.0.1:${PORT}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-geraet-'));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env });
  let log = '';
  for (const s of [srv.stdout, srv.stderr]) s.on('data', (d) => { log += d; });
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const db = new Database(env.DB_PATH);
  t.after(() => { db.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });

  let cookie = '';
  const call = async (method, p, b) => {
    const r = await fetch(url + p, { method, headers: { cookie, 'content-type': 'application/json' }, body: b && JSON.stringify(b) });
    if (p === '/api/login') cookie = r.headers.get('set-cookie').split(';')[0];
    return { status: r.status, body: await r.json() };
  };
  await call('POST', '/api/login', { username: 'anna', password: 'passwort-anna' });
  const made = await call('POST', '/api/import/devices', { name: 'Annas iPhone' });
  assert.match(made.body.token, /^gp_[\w-]{43}$/);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM import_devices').all()).includes(made.body.token), 'Schlüssel steht nicht in der Datenbank');
  const send = async (token, b, headers = { authorization: `Bearer ${token}` }) => {
    const r = await fetch(`${url}/api/v1/import/health-auto-export`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof b === 'string' ? b : JSON.stringify(b) });
    return { status: r.status, body: await r.json() };
  };
  const { token } = made.body;

  // Verbindungstest: leere Sendung, kein Eintrag im Verlauf
  assert.deepEqual(await send(token, body([])), { status: 200, body: { ok: true, added: 0, changed: 0, duplicates: 0, failed: 0, skipped: [] } });
  assert.equal((await call('GET', '/api/import/devices')).body.runs.length, 0);

  const day = [m('step_count', 'count', at('2026-03-01', 4321), at('2026-03-02', 10)), m('weight_body_mass', 'kg', at('2026-03-01', 70.5, '+0100', { source: 'Waage' })), m('flights_climbed', 'count', at('2026-03-01', 3))];
  const first = await send(token, body(day, [run]));
  assert.deepEqual(first.body, { ok: true, added: 4, changed: 0, duplicates: 0, failed: 0, skipped: ['flights_climbed'] });
  assert.deepEqual((await send(null, body(day, [run]), { 'x-api-key': token })).body, { ok: true, added: 0, changed: 0, duplicates: 4, failed: 0, skipped: ['flights_climbed'] });
  // Der laufende Tag wächst, sonst bleibt alles
  day[0].data[1].qty = 5000;
  assert.deepEqual((({ added, changed, duplicates }) => [added, changed, duplicates])((await send(token, body(day, [run]))).body), [0, 1, 3]);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM measurements WHERE source = 'apple'").get().n, 3);
  assert.deepEqual(db.prepare("SELECT device, raw_value FROM measurements WHERE parameter = 'Gewicht'").get(), { device: 'Waage', raw_value: '70.5 kg' });
  const [w] = (await call('GET', '/api/workouts')).body;
  assert.deepEqual([w.name, w.started_at, w.minutes, w.energy_kcal, w.distance_km, w.avg_hr, w.max_hr], ['Laufen', '2026-03-01T07:30', 32.5, 300, 4.99, 148, 171]);

  // Alles oder nichts: Ein Fehler in der Sendung lässt nichts halb gespeichert
  const before = db.prepare('SELECT COUNT(*) AS n FROM measurements').get().n;
  assert.equal((await send(token, body([m('weight_body_mass', 'kg', at('2026-04-01', 71)), m('step_count', 'count', at('2026-04-01', 1), at('2026-04-01', 2))]))).status, 400);
  assert.equal((await send(token, '{"data": {"metrics": [{"geheim": 47')).status, 400);
  assert.equal((await send(token, 'x'.repeat(11 * 1024 * 1024))).status, 413);
  // Verbindung bricht mitten in der Sendung ab
  await new Promise((done) => {
    const s = net.connect(PORT, '127.0.0.1', () => { s.write(`POST /api/v1/import/health-auto-export HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${token}\r\nContent-Type: application/json\r\nContent-Length: 5000\r\n\r\n{"data":`); setTimeout(() => { s.destroy(); setTimeout(done, 200); }, 100); });
  });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM measurements').get().n, before);

  // Fünf Jahre auf einmal
  const days = Array.from({ length: 1826 }, (_, i) => new Date(Date.UTC(2021, 0, 1 + i)).toISOString().slice(0, 10));
  const history = body(['step_count', 'apple_exercise_time', 'resting_heart_rate', 'heart_rate_variability', 'weight_body_mass'].map((n, k) => m(n, ['count', 'min', 'count/min', 'ms', 'kg'][k], ...days.map((d) => at(d, 50)))));
  const big = await send(token, history);
  assert.equal(big.body.added, 1826 * 5);
  assert.equal((await send(token, history)).body.duplicates, 1826 * 5);

  const view = (await call('GET', '/api/import/devices')).body;
  assert.equal(view.runs.length, 9);
  assert.equal(view.totals.errors, 4);
  assert.ok(view.runs.find((r) => /unterbrochen/.test(r.error || '')));
  assert.ok(view.last_ok && !JSON.stringify(view).includes(token));

  // Systemzustand: Ampel je Bereich, ohne Werte aus Akten. Kein Backup ist rot.
  const system = (await call('GET', '/api/admin/system')).body;
  const level = Object.fromEntries(system.parts.map((p) => [p.id, p.level]));
  assert.deepEqual([system.level, level.version, level.backup], ['rot', 'gruen', 'rot']);
  assert.equal(level.apple, 'gruen'); // die letzte Sendung hat geklappt
  assert.equal(system.numbers.workouts, 1);
  assert.match((await call('POST', '/api/admin/update-check', {})).body.error, /keine Adresse/);

  // Tageswerte nur zwei Jahre behalten, mit Passwort
  assert.equal((await call('PUT', '/api/import/retention', { years: 2, password: 'falsch' })).status, 403);
  const kept = await call('PUT', '/api/import/retention', { years: 2, password: 'passwort-anna' });
  assert.ok(kept.body.deleted > 1000);
  assert.ok(db.prepare("SELECT MIN(measured_on) AS d FROM measurements WHERE source = 'apple'").get().d > '2024-01-01');

  // Neuer Schlüssel: der alte gilt sofort nicht mehr. Nach dem Sperren keiner.
  const fresh = (await call('POST', `/api/import/devices/${made.body.id}/rotate`, {})).body.token;
  assert.equal((await send(token, body([]))).status, 401);
  assert.equal((await send(fresh, body([]))).status, 200);
  await call('POST', `/api/import/devices/${made.body.id}/delete`, {});
  assert.equal((await send(fresh, body([]))).status, 401);
  // Der Schlüssel eines Geräts ist keine Anmeldung
  assert.equal((await fetch(`${url}/api/documents`, { headers: { authorization: `Bearer ${fresh}` } })).status, 401);
  for (let i = 0; i < 20; i++) await send('falsch', body([]));
  assert.equal((await send('falsch', body([]))).status, 429);
  assert.equal((await fetch(`${url}/api/v1/import/constructor`, { method: 'POST' })).status, 404);
  assert.doesNotMatch(log, /4321|geheim|gp_|70\.5/);
});
