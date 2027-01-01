import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';
import { PDFDocument } from '@cantoo/pdf-lib';
import { parsePartial, formatPartial, firstDay, lastDay, isBefore, compatible, rangeProblems } from '../src/partial-date.js';
import { draftFromExtraction, cleanDraft } from '../src/review.js';

const PORT = 4047;
const URL_ = `http://127.0.0.1:${PORT}`;
// Einfarbiges Bild
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('Datum nur mit Jahr oder Monat', () => {
  assert.deepEqual(['2018', '5.2018', '05/2018', '9.5.2018', '2018-05', '2018-05-09', ''].map(parsePartial), ['2018', '2018-05', '2018-05', '2018-05-09', '2018-05', '2018-05-09', '']);
  assert.deepEqual(['18', '13.2018', '31.2.2018', '1800', 'früher', '2018-5'].map(parsePartial), Array(6).fill(null));
  assert.deepEqual(['2018', '2018-05', '2018-05-09', null].map(formatPartial), ['2018', '05.2018', '09.05.2018', '']);
  assert.deepEqual([firstDay('2018'), firstDay('2018-05'), lastDay('2018'), lastDay('2020-02')], ['2018-01-01', '2018-05-01', '2018-12-31', '2020-02-29']);
  assert.deepEqual([isBefore('2018', '2018-05'), isBefore('2017', '2018-05'), compatible('2018', '2018-05'), compatible('2018-04', '2018-05')], [false, true, true, false]);
  assert.deepEqual(rangeProblems('2020', '2019', '2021-01-01').map((p) => p.field), ['end']);
  assert.deepEqual(rangeProblems('2022', 'x', '2021-01-01').map((p) => p.field), ['begin', 'end']);
  assert.deepEqual(rangeProblems('2021', '', '2021-01-01'), []);
});

test('Entwürfe von vor dem Update behalten das Jahr', () => {
  assert.equal(cleanDraft({ suggestions: [{ kind: 'diagnose', name: 'A', since_year: '2018' }] }).suggestions[0].begin, '2018');
  const d = draftFromExtraction({ events: [{ name: 'A', kind: 'eingriff', begin: '2018-05' }, { name: 'B', kind: 'anderes', begin: 'früher' }, null] });
  assert.deepEqual(d.suggestions.map((s) => [s.kind, s.begin, s.take]), [['eingriff', '05.2018', null], ['ereignis', '', null]]);
});

// Alle Angaben sind erfunden
test('Krankheitshistorie und mehrseitige Scans', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-hist-'));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_REPLY: path.join(dir, 'reply'), MOCK_LOG: path.join(dir, 'log') };
  fs.writeFileSync(env.MOCK_LOG, '');
  // Datenbank von vor dem Update
  const db = new Database(env.DB_PATH);
  db.exec("CREATE TABLE diagnoses (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, status TEXT NOT NULL, since_year INTEGER); INSERT INTO diagnoses (name, status, since_year) VALUES ('Testdiagnose alt', 'bestaetigt', 2015), ('Testdiagnose ohne', 'verdacht', NULL)");
  const srv = spawn(process.execPath, ['--import', './test/mock-anthropic.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => { db.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  let cookie = '';
  const call = async (method, p, body) => {
    const r = await fetch(URL_ + p, { method, headers: { cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: r.status, headers: r.headers, body: await r.json() };
  };
  const uploadPages = async (files) => {
    const fd = new FormData();
    for (const [name, content, type] of files) fd.append('files', new Blob([content], { type }), name);
    const r = await fetch(`${URL_}/api/documents/pages`, { method: 'POST', headers: { cookie }, body: fd });
    return { status: r.status, body: await r.json() };
  };
  assert.equal((await uploadPages([['a.png', PNG, 'image/png']])).status, 401);
  cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];
  const get = async (p) => (await call('GET', p)).body;

  // Umstellung
  let ov = await get('/api/overview');
  assert.deepEqual(ov.diagnoses.map((d) => [d.kind, d.name, d.begin_on]), [['diagnose', 'Testdiagnose alt', '2015'], ['diagnose', 'Testdiagnose ohne', null]]);
  assert.equal(ov.input[0].seit, 2015);

  // Seiten zusammenfassen: ein Befund, ein Aufruf, PDF in der gewählten Reihenfolge
  const twoPages = await PDFDocument.create();
  twoPages.addPage([300, 400]);
  twoPages.addPage([300, 401]);
  const pdf = Buffer.from(await twoPages.save());
  fs.writeFileSync(env.MOCK_REPLY, JSON.stringify({
    doc_date: '2020-01-31', provider: 'Praxis Muster', doc_type: 'Arztbrief', values: [],
    diagnoses: [{ name: 'Testdiagnose alt', status: 'frueher', begin: '2015-03', end: '2019', quote: 'Testdiagnose alt 3/2015 bis 2019' }],
    events: [{ name: 'Testeingriff', kind: 'eingriff', begin: '2018', quote: 'Testeingriff 2018' }, { name: 'Falsch zugeordnet', kind: 'ereignis', quote: 'Falsch zugeordnet' }],
  }));
  assert.equal((await uploadPages([['a.png', PNG, 'image/png']])).status, 400);
  assert.equal((await uploadPages([['a.png', PNG, 'image/png'], ['b.png', PNG, 'image/png']])).status, 400);
  const broken = await uploadPages([['a.png', PNG, 'image/png'], ['b.pdf', 'kaputt', 'application/pdf']]);
  assert.deepEqual([broken.status, broken.body.error], [422, 'Diese Seiten sind nicht lesbar: 2.']);
  assert.deepEqual(await get('/api/documents'), []);
  const up = await uploadPages([['Prüfung 1.pdf', pdf, 'application/pdf'], ['2.png', PNG, 'image/png']]);
  assert.deepEqual(up.body, { id: 1, status: 'review', values: 0, suggestions: 3 });
  assert.equal(fs.readFileSync(env.MOCK_LOG, 'utf8').length, 1);
  const file = await PDFDocument.load(await (await fetch(`${URL_}/api/documents/1/file`, { headers: { cookie } })).arrayBuffer());
  assert.deepEqual(file.getPages().map((p) => Math.round(p.getSize().height)), [400, 401, 842]);
  assert.partialDeepStrictEqual((await get('/api/documents'))[0], { filename: 'Prüfung 1 (2 Dateien).pdf', mime: 'application/pdf', doc_type: 'Arztbrief' });
  assert.equal((await uploadPages([['2.png', PNG, 'image/png'], ['1.pdf', pdf, 'application/pdf']])).status, 409);
  assert.equal(fs.readFileSync(env.MOCK_LOG, 'utf8').length, 1);

  // Zuordnung ändern, einzeln bestätigen, vorhandenen Eintrag ergänzen
  const { draft } = await get('/api/documents/1/review');
  assert.equal(draft.suggestions[0].known.diagnose, 'ärztlich bestätigt, seit 2015');
  assert.deepEqual((await get('/api/overview')).events, []);
  draft.suggestions.forEach((s) => { s.take = true; });
  Object.assign(draft.suggestions[2], { kind: 'diagnose', status: 'verdacht', begin: '2030' });
  const bad = await call('POST', '/api/documents/1/confirm', draft);
  assert.deepEqual([bad.status, bad.body.problems.map((p) => [p.item, p.field])], [400, [[2, 'begin']]]);
  draft.suggestions[2].begin = '';
  assert.equal((await call('POST', '/api/documents/1/confirm', draft)).status, 200);
  ov = await get('/api/overview');
  assert.deepEqual(ov.diagnoses.map((d) => [d.name, d.status, d.begin_on, d.end_on, d.document_id]), [
    ['Falsch zugeordnet', 'verdacht', null, null, 1], ['Testdiagnose ohne', 'verdacht', null, null, null], ['Testdiagnose alt', 'frueher', '2015-03', '2019', 1],
  ]);
  assert.deepEqual(ov.events.map((d) => [d.kind, d.name, d.begin_on, d.source_label]), [['eingriff', 'Testeingriff', '2018', 'Arztbrief, Praxis Muster']]);
  assert.ok(!JSON.stringify(ov.input).includes('Testeingriff')); // geht nicht an die API

  // Von Hand: anlegen, ändern, beenden
  const add = (b) => call('POST', '/api/diagnoses', b);
  for (const b of [{ kind: 'constructor', name: 'x' }, { kind: 'eingriff', name: '' }, { kind: 'eingriff', name: 'x', begin_on: '2020', end_on: '2019' }, { kind: 'eingriff', name: 'x', begin_on: '1.1.2090' }, { kind: 'eingriff', name: 'x', document_id: 99 }, { kind: 'eingriff', name: 'testeingriff', begin_on: '5.2018' }]) {
    assert.equal((await add(b)).status, 400, JSON.stringify(b));
  }
  assert.equal((await add({ kind: 'eingriff', name: 'Testeingriff', begin_on: '2021' })).status, 200); // derselbe Eingriff nochmal, Jahre später
  ov = (await add({ kind: 'ereignis', name: 'Testereignis', begin_on: '3.2020', note: 'Testnotiz', document_id: 1 })).body;
  const event = ov.events.find((e) => e.name === 'Testereignis');
  assert.partialDeepStrictEqual(event, { status: '', begin_on: '2020-03', source_day: '2020-01-31', document_id: 1 });
  const open = ov.diagnoses.find((d) => d.name === 'Testdiagnose ohne');
  ov = (await call('PUT', `/api/diagnoses/${open.id}`, { kind: 'diagnose', name: open.name, status: 'verdacht', begin_on: '2019', end_on: '10.2020' })).body;
  assert.partialDeepStrictEqual(ov.diagnoses.find((d) => d.id === open.id), { status: 'frueher', begin_on: '2019', end_on: '2020-10' });
  const log = db.prepare("SELECT field, old_value, new_value FROM audit_log WHERE entity = 'diagnosis' AND entity_id = ? ORDER BY id").raw();
  assert.deepEqual(log.all(open.id), [['Status', 'Verdacht', 'früher'], ['Beginn', null, '2019'], ['Ende', null, '10.2020']]);
  assert.deepEqual(log.all(1).map((r) => r[0]), ['Status', 'Beginn', 'Ende', 'Quelle']);

  // Zeitachse und Ausdruck: nur ein Jahr steht am Jahresanfang und bleibt als Jahr lesbar
  const lane = (await get('/api/timeline')).filter((i) => i.lane === 'historie');
  assert.deepEqual(lane.map((i) => [i.label, i.day, i.date, i.to]), [
    ['Testdiagnose alt · früher · bis 2019', '2015-03-01', '2015-03', '2019-12-31'],
    ['Testdiagnose ohne · früher · bis 10.2020', '2019-01-01', '2019', '2020-10-31'],
    ['Testeingriff · Eingriff', '2021-01-01', '2021', null], ['Testereignis · Ereignis', '2020-03-01', '2020-03', null], ['Testeingriff · Eingriff', '2018-01-01', '2018', null],
  ]);
  assert.equal((await add({ kind: 'diagnose', name: 'Testbefund A', status: 'bestaetigt', document_id: 1 })).status, 200);
  assert.equal((await add({ kind: 'diagnose', name: 'Testbefund B', status: 'bestaetigt', document_id: 1 })).status, 200);
  const c = await get('/api/chronology');
  assert.deepEqual(c.zeitachse.map((z) => z.day), ['2021', '2020-03', '2020-01-31', '2019', '2018', '2015-03']);
  assert.deepEqual(c.historie.find((h) => h.name === 'Testereignis'), { art: 'Ereignis', name: 'Testereignis', status: '', datum: '03.2020', beginn: '03.2020', ende: '', notiz: 'Testnotiz', quelle: 'Arztbrief, Praxis Muster', block: '2020-03|1|Arztbrief, Praxis Muster' });
  assert.equal(c.historie.find((h) => h.name === 'Falsch zugeordnet').datum, '31.01.2020');
  const sameDay = c.historie.filter((h) => h.name === 'Testbefund A' || h.name === 'Testbefund B');
  assert.deepEqual(sameDay.map((h) => [h.name, h.datum, h.block]), [
    ['Testbefund A', '31.01.2020', '2020-01-31|1|Arztbrief, Praxis Muster'],
    ['Testbefund B', '31.01.2020', '2020-01-31|1|Arztbrief, Praxis Muster'],
  ]);
  assert.equal(c.historie[0].datum, '2021');
  assert.equal(c.historie.length, 8);

  // Bericht gelöscht: Verweis bleibt, auch nach einer Änderung
  await call('POST', '/api/documents/delete', { ids: [1] });
  ov = (await call('PUT', `/api/diagnoses/${event.id}`, { kind: 'ereignis', name: 'Testereignis', begin_on: '2020' })).body;
  assert.partialDeepStrictEqual(ov.events.find((e) => e.id === event.id), { document_id: null, source_label: 'Arztbrief, Praxis Muster', begin_on: '2020' });
  assert.equal((await call('DELETE', `/api/diagnoses/${event.id}`)).body.events.length, 2);
});
