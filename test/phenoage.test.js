import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { buildPhenoAge, markerKey, phenoAge, FORMULA, MARKERS } from '../src/phenoage.js';

// Alle Werte sind erfunden
const SI = { albumin: 45, kreatinin: 80, glukose: 5, crp: 0.1, lymphozyten: 30, mcv: 90, rdw: 13, ap: 70, leukozyten: 5 };
const DAY = '2020-01-01';
const BIRTH = '1970-01-01';
const rows = (over = {}, day = DAY) => Object.entries({
  Albumin: [45, 'g/l'], Kreatinin: [80, 'µmol/l'], Glukose: [5, 'mmol/l'], CRP: [1, 'mg/l'], Lymphozyten: [30, '%'], MCV: [90, 'fl'],
  RDW: [13, '%'], 'Alkalische Phosphatase': [70, 'U/l'], Leukozyten: [5, 'G/l'], ...over,
}).filter(([, v]) => v).map(([parameter, [value, unit, value_text = null]]) => ({ measured_on: day, parameter, value, unit, value_text }));
const one = (over, birth = BIRTH) => buildPhenoAge(rows(over), birth).tage[0];
const grund = (over) => one(over).fehlt.map((f) => `${f.name}: ${f.grund}`);

test('Formel stimmt mit einem unabhängig veröffentlichten Rechenbeispiel überein', () => {
  // Erfundenes Beispiel von shaduf.ai/p/aging-clocks/tools-and-access, gerechnet mit BioAge und ln(CRP)
  assert.ok(Math.abs(phenoAge(SI, 50) - 41.2234126846) < 1e-6);
  // Derselbe Weg wie in der Studie, über die Sterbewahrscheinlichkeit
  const xb = -19.90667 - 0.03359355 * 45 + 0.009506491 * 80 + 0.1953192 * 5 + 0.09536762 * Math.log(0.1) - 0.01199984 * 30 + 0.02676401 * 90 + 0.3306156 * 13 + 0.001868778 * 70 + 0.05542406 * 5 + 0.08035356 * 50;
  const M = 1 - Math.exp((-1.51714 * Math.exp(xb)) / 0.007692696);
  assert.ok(Math.abs(M - 0.02117684) < 1e-7);
  assert.ok(Math.abs(phenoAge(SI, 50) - (141.50225 + Math.log(-0.0055305 * Math.log(1 - M)) / 0.090165)) < 1e-6);
});

test('Gerundet stehen die Gewichte so in Tabelle 1 der Originalarbeit', () => {
  const table = { albumin: -0.0336, kreatinin: 0.0095, glukose: 0.1953, crp: 0.0954, lymphozyten: -0.012, mcv: 0.0268, rdw: 0.3306, ap: 0.0019, leukozyten: 0.0554 };
  assert.deepEqual(Object.fromEntries(MARKERS.map((m) => [m.key, Number(m.weight.toFixed(4))])), table);
  assert.equal(Number(FORMULA.age.toFixed(4)), 0.0804);
});

test('Andere Einheiten ergeben dasselbe Alter', () => {
  const si = one();
  assert.equal(si.bio, 41.2);
  assert.equal(si.abstand, -8.8);
  // Mit den Zahlen aus der Hilfe lässt sich das Ergebnis nachrechnen
  assert.equal(Math.round((141.50225 + (Math.log((0.0055305 * 1.51714) / 0.007692696) + si.summe) / 0.090165) * 10) / 10, si.bio);
  const other = one({ Albumin: [4.5, 'g/dl'], Kreatinin: [0.905, 'mg/dl'], Glukose: [90.08, 'mg/dl'], CRP: [0.1, 'mg/dl'], Lymphozyten: [0.3, 'l/l'], MCV: [90, 'µm³'], Leukozyten: [5000, '/µl'] });
  assert.equal(other.bio, si.bio);
  assert.equal(other.werte.find((w) => w.key === 'kreatinin').original, '0.905 mg/dl');
  assert.equal(si.werte.find((w) => w.key === 'crp').value, 0.1);
});

test('Namen: nur die gemeinten Blutwerte', () => {
  for (const [n, k] of [['hs-CRP', 'crp'], ['CRP (hs)', 'crp'], ['CRP', 'crp'], ['Lymphozyten %', 'lymphozyten'], ['Lymphozyten relativ', 'lymphozyten'], ['EVB', 'rdw'], ['Glucose nüchtern', 'glukose'], ['Nüchternglukose', 'glukose'], ['Kreatinin im Serum', 'kreatinin'], ['AP', 'ap'], ['Leukozyten', 'leukozyten']]) assert.equal(markerKey(n), k, n);
  for (const n of ['RDW-SD', 'Lymphozyten absolut', 'Albumin im Urin', 'Kreatinin (Urin)', 'Glukose, Urin', 'Mittlere Blutglukose', 'MCH', 'Albumin/Kreatinin-Quotient', 'TSH', '']) assert.equal(markerKey(n), null, n);
});

test('Fehlt ein Wert oder ist er ungenau, wird nichts geschätzt', () => {
  assert.deepEqual(grund({ CRP: null }), ['CRP: nicht gemessen']);
  assert.equal(one({ CRP: null }).bio, null);
  assert.deepEqual(grund({ CRP: [0.6, 'mg/l', '< 0,6'] }), ['CRP: «< 0,6» ist kein genauer Zahlenwert']);
  assert.deepEqual(grund({ Lymphozyten: [1.5, 'G/l'] }), ['Lymphozyten: liegt in G/l vor, nötig ist %']);
  assert.deepEqual(grund({ RDW: [42, 'fl'] }), ['RDW: liegt in fl vor, nötig ist %']);
  assert.deepEqual(grund({ MCV: [90, ''] }), ['MCV: ohne Einheit']);
  assert.match(grund({ Albumin: [45, 'mg/l'] })[0], /unplausibel/);
  assert.match(grund({ CRP: [0, 'mg/l'] })[0], /unplausibel/);
});

test('Doppelte zählen einmal, widersprüchliche gar nicht, hs-CRP geht vor', () => {
  const plus = (...extra) => buildPhenoAge([...rows(), ...extra.map((e) => ({ measured_on: DAY, value_text: null, ...e }))], BIRTH).tage[0];
  assert.equal(plus({ parameter: 'Creatinin', value: 0.9, unit: 'mg/dl' }).bio, 41.2);
  assert.equal(plus({ parameter: 'Lymphozyten', value: 1.5, unit: 'G/l' }).bio, 41.2);
  assert.match(plus({ parameter: 'Glukose', value: 6, unit: 'mmol/l' }).fehlt[0].grund, /mehrere verschiedene/);
  const hs = buildPhenoAge([...rows({ CRP: [5, 'mg/l', '< 5'] }), { measured_on: DAY, parameter: 'hs-CRP', value: 1, unit: 'mg/l', value_text: null }], BIRTH).tage[0];
  assert.equal(hs.bio, 41.2);
});

test('Werte aus verschiedenen Blutentnahmen werden nicht gemischt, die Lücke wird genannt', () => {
  const r = buildPhenoAge([...rows({ CRP: null, RDW: null }, '2021-01-01'), ...rows({ Albumin: null }, '2022-01-01'), { measured_on: '2022-02-01', parameter: 'CRP', value: 1, unit: 'mg/l' }], BIRTH);
  assert.deepEqual(r.tage.map((t) => t.bio), [null, null, null]);
  assert.equal(r.luecke.day, '2022-01-01');
  assert.deepEqual(r.luecke.fehlt.map((f) => f.name), ['Albumin']);
  // Nach einer vollständigen Blutentnahme zählt nur, was danach kam
  assert.equal(buildPhenoAge([...rows({ CRP: null }, '2019-01-01'), ...rows()], BIRTH).luecke, null);
});

test('Ohne Geburtsdatum und unter 20 Jahren keine Berechnung', () => {
  assert.equal(one({}, null).bio, null);
  assert.deepEqual(one({}, null).fehlt, []);
  const young = one({}, '2005-01-01');
  assert.deepEqual([young.bio, young.zu_jung], [null, true]);
});

test('Profil und Abfrage im Portal', async (t) => {
  const PORT = 4093;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-pheno-'));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  let db;
  t.after(() => { db?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${PORT}`;
  for (let i = 0; i < 300; i++) { try { await fetch(`${base}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const call = (method, p, body, cookie) => fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
  const cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];
  const get = async (p) => (await call('GET', p, undefined, cookie)).json();
  const save = async (body) => (await call('PUT', '/api/profile', body, cookie)).status;

  assert.equal((await call('GET', '/api/phenoage')).status, 401);
  db = new Database(env.DB_PATH);
  const add = db.prepare('INSERT INTO measurements (measured_on, parameter, value, value_text, unit, source, person_id) VALUES (@measured_on, @parameter, @value, @value_text, @unit, @source, 1)');
  for (const r of rows()) add.run({ ...r, source: 'lab' });
  add.run({ measured_on: DAY, parameter: 'Blutzucker', value: 9, value_text: null, unit: 'mmol/l', source: 'apple' });
  assert.equal((await get('/api/phenoage')).tage[0].bio, null);

  for (const birth_date of ['1970-02-30', '1899-12-31', '2999-01-01', 'gestern', 5, null]) assert.equal(await save({ birth_date }), 400, String(birth_date));
  assert.equal(await save({}), 400);
  assert.equal(await save({ height_cm: 180 }), 200);
  assert.equal(await save({ birth_date: BIRTH }), 200);
  assert.deepEqual(await get('/api/profile'), { height_cm: '180', birth_date: BIRTH });
  const r = await get('/api/phenoage');
  assert.deepEqual([r.geburtsdatum, r.tage.length, r.tage[0].bio], [BIRTH, 1, 41.2]);
  assert.equal(await save({ birth_date: '' }), 200);
  assert.deepEqual(await get('/api/profile'), { height_cm: '180' });
});
