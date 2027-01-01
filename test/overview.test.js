import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';

const PORT = 3996;
const URL_ = `http://127.0.0.1:${PORT}`;

// Alle Werte sind erfunden
test('Übersicht: Tageswerte, BMI aus dem Profil und Favoriten', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-ov-'));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  let db;
  t.after(() => { db?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  const call = (method, p, body, cookie) => fetch(URL_ + p, { method, headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
  const cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];
  const trends = async () => (await call('GET', '/api/trends', undefined, cookie)).json();
  const fav = async (body, c = cookie) => (await call('PUT', '/api/favorites', body, c)).status;

  db = new Database(env.DB_PATH);
  db.prepare("INSERT INTO measurements (measured_on, parameter, value, unit, source, person_id) VALUES ('2020-01-01', 'Gewicht', 80, 'kg', 'apple', 1)").run();
  db.prepare("INSERT INTO measurements (measured_on, parameter, value, unit, ref_high, source, person_id) VALUES ('2020-01-01', 'Testwert', 5, 'mg/l', 4, 'lab', 1)").run();
  assert.deepEqual((await trends()).series.map((s) => s.parameter), ['Gewicht', 'Testwert']);
  assert.equal((await trends()).series.find((s) => s.parameter === 'Testwert').gruppe, 'Weitere Biomarker');
  assert.equal((await trends()).series.find((s) => s.parameter === 'Gewicht').gruppe, undefined);

  await call('PUT', '/api/profile', { height_cm: 200 }, cookie);
  const { series } = await trends();
  assert.deepEqual(series.map((s) => [s.parameter, s.points[0].value]), [['BMI', 20], ['Gewicht', 80], ['Testwert', 5]]);
  assert.equal(series[2].points[0].out, true);

  // Von Hand erfasst: Gewicht fliesst ins Tagesmittel und den BMI, Blutdruck bleibt ein Wertepaar
  const entry = (o) => call('POST', '/api/entries', { kind: 'vital', ...o }, cookie);
  assert.equal((await entry({ name: 'Gewicht', at: '2020-01-01T08:00', value: '84', unit: 'kg' })).status, 200);
  assert.equal((await entry({ name: 'Blutdruck', at: '2020-01-02T08:30', value: '111', value2: '71', unit: 'mmHg' })).status, 200);
  const after = Object.fromEntries((await trends()).series.map((s) => [s.parameter, s.points]));
  assert.deepEqual([after.Gewicht[0].value, after.BMI[0].value], [82, 20.5]);
  assert.deepEqual([after.Blutdruck[0].day, after.Blutdruck[0].value, after.Blutdruck[0].value2], ['2020-01-02T08:30', 111, 71]);

  assert.equal(await fav({ parameter: 'Testwert', on: true }, null), 401);
  for (const bad of [{}, { parameter: '', on: true }, { parameter: 'Testwert' }, { parameter: 5, on: true }]) assert.equal(await fav(bad), 400);
  for (const p of ['Testwert', 'Testwert', 'BMI']) assert.equal(await fav({ parameter: p, on: true }), 200);
  await fav({ parameter: 'BMI', on: false });
  assert.deepEqual((await trends()).favorites, ['Testwert']);
});
