import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';

const PORT = 4057;
const URL_ = `http://127.0.0.1:${PORT}`;

// Alle Angaben sind erfunden
test('Arzttermin: Fragen verwalten, Zusammenfassung mit Verlauf und Medikamenten', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-termin-'));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  let db;
  t.after(() => { db?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  const call = (method, p, body, cookie) => fetch(URL_ + p, { method, headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
  const cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];
  const summary = async () => (await call('GET', '/api/chronology', undefined, cookie)).json();

  assert.equal((await call('GET', '/api/questions')).status, 401);
  for (const text of ['', '   ', 5, 'x'.repeat(501)]) assert.equal((await call('POST', '/api/questions', { text }, cookie)).status, 400);
  await call('POST', '/api/questions', { text: ' Erste Testfrage? ' }, cookie);
  const [first, second] = await (await call('POST', '/api/questions', { text: 'Zweite Testfrage?' }, cookie)).json();
  assert.deepEqual([first.text, first.done], ['Erste Testfrage?', false]);
  assert.deepEqual((await summary()).fragen, ['Erste Testfrage?', 'Zweite Testfrage?']);

  assert.equal((await call('PATCH', `/api/questions/${first.id}`, { done: 'ja' }, cookie)).status, 400);
  assert.equal((await call('PATCH', '/api/questions/999', { done: true }, cookie)).status, 404);
  await call('PATCH', `/api/questions/${first.id}`, { done: true }, cookie);
  assert.deepEqual((await summary()).fragen, ['Zweite Testfrage?']);
  assert.equal((await call('DELETE', `/api/questions/${second.id}`, undefined, cookie)).status, 200);
  assert.equal((await call('DELETE', `/api/questions/${second.id}`, undefined, cookie)).status, 404);
  assert.deepEqual((await summary()).fragen, []);

  db = new Database(env.DB_PATH);
  const add = db.prepare('INSERT INTO measurements (measured_on, parameter, value, value_text, unit, ref_high, source, person_id) VALUES (?, ?, ?, ?, ?, ?, ?, 1)');
  add.run('2020-02-01', 'Testwert', 5, null, 'mg/l', 4, 'lab');
  add.run('2020-02-01', 'Testwert', 5, null, 'mg/l', 4, 'lab');
  add.run('2020-01-01', 'Testwert', 1, '< 1', 'mg/l', 4, 'lab');
  add.run('unbekannt', 'Testwert', 2, null, 'mg/l', 4, 'lab');
  add.run('2020-01-01', 'Testprobe', null, 'negativ', null, null, 'lab');
  add.run('2020-01-01', 'Schritte', 100, null, null, null, 'apple');
  db.prepare("INSERT INTO medications (name, dose, status, source_label, source_day, person_id) VALUES ('Testmittel B', '1 mg', 'aktuell', 'Testbericht', '2020-01-05', 1)").run();
  for (const [dose, day] of [['5 mg', '2020-01-01'], ['10 mg', '2020-01-02'], ['', '2020-01-03']]) {
    await call('POST', '/api/intakes', { medication: 'Testmittel A', dose, taken_at: `${day}T08:00` }, cookie);
  }

  const c = await summary();
  // Apple-Tageswerte gehören nicht zu den Laborwerten
  assert.deepEqual(c.laborwerte.map((s) => s.parameter), ['Testwert']);
  assert.deepEqual(c.laborwerte[0].points.map((p) => [p.day, p.sign, p.value, p.out]), [['2020-01-01', '<', 1, false], ['2020-02-01', undefined, 5, true]]);
  assert.equal(c.labor_ohne_datum, 1);
  assert.deepEqual(c.labor_ohne_zahl, [{ parameter: 'Testprobe', text: 'negativ', day: '2020-01-01' }]);
  assert.deepEqual([c.medikamente[0].dosis, c.medikamente[0].anzahl], ['10 mg', 3]);
  assert.deepEqual(c.berichtsmedikamente, [{ name: 'Testmittel B', dose: '1 mg', status: 'aktuell', quelle: 'Testbericht', quelle_tag: '2020-01-05' }]);
});
