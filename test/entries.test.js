import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';
import { cleanEntry } from '../src/entries.js';

// Alle Werte sind erfunden
const AT = '2020-01-02T07:30';
const TODAY = '2020-01-02';
const bp = (value, value2) => ({ kind: 'vital', name: 'Blutdruck', at: AT, unit: 'mmHg', value, value2 });

test('Eingaben prüfen', () => {
  const ok = (b) => cleanEntry(b, TODAY).entry;
  const err = (b) => cleanEntry(b, TODAY).error;
  assert.deepEqual([ok(bp('120', '80')).value, ok(bp('120', '80')).value2], [120, 80]);
  assert.match(err(bp('80', '120')), /höher/);
  assert.match(err(bp('120', '')), /untere/);
  assert.equal(ok({ kind: 'vital', name: 'Gewicht', at: AT, unit: 'kg', value: '70,5' }).value, 70.5);
  // Pfund landen als kg, damit Verlauf und BMI nur eine Einheit kennen
  const lbs = ok({ kind: 'vital', name: 'Gewicht', at: AT, unit: 'lbs', value: '150' });
  assert.deepEqual([lbs.value, lbs.unit], [68.04, 'kg']);
  assert.ok(err({ kind: 'vital', name: 'Gewicht', at: AT, unit: 'lbs', value: '30' }));
  for (const value of ['', '7', 'abc', '1e2', null]) assert.ok(err({ kind: 'vital', name: 'Gewicht', at: AT, unit: 'kg', value }), String(value));
  assert.ok(err({ kind: 'vital', name: 'Blutzucker', at: AT, unit: 'mmol/l', value: '95' }), 'mg/dl als mmol/l eingegeben');
  assert.equal(ok({ kind: 'vital', name: 'Blutzucker', at: AT, unit: 'mg/dl', value: '95', context: 'nüchtern' }).context, 'nüchtern');
  assert.ok(err({ kind: 'mahlzeit', name: 'Mittag', at: AT, note: ' ' }));
  assert.ok(ok({ kind: 'mahlzeit', name: 'Mittag', at: AT, note: 'Suppe' }));
  assert.ok(err({ kind: 'symptom', name: 'Übelkeit', at: AT }));
  assert.equal(ok({ kind: 'symptom', name: 'Übelkeit', at: AT, value: 2 }).value, 2);
  assert.equal(ok({ kind: 'symptom', name: 'Übelkeit', at: AT, value: 2, duration: '1 Tag' }).duration, '1 Tag');
  assert.ok(err({ kind: 'symptom', name: 'Übelkeit', at: AT, value: 2, duration: 'ewig' }));
  for (const at of ['', '2020-02-30T10:00', '2020-01-02T25:00', '2020-01-02', '2020-01-04T00:00']) assert.ok(err({ ...bp('120', '80'), at }), at);
  assert.ok(err({ kind: 'vital', name: 'constructor', at: AT, value: '1' }));
  assert.ok(err({}));
});

test('Erfassen, ändern, löschen und Verlauf', async (t) => {
  const PORT = 3994;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-entry-'));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  let db;
  t.after(() => { db?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  const url = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  let cookie;
  const call = (p, body, method = body ? 'POST' : 'GET') => fetch(url + p, { method, headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
  const json = async (...a) => (await call(...a)).json();

  assert.equal((await call('/api/entries', bp('120', '80'))).status, 401);
  cookie = (await call('/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];
  db = new Database(env.DB_PATH);
  db.prepare("INSERT INTO measurements (measured_on, parameter, value, unit, source, person_id) VALUES ('2020-01-01', 'Gewicht', 70, 'kg', 'apple', 1)").run();

  const { id } = await json('/api/entries', bp('120', '80'));
  await json('/api/entries', { kind: 'vital', name: 'Gewicht', at: AT, unit: 'kg', value: '71' });
  await json('/api/entries', { kind: 'symptom', name: 'Übelkeit', at: AT, value: 3 });
  assert.equal((await call('/api/entries', bp('80', '120'))).status, 400);

  // Quellen bleiben getrennt, und nichts davon gilt als Laborwert
  const v = await json('/api/vitals');
  assert.deepEqual(v.apple.map((a) => [a.parameter, a.value]), [['Gewicht', 70]]);
  assert.deepEqual(v.manual.map((m) => [m.name, m.value, m.value2]), [['Blutdruck', 120, 80], ['Gewicht', 71, null]]);
  // Die Übersicht zeigt sie mit, ohne Referenzbereich und als «Von Hand» erkennbar
  const trends = (await json('/api/trends')).series;
  assert.equal(trends[1].points[0].ids?.length, 1);
  delete trends[1].points[0].ids;
  assert.deepEqual(trends, [
    { parameter: 'Blutdruck', unit: 'mmHg', points: [{ day: AT, value: 120, value2: 80, ref_low: null, ref_high: null, lab: 'Von Hand', out: false }] },
    { parameter: 'Gewicht', unit: 'kg', daily: true, points: [{ day: '2020-01-01', value: 70 }, { day: AT.slice(0, 10), value: 71 }] },
  ]);
  assert.equal((await call('/api/intakes', { dose: '1' })).status, 400);
  const intake = await json('/api/intakes', { medication: 'Testmittel', dose: '1 mg', slot: 'morgens' });
  assert.equal((await call(`/api/intakes/${intake.id}`, { medication: 'Testmittel', dose: '2 mg', slot: 'abends' }, 'PUT')).status, 200);
  assert.equal((await json('/api/intakes'))[0].dose, '2 mg');
  assert.deepEqual(await json('/api/intakes/delete', { ids: [intake.id] }), { deleted: 1 });
  assert.equal((await call('/api/periods', { start_day: '2020-01-01' })).status, 200);
  assert.equal((await json('/api/periods'))[0].start_day, '2020-01-01');
  assert.deepEqual((await json('/api/reminders')).filter((r) => !/Backup/.test(r)), ['Noch keine Laborwerte erfasst.']);
  assert.deepEqual(await json('/api/timeline'), [{ lane: 'symptom', day: '2020-01-02', label: 'Übelkeit · stark' }]);

  // Ändern behält die Art und steht im Audit Trail
  assert.equal((await call(`/api/entries/${id}`, { ...bp('125', '82'), kind: 'symptom', name: 'x' }, 'PUT')).status, 200);
  assert.equal((await call('/api/entries/999', bp('125', '82'), 'PUT')).status, 404);
  const log = (await json('/api/audit'))[0];
  assert.deepEqual([log.parameter, log.field, log.old_value, log.new_value], ['Blutdruck', 'Wert', '120/80 mmHg', '125/82 mmHg']);

  assert.deepEqual(await json('/api/entries/delete', { ids: [id, 999] }), { deleted: 1 });
  const list = await json('/api/entries?limit=1');
  assert.deepEqual([list.entries.length, list.total], [1, 2]);
});
