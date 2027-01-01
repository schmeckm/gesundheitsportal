import './test-key.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4095;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-notfall-'));
process.env.DB_PATH = path.join(dir, 'leer.db');
const { cleanForm, mergeMedications } = await import('../src/emergency.js');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

// Alle Angaben sind erfunden
const FORM = { full_name: ' Test  Person ', no_allergies: true, allergies: [{ name: 'Testpollen', reaction: '' }, {}], contacts: [{ name: 'Kontakt Eins', relation: 'Schwester', phone: '+41 00 000 00 00' }], meds: [], note: 'Testhinweis' };

test('Angaben prüfen: leere Zeilen fallen weg, Allergien heben «keine bekannt» auf, fehlende Listen löschen nichts', () => {
  const { form } = cleanForm(FORM);
  assert.equal(form.full_name, 'Test Person');
  assert.deepEqual(form.allergies, [{ name: 'Testpollen', reaction: '' }]);
  assert.equal(form.no_allergies, false);
  assert.equal(cleanForm({ ...FORM, allergies: [] }).form.no_allergies, true);
  for (const bad of [undefined, {}, { ...FORM, meds: undefined }, { ...FORM, contacts: [{ name: 'A', phone: 'keine' }] }, { ...FORM, contacts: [{ phone: '123456' }] },
    { ...FORM, contacts: Array(4).fill(FORM.contacts[0]) }, { ...FORM, allergies: [{ reaction: 'Test' }] }, { ...FORM, note: 'x'.repeat(301) }]) assert.ok(cleanForm(bad).error);
});

test('Medikamente: neuere Dosis zählt, Widersprüche werden genannt, Abgesetztes und Altes ist nicht vorgewählt', () => {
  const report = (name, dose, status = 'aktuell', source_day = '2026-05-01') => ({ name, dose, status, source_day });
  const intake = (name, dose, day) => ({ name, dose, day });
  const out = Object.fromEntries(mergeMedications(
    [report('Mittel A', '5 mg'), report('Mittel B', '5 mg'), report('Mittel C', '1 mg', 'abgesetzt'), report('Mittel D', '1 mg', 'abgesetzt'), report('Mittel E', '5mg'), report('Mittel H', '1 mg')],
    [intake('mittel a', '10 mg', '2026-06-10'), intake('Mittel B', '10 mg', '2026-04-01'), intake('Mittel C', '', '2026-06-10'), intake('Mittel E', '5 mg', '2026-06-10'), intake('Mittel F', '2 mg', '2026-06-01'), intake('Mittel G', '', '2026-01-01')],
    [{ name: 'Mittel H', dose: 'eigene Dosis' }], '2026-06-15',
  ).map((m) => [m.name, m]));
  assert.deepEqual(Object.keys(out), ['Mittel A', 'Mittel B', 'Mittel C', 'Mittel E', 'Mittel F', 'Mittel G']);
  assert.deepEqual(Object.values(out).map((m) => m.dose), ['10 mg', '5 mg', '1 mg', '5 mg', '2 mg', '']);
  assert.deepEqual(Object.values(out).map((m) => m.preset), [true, true, false, true, true, false]);
  assert.match(out['Mittel A'].hint, /5 mg \(Arztbericht\), 10 mg/);
  assert.match(out['Mittel C'].hint, /abgesetzt/);
  assert.equal(out['Mittel E'].hint, '');
});

test('Notfallblatt speichern, Auswahl merken, Änderungen protokollieren', async (t) => {
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => srv.kill());
  for (let i = 0; i < 300; i++) { try { await fetch(`http://127.0.0.1:${PORT}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  let cookie;
  const call = (method, p, body) => fetch(`http://127.0.0.1:${PORT}/api${p}`, { method, headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
  assert.equal((await call('GET', '/emergency')).status, 401);
  cookie = (await call('POST', '/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];
  const get = async () => (await call('GET', '/emergency')).json();

  const empty = await get();
  assert.deepEqual([empty.form.allergies, empty.form.no_allergies, empty.medications, empty.diagnoses], [[], false, [], []]);

  await call('POST', '/diagnoses', { name: 'Testdiagnose', status: 'bestaetigt', begin_on: '2018' });
  await call('POST', '/diagnoses', { name: 'Testverdacht', status: 'verdacht' });
  await call('POST', '/intakes', { medication: 'Testmittel', dose: '5 mg', taken_at: `${empty.today}T08:00` });
  let d = await get();
  assert.deepEqual(d.diagnoses.map((x) => [x.name, x.detail, x.on]), [['Testdiagnose', 'seit 2018', true], ['Testverdacht', 'Verdacht', false]]);
  assert.deepEqual(d.medications.map((x) => [x.name, x.dose, x.on]), [['Testmittel', '5 mg', true]]);

  assert.equal((await call('PUT', '/emergency/selection', { key: 'd:999', on: true })).status, 400);
  await call('PUT', '/emergency/selection', { key: d.diagnoses[0].key, on: false });
  assert.equal((await call('PUT', '/emergency', { full_name: 'x' })).status, 400);
  assert.equal((await call('PUT', '/emergency', FORM)).status, 200);
  d = await get();
  assert.equal(d.diagnoses[0].on, false); // Auswahl überlebt das Speichern
  assert.equal(d.form.contacts[0].phone, '+41 00 000 00 00');
  const log = (await (await call('GET', '/audit')).json()).filter((r) => r.parameter === 'Notfallblatt');
  assert.deepEqual(log.map((r) => r.field).sort(), ['Allergien', 'Hinweise', 'Name', 'Notfallkontakte']);
});
