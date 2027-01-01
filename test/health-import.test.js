import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseLive } from '../src/apple-auto.js';

// Alle Werte sind erfunden. Das Format ist dasselbe wie bei Health Auto Export.
const metric = (name, units, ...data) => ({ name, units, data });
const at = (day, qty) => ({ date: day, qty });
const body = (...metrics) => ({ data: { metrics } });

test('Tageswerte vom Telefon nutzen dasselbe Format wie Health Auto Export', () => {
  const r = parseLive(body(
    metric('step_count', 'count', at('2026-03-01', 4321)),
    metric('sleep_analysis', 'hr', { date: '2026-03-01', totalSleep: 7.5 }),
    metric('heart_rate_variability', 'ms', at('2026-03-01', 42.2)),
    metric('vo2_max', 'ml/(kg·min)', at('2026-03-01', 41)),
  ));
  assert.deepEqual(r.rows.map((x) => [x.parameter, x.value, x.unit]), [
    ['Schritte', 4321, 'Schritte'], ['Schlaf', 7.5, 'h'], ['HRV', 42.2, 'ms'], ['VO₂max', 41, 'ml/kg/min'],
  ]);
});

test('Angemeldeter Telefon-Import schreibt nur die offene Akte, der Schlüsselweg bleibt getrennt', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-health-'));
  const PORT = 3988;
  const url = `http://127.0.0.1:${PORT}`;
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT),
    APP_USER: 'anna', APP_PASSWORD: 'passwort-anna', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
    IMPORT_TOKEN: 'a1'.repeat(32),
  };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  const login = async (username, password) => (await fetch(`${url}/api/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }),
  })).headers.get('set-cookie').split(';')[0];
  const call = async (cookie, method, p, payload) => {
    const r = await fetch(url + p, { method, headers: { cookie, ...(payload && { 'content-type': 'application/json' }) }, body: payload && JSON.stringify(payload) });
    return { status: r.status, body: await r.json() };
  };

  const anna = await login('anna', 'passwort-anna');
  assert.equal((await fetch(`${url}/api/import/health`)).status, 401);
  assert.equal((await fetch(`${url}/api/import/health`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body(metric('step_count', 'count', at('2026-03-01', 1000)))) })).status, 401);
  assert.deepEqual((await call(anna, 'GET', '/api/import/health')).body, { last: null });
  assert.equal((await call(anna, 'POST', '/api/import/health', { geheim: 4711 })).status, 400);

  const payload = body(metric('step_count', 'count', at('2026-03-01', 4321)), metric('dietary_energy', 'kcal', at('2026-03-01', 2100)));
  assert.deepEqual((await call(anna, 'POST', '/api/import/health', payload)).body, { imported: 2, ignored: 0, skipped: [] });
  assert.deepEqual((await call(anna, 'GET', '/api/values?parameter=Schritte')).body.map((v) => [v.value, v.unit]), [[4321, 'Schritte']]);
  assert.ok((await call(anna, 'GET', '/api/import/health')).body.last);
  assert.deepEqual((await call(anna, 'GET', '/api/import/apple')).body, { active: true, last: null });

  const made = await call(anna, 'POST', '/api/accounts', { username: 'berta' });
  const berta = await login('berta', made.body.password);
  assert.equal((await call(berta, 'POST', '/api/password', { current: made.body.password, next: 'passwort-berta' })).status, 200);
  assert.deepEqual((await call(berta, 'GET', '/api/values?parameter=Schritte')).body, []);
  assert.deepEqual((await call(berta, 'POST', '/api/import/health', body(metric('step_count', 'count', at('2026-03-02', 1111))))).body, { imported: 1, ignored: 0, skipped: [] });
  assert.deepEqual((await call(berta, 'GET', '/api/values?parameter=Schritte')).body.map((v) => v.value), [1111]);
  assert.deepEqual((await call(anna, 'GET', '/api/values?parameter=Schritte')).body.map((v) => v.value), [4321]);

  const tokenSend = await fetch(`${url}/api/import/apple`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${env.IMPORT_TOKEN}` },
    body: JSON.stringify(body(metric('step_count', 'count', at('2026-03-03', 5000)))),
  });
  assert.equal(tokenSend.status, 200);
  assert.deepEqual((await call(anna, 'GET', '/api/values?parameter=Schritte')).body.map((v) => v.value).sort(), [4321, 5000]);
  assert.deepEqual((await call(berta, 'GET', '/api/values?parameter=Schritte')).body.map((v) => v.value), [1111]);
});
