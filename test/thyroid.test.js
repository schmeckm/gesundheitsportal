import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';
import { buildThyroid, thyroidKind, lage, bewerte, tshIndex, INDEX_RANGE } from '../src/thyroid.js';

// Alle Werte sind erfunden
const row = (parameter, value, unit, o) => ({ id: 1, measured_on: '2020-01-01', parameter, value, value_text: null, unit, ref_low: null, ref_high: null, source: 'lab', ...o });
const one = (...rows) => buildThyroid(rows)[0];

test('Formel mit natürlichem Logarithmus und Bereich aus Jostel et al. 2009', () => {
  assert.equal(tshIndex(1, 20), 2.69); // ln(1) = 0
  assert.equal(tshIndex(2, 15), 2.71); // 0,6931 + 2,0175
  assert.deepEqual(INDEX_RANGE, { low: 1.35, high: 4.05 });
});

test('Namen: Schreibweisen ja, verwandte Werte nein', () => {
  assert.deepEqual(['TSH basal', 'Freies T4 (fT4)', 'Free T4', 'T3 frei', 'Freies Thyroxin (T4)', 'Freies Trijodthyronin (T3)', 'Free T3'].map(thyroidKind), ['tsh', 'ft4', 'ft4', 'ft3', 'ft4', 'ft3', 'ft3']);
  for (const n of ['TSH-Rezeptor-Antikörper', 'T4 gesamt', 'T3', 'TPO-AK', 'constructor', '']) assert.equal(thyroidKind(n), null);
});

test('Index nur aus TSH und fT4 vom selben Tag', () => {
  const days = buildThyroid([row('TSH', 2, 'mU/l'), row('fT4', 15, 'pmol/l', { measured_on: '2020-01-02' })]);
  assert.deepEqual(days.map((d) => [d.day, d.index, d.grund]), [['2020-01-02', null, 'TSH fehlt an diesem Tag'], ['2020-01-01', null, 'fT4 fehlt an diesem Tag']]);
  for (const u of ['mU/l', 'mIU/L', 'µIU/ml', 'μU/mL']) assert.equal(one(row('TSH', 2, u), row('fT4', 15, 'pmol/L')).index, 2.71);
});

test('Andere Einheit, ungenaue und widersprüchliche Werte ergeben einen Grund statt einer Zahl', () => {
  const ft4 = row('fT4', 15, 'pmol/l');
  assert.match(one(row('TSH', 2, 'mU/l'), row('fT4', 1.2, 'U/l')).grund, /U\/l/);
  assert.match(one(row('TSH', 2, null), ft4).grund, /ohne Einheit/);
  assert.match(one(row('TSH', 0.01, 'mU/l', { value_text: '< 0,01' }), ft4).grund, /genauer/);
  assert.match(one(row('TSH', 0, 'mU/l'), ft4).grund, /genauer/);
  assert.match(one(row('TSH', 2, 'mU/l'), row('TSH', 3, 'mU/l'), ft4).grund, /mehrere/);
  // Derselbe Wert doppelt oder zusätzlich in ng/dl stört nicht
  const d = one(row('TSH', 2, 'mU/l'), row('TSH basal', 2, 'mIU/l', { id: 7, ref_low: 1, ref_high: 5, source: 'manuell' }), ft4, row('fT4', 1.2, 'ng/dl'));
  assert.equal(d.index, 2.71);
  assert.deepEqual(d.tsh.map((v) => [v.lage, v.ref_high, v.manuell]), [[null, 5, [7]]]);
});

test('fT4 in ng/dl und ng/l wird für den Index umgerechnet', () => {
  const tsh = row('TSH', 2, 'mU/l');
  for (const [v, u] of [[1.2, 'ng/dl'], [12, 'ng/l'], [12, 'pg/ml']]) {
    const d = one(tsh, row('fT4', v, u, { ref_low: v / 2, ref_high: v * 1.5, ref_source: 'Quelle' }));
    // 12 ng/l geteilt durch 776,87 g/mol sind 15,45 pmol/l, ln(2) + 0,1345 × 15,45 = 2,77
    assert.deepEqual([d.index, d.ft4_wert, d.ft4_original], [2.77, 15.45, `${v} ${u}`]);
    // Angezeigt wird weiter die Angabe aus dem Befund
    assert.deepEqual([d.ft4[0].wert, d.ft4[0].einheit, d.ft4[0].lage, d.ft4[0].ref_source], [v, u, 50, 'Quelle']);
  }
  assert.equal(one(tsh, row('fT4', 1.2, 'ng/dl'), row('fT4', 12, 'ng/l')).index, 2.77);
  assert.match(one(tsh, row('fT4', 1.2, 'ng/dl'), row('fT4', 18, 'ng/l')).grund, /mehrere/);
  assert.match(one(tsh, row('fT4', 0.4, 'ng/dl', { value_text: '< 0,4' })).grund, /genauer/);
});

test('Lage im Referenzbereich', () => {
  assert.deepEqual([3, 5, 7, 2, 9].map((value) => lage({ value, ref_low: 3, ref_high: 7 })), [0, 50, 100, -25, 150]);
  assert.equal(lage({ value: 3, ref_low: null, ref_high: 7 }), null);
  assert.equal(lage({ value: 3, ref_low: 7, ref_high: 7 }), null);
  const ft3 = (value) => row('fT3', value, 'pmol/l', { ref_low: 3, ref_high: 7 });
  const ft4 = row('fT4', 18, 'pmol/l', { ref_low: 10, ref_high: 20 });
  const pick = ({ lage: l, abstand }) => [l.ft3, l.ft4, abstand];
  assert.deepEqual(pick(one(ft3(5), ft4)), [50, 80, 30]);
  assert.deepEqual(pick(one(ft3(5), ft3(6), ft4)), [null, 80, null]);
  assert.deepEqual(pick(one(ft4)), [null, 80, null]);
});

test('Bewertung nach dem Referenzbereich', () => {
  const b = (value, o) => { const u = bewerte({ value, ref_low: 10, ref_high: 20, ...o }); return u && [u.stufe, u.richtung].filter(Boolean).join(' '); };
  assert.deepEqual([9.99, 10, 10.9, 11, 15, 19, 19.1, 20, 20.01].map((v) => b(v)), [
    'auffällig zu tief', 'grenzwertig eher tief', 'grenzwertig eher tief', 'gut', 'gut', 'gut', 'grenzwertig eher hoch', 'grenzwertig eher hoch', 'auffällig zu hoch',
  ]);
  // Ohne oder mit unsinnigem Bereich keine Bewertung, einseitig nur drinnen oder draussen
  assert.equal(b(15, { ref_low: null, ref_high: null }), null);
  assert.equal(b(15, { ref_low: 20, ref_high: 10 }), null);
  assert.deepEqual([b(20, { ref_low: null }), b(21, { ref_low: null })], ['gut', 'auffällig zu hoch']);
  // Ungenaue Werte nur, wenn sie eindeutig ausserhalb liegen
  assert.equal(b(5, { value_text: '< 5' }), 'auffällig zu tief');
  assert.equal(b(null, { value_text: '> 30,5' }), 'auffällig zu hoch');
  assert.equal(b(12, { value_text: '< 12' }), null);
  assert.equal(b(null, { value_text: 'negativ' }), null);
  const d = one(row('TSH', 2, 'mU/l', { ref_low: 1, ref_high: 5 }), row('fT4', 15, 'pmol/l'));
  assert.deepEqual([d.tsh[0].urteil, d.ft4[0].urteil, d.index_urteil], [{ stufe: 'gut' }, null, { stufe: 'gut' }]);
  assert.equal(one(row('TSH', 0.1, 'mU/l'), row('fT4', 15, 'pmol/l')).index_urteil.richtung, 'zu tief');
});

test('Eintragen, doppelte Werte, Löschen und Chronologie', async (t) => {
  const PORT = 3992;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-thy-'));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  let db;
  t.after(() => { db?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`http://127.0.0.1:${PORT}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const call = (p, body, cookie) => fetch(`http://127.0.0.1:${PORT}${p}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
  const cookie = (await call('/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];
  const json = async (p, body) => (await call(p, body, cookie)).json();

  db = new Database(env.DB_PATH);
  // Schon eingelesener Befund mit eigener Schreibweise
  db.prepare("INSERT INTO documents (id, filename, mime, stored_path, doc_date, status, person_id) VALUES (1, 't.pdf', 'application/pdf', '', '2020-01-01', 'done', 1)").run();
  const lab = db.prepare("INSERT INTO measurements (document_id, measured_on, parameter, value, unit, person_id) VALUES (1, '2020-01-01', 'TSH basal', 2, 'mIU/l', 1)").run().lastInsertRowid;

  const tsh = { value: '2,0', unit: 'mU/l' };
  const ft4 = { value: '15', unit: 'pmol/l', ref_low: '10', ref_high: '20' };
  assert.equal((await call('/api/thyroid', { measured_on: '2020-01-01', tsh })).status, 401);
  for (const bad of [
    {}, { measured_on: '2020-01-01' }, { measured_on: '2999-01-01', tsh }, { measured_on: '2020-02-31', tsh },
    { measured_on: '2020-01-01', tsh: { value: 'x', unit: 'mU/l' } }, { measured_on: '2020-01-01', tsh: { value: '2', unit: 'kg' } },
    { measured_on: '2020-01-01', tsh, ft4: { ...ft4, value: '' } }, { measured_on: '2020-01-01', ft4: { ...ft4, ref_low: '30' } },
  ]) assert.equal((await call('/api/thyroid', bad, cookie)).status, 400);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM measurements').get().n, 1);

  assert.deepEqual(await json('/api/thyroid', { measured_on: '2020-01-01', tsh, ft4 }), { saved: ['fT4'], existing: ['TSH'] });
  assert.deepEqual(await json('/api/thyroid', { measured_on: '2020-02-01', tsh: { ...tsh, value: '3' } }), { saved: ['TSH'], existing: [] });
  assert.deepEqual(db.prepare("SELECT parameter, unit FROM measurements WHERE measured_on = '2020-02-01'").get(), { parameter: 'TSH basal', unit: 'mIU/l' });
  assert.deepEqual(await json('/api/thyroid', { measured_on: '2020-03-01', tsh: { ...tsh, value: '2,5' }, ft4 }), { saved: ['TSH', 'fT4'], existing: [] });

  // Derselbe Wert in anderer Einheit zählt nur einmal
  assert.deepEqual(await json('/api/thyroid', { measured_on: '2020-01-01', ft4: { value: '1,165', unit: 'ng/dl' } }), { saved: [], existing: ['fT4'] });

  const { tage } = await json('/api/thyroid');
  assert.deepEqual(tage.map((d) => [d.day, d.index]), [['2020-03-01', 2.93], ['2020-02-01', null], ['2020-01-01', 2.71]]);
  assert.equal(tage[2].ft4[0].lage, 50);
  assert.deepEqual((await json('/api/chronology')).schilddruese.tage.map((d) => [d.day, d.index]), [['2020-03-01', 2.93], ['2020-01-01', 2.71]]);

  // Werte aus Befunden bleiben, nur die Eingabe von Hand geht weg
  assert.deepEqual(await json('/api/thyroid/delete', { ids: [Number(lab), ...tage[0].tsh[0].manuell] }), { deleted: 1 });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM measurements').get().n, 4);
});
