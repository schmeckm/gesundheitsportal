import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';
import { parseNumber, draftFromExtraction, findProblems } from '../src/review.js';

// Alle Werte sind erfunden
const PORT = 3995;
const URL_ = `http://127.0.0.1:${PORT}`;
const EXTRACTION = {
  doc_date: '2020-03-01', provider: 'Praxis Muster', lab: 'Labor Muster', doc_type: 'Laborbefund', notes: 'Testnotiz', findings: ['Testauffälligkeit', 'Falsch erkannt'],
  values: [
    { parameter: 'Testwert A', value: 12, unit: 'mg/l', ref_low: 1, ref_high: 5, measured_on: null },
    { parameter: 'Testwert B', value: 3, unit: 'mg/l', ref_low: null, ref_high: null, measured_on: '2020-02-28' },
    { parameter: 'Kein Wert', value: 1, unit: null, ref_low: null, ref_high: null, measured_on: null },
    { parameter: 'Testwert C', value: null, value_text: 'negativ', unit: null, ref_low: null, ref_high: null, measured_on: null },
    { parameter: 'Testwert D', value: 9, unit: 'mg/l', ref_low: 1, ref_high: 5, measured_on: '2020-02-20' },
  ],
};

test('Zahlen, Text und unlesbare Angaben', () => {
  assert.deepEqual(['5,6', '5.6', '-1', '< 0,5', '1.234,5', '', '1e5', null].map(parseNumber), [5.6, 5.6, -1, null, null, null, null, null]);
  const d = draftFromExtraction({ doc_date: '03.2020', values: [{ parameter: 'A', value: 0, measured_on: 'März' }, null, 'x'] });
  assert.deepEqual([d.doc_date, d.values.length, d.values[0].value, d.values[0].measured_on], ['', 1, '0', '']);
  assert.deepEqual(draftFromExtraction(null).values, []);
  const v = { parameter: 'A', value: '1', ref_low: '9', ref_high: '2', measured_on: '2062-01-01' };
  assert.deepEqual(findProblems({ doc_date: '', values: [v, { removed: true }] }, '2020-01-01').map((p) => [p.row, p.field]), [[0, 'measured_on'], [0, 'ref_low']]);
});

test('Befund hochladen, prüfen und erst danach übernehmen', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-rev-'));
  const reply = path.join(dir, 'reply');
  const log = path.join(dir, 'log');
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_REPLY: reply, MOCK_LOG: log,
  };
  fs.writeFileSync(log, '');
  fs.writeFileSync(reply, JSON.stringify(EXTRACTION));
  let srv;
  let db;
  const start = async () => {
    srv = spawn(process.execPath, ['--import', './test/mock-anthropic.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
    for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  };
  const stop = () => new Promise((r) => { srv.once('exit', r); srv.kill(); });
  t.after(() => { db?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  await start();

  let cookie = '';
  const call = async (method, p, body) => {
    const r = await fetch(URL_ + p, { method, headers: { cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: r.status, headers: r.headers, body: await r.json() };
  };
  const uploadFile = async (content, name = 'Befund März.png', type = 'image/png') => {
    const fd = new FormData();
    fd.append('file', new Blob([content], { type }), name);
    const r = await fetch(`${URL_}/api/documents`, { method: 'POST', headers: { cookie }, body: fd });
    return { status: r.status, body: await r.json() };
  };
  const calls = () => fs.readFileSync(log, 'utf8').length;
  assert.equal((await uploadFile('a')).status, 401);
  cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];

  // Hochladen: wartet auf Prüfung, zählt nirgends
  const up = await uploadFile('Datei 1');
  assert.deepEqual(up.body, { id: 1, status: 'review', values: 5, suggestions: 0 });
  const empty = async () => {
    assert.deepEqual((await call('GET', '/api/parameters')).body, []);
    assert.deepEqual((await call('GET', '/api/trends')).body.series, []);
    assert.deepEqual((await call('GET', '/api/analysis')).body.laborwerte, []);
    assert.deepEqual((await call('GET', '/api/timeline')).body, []);
    assert.deepEqual((await call('GET', '/api/chronology')).body.ausreisser, []);
  };
  await empty();
  const [listed] = (await call('GET', '/api/documents')).body;
  assert.deepEqual([listed.filename, listed.status, listed.value_count], ['Befund März.png', 'review', 5]);

  // Dieselbe Datei nochmal: kein zweiter Aufruf der API
  const dup = await uploadFile('Datei 1', 'anderer Name.png');
  assert.deepEqual([dup.status, dup.body.duplicate.id, calls()], [409, 1, 1]);
  assert.deepEqual([(await uploadFile('x', 'a.txt', 'text/plain')).status, calls()], [400, 1]);

  // Original kommt entschlüsselt zurück, nur mit Anmeldung
  assert.equal(await (await fetch(`${URL_}/api/documents/1/file`, { headers: { cookie } })).text(), 'Datei 1');
  assert.equal((await fetch(`${URL_}/api/documents/1/file`)).status, 401);

  // Zwischenspeichern übersteht einen Neustart, weiterhin zählt nichts
  const { draft } = (await call('GET', '/api/documents/1/review')).body;
  assert.equal(draft.values[0].measured_on, '2020-03-01');
  draft.values[0].value = '1,2';
  draft.values[2].removed = true;
  draft.findings[1].removed = true;
  draft.values.push({ orig: null, parameter: 'Ergänzt', value: '7', unit: '', ref_low: '', ref_high: '', measured_on: '' });
  assert.equal((await call('PUT', '/api/documents/1/review', draft)).status, 200);
  await stop();
  await start();
  await empty();
  const again = (await call('GET', '/api/documents/1/review')).body.draft;
  assert.deepEqual([again.values[0].value, again.values[2].removed, again.values.length], ['1,2', true, 6]);

  // Fehlende Angaben verhindern die Übernahme
  const bad = await call('POST', '/api/documents/1/confirm', again);
  assert.deepEqual([bad.status, bad.body.problems.map((p) => [p.row, p.field])], [400, [[5, 'measured_on']]]);
  await empty();

  // Übernehmen, ein zweiter Klick verdoppelt nichts
  again.values[5].measured_on = '2020-03-01';
  const both = await Promise.all([call('POST', '/api/documents/1/confirm', again), call('POST', '/api/documents/1/confirm', again)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.deepEqual((await call('GET', '/api/parameters')).body, ['Ergänzt', 'Testwert A', 'Testwert B', 'Testwert C', 'Testwert D']);
  const vals = (await call('GET', '/api/documents/1/values')).body;
  assert.deepEqual(vals.map((v) => [v.parameter, v.value, v.value_text, v.measured_on]), [
    ['Ergänzt', 7, null, '2020-03-01'], ['Testwert A', 1.2, null, '2020-03-01'], ['Testwert B', 3, null, '2020-02-28'], ['Testwert C', null, 'negativ', '2020-03-01'], ['Testwert D', 9, null, '2020-02-20'],
  ]);
  assert.deepEqual((await call('GET', '/api/chronology')).body.ausreisser.map((a) => [a.day, a.text]), [['2020-02-20', 'Testwert D 9 mg/l (Referenz 1–5)'], ['2020-03-01', 'Testauffälligkeit']]);
  const audit = (await call('GET', '/api/audit')).body.map((a) => [a.parameter, a.field, a.old_value, a.new_value]);
  assert.deepEqual(audit, [['Befund 2020-03-01', 'geprüft', null, '5 Werte'], ['Kein Wert', 'gestrichen', '1', null], ['Ergänzt', 'neu', null, '7'], ['Testwert A', 'Wert', '12', '1,2']]);
  assert.equal((await call('PUT', '/api/documents/1/review', again)).status, 409);

  // Anderes Foto desselben Befunds: Datei neu, aber vorhandene Werte sind markiert
  assert.equal((await uploadFile('Datei 2')).status, 200);
  assert.deepEqual((await call('GET', '/api/documents/2/review')).body.draft.values.map((v) => v.known), [false, true, false, true, true]);

  // Gescheitertes Einlesen: per Knopf oder durch erneutes Hochladen wiederholen, ohne zweiten Eintrag
  fs.writeFileSync(reply, '{"values": [');
  assert.equal((await uploadFile('Datei 3')).status, 500);
  assert.equal((await call('POST', '/api/documents/3/read')).status, 500);

  // Am Limit abgeschnitten: Beim Befund ein klarer Fehler, auch wenn der Rest lesbar wäre
  fs.writeFileSync(reply, `ABGESCHNITTEN${JSON.stringify(EXTRACTION)}`);
  const cut = await call('POST', '/api/documents/3/read');
  assert.equal(cut.status, 500);
  assert.match(cut.body.error, /Bericht ist zu lang/);
  assert.match(cut.body.error, /Einstellungen/);
  assert.equal((await call('GET', '/api/documents')).body.find((d) => d.id === 3).status, 'error');
  // Akte fragen und Erklärung zeigen den lesbaren Teil mit Hinweis, eine leere Antwort ist ein Fehler
  for (const [p, body] of [['/api/chat', { message: 'Test' }], ['/api/explain', { parameter: 'Testwert A' }]]) {
    fs.writeFileSync(reply, 'ABGESCHNITTENErster Teil');
    assert.match((await call('POST', p, body)).body.reply, /^Erster Teil\n\n.*bricht hier ab/);
    for (const empty of ['ABGESCHNITTEN', '']) {
      fs.writeFileSync(reply, empty);
      const r = await call('POST', p, body);
      assert.deepEqual([r.status, /^Die Antwort war/.test(r.body.error)], [500, true]);
    }
  }
  fs.writeFileSync(reply, JSON.stringify(EXTRACTION));
  assert.deepEqual((await uploadFile('Datei 3')).body, { id: 3, status: 'review', values: 5, suggestions: 0 });
  assert.equal((await call('POST', '/api/documents/3/read')).status, 409);

  // Stand vor dem Update: Befund bleibt mit Werten erhalten und wird als doppelt erkannt
  await stop();
  db = new Database(env.DB_PATH);
  db.prepare('UPDATE documents SET fingerprint = NULL WHERE id = 1').run();
  await start();
  const n = calls();
  const old = await uploadFile('Datei 1');
  assert.deepEqual([old.status, old.body.duplicate.status, calls() - n], [409, 'done', 0]);
  assert.equal((await call('GET', '/api/documents/1/values')).body.length, 5);
});

test('Abgeschnittener Befund wird mit höherem Limit noch einmal gelesen', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-rev-cut-'));
  const reply = path.join(dir, 'reply');
  const log = path.join(dir, 'log');
  fs.writeFileSync(log, '');
  fs.writeFileSync(reply, JSON.stringify(EXTRACTION));
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: '4076', APP_USER: 'test', APP_PASSWORD: 'erstes-passwort',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_REPLY: reply, MOCK_LOG: log, MOCK_CUT_BELOW: '128000',
  };
  const srv = spawn(process.execPath, ['--import', './test/mock-anthropic.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(async () => {
    const ended = new Promise((done) => srv.on('exit', done));
    srv.kill();
    await ended;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  for (let i = 0; i < 300; i++) { try { await fetch('http://127.0.0.1:4076/healthz'); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  const login = await fetch('http://127.0.0.1:4076/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'test', password: 'erstes-passwort' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const fd = new FormData();
  fd.append('file', new Blob(['Langer Befund'], { type: 'image/png' }), 'Befund.png');
  const up = await fetch('http://127.0.0.1:4076/api/documents', { method: 'POST', headers: { cookie }, body: fd });
  assert.deepEqual(await up.json(), { id: 1, status: 'review', values: 5, suggestions: 0 });
  assert.equal(fs.readFileSync(log, 'utf8').length, 2);
});
