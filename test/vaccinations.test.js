import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DISEASES, diseasesOf } from '../src/vaccines.js';
import { DISEASES as CLIENT } from '../client/src/vaccines.js';

// Ausweis und Chargen sind erfunden, die KI ist nachgestellt
const PORT = 4171;
const URL_ = `http://127.0.0.1:${PORT}`;
const CARD = {
  doc_date: null, doc_type: 'Impfausweis', notes: '', findings: [], values: [],
  vaccinations: [
    { name: 'Boostrix', diseases: ['tetanus'], date: '2015-04-12', lot: 'TEST1', place: 'Praxis Muster', quote: '12.4.15 Boostrix TEST1' },
    { name: 'Unbekannt X', diseases: ['grippe', 'quatsch'], date: null, lot: null, quote: 'Unbekannt X' },
    { name: '', diseases: ['masern', 'mumps', 'roeteln'], date: '1985', quote: 'MMR 85' },
    null,
  ],
};

test('Krankheiten: Liste in Server und Oberfläche gleich, Produkte erkannt', () => {
  assert.deepEqual(CLIENT, DISEASES);
  assert.deepEqual(diseasesOf('Boostrix Polio'), ['diphtherie', 'tetanus', 'keuchhusten', 'polio']);
  assert.deepEqual(diseasesOf('PRIORIX-TETRA'), ['masern', 'mumps', 'roeteln', 'varizellen']);
  assert.deepEqual(diseasesOf('FSME-Immun 0.5 ml'), ['fsme']);
  assert.deepEqual(diseasesOf('Handschrift', ['x', 'hpv']), ['hpv']);
});

test('Impfausweis hochladen, prüfen, übernehmen. Von Hand eintragen, ändern, löschen', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-impf-'));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_REPLY: path.join(dir, 'reply'), MOCK_LOG: path.join(dir, 'log') };
  fs.writeFileSync(env.MOCK_REPLY, JSON.stringify(CARD));
  const srv = spawn(process.execPath, ['--import', './test/mock-anthropic.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  let cookie = '';
  const call = async (method, p, body) => {
    const r = await fetch(URL_ + p, { method, headers: { cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: r.status, headers: r.headers, body: await r.json() };
  };
  const uploadFile = async (content) => {
    const fd = new FormData();
    fd.append('file', new Blob([content], { type: 'image/png' }), 'Ausweis.png');
    return (await fetch(`${URL_}/api/documents`, { method: 'POST', headers: { cookie }, body: fd })).json();
  };
  for (const p of ['/api/vaccinations', '/api/prevention']) assert.equal((await call('GET', p)).status, 401);
  cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];
  const get = async (p) => (await call('GET', p)).body;

  assert.deepEqual(await uploadFile('Ausweis 1'), { id: 1, status: 'review', values: 0, suggestions: 3 });
  assert.deepEqual(await get('/api/vaccinations'), []); // vor der Bestätigung zählt nichts
  const { draft } = await get('/api/documents/1/review');
  assert.equal(draft.doc_type, 'Impfausweis');
  assert.deepEqual(draft.suggestions.map((s) => [s.kind, s.name, s.begin, s.diseases]), [
    ['impfung', 'Boostrix', '12.04.2015', ['diphtherie', 'tetanus', 'keuchhusten']], // das Produkt geht vor
    ['impfung', 'Unbekannt X', '', ['grippe']],
    ['impfung', 'Impfung gegen Masern, Mumps, Röteln', '1985', ['masern', 'mumps', 'roeteln']],
  ]);

  // Ohne lesbares Datum geht nichts durch
  draft.suggestions.forEach((s) => { s.take = true; });
  draft.suggestions[2].diseases = [];
  const bad = await call('POST', '/api/documents/1/confirm', draft);
  assert.deepEqual([bad.status, bad.body.problems.map((p) => [p.item, p.field])], [400, [[1, 'begin'], [2, 'diseases']]]);
  draft.suggestions[1].take = false;
  draft.suggestions[2].diseases = ['masern', 'mumps', 'roeteln'];
  assert.equal((await call('POST', '/api/documents/1/confirm', draft)).status, 200);
  let list = await get('/api/vaccinations');
  assert.deepEqual(list.map((v) => [v.name, v.given_on, v.lot, v.place, v.document_id]), [['Boostrix', '2015-04-12', 'TEST1', 'Praxis Muster', 1], ['Impfung gegen Masern, Mumps, Röteln', '1985', null, null, 1]]);
  assert.ok((await get('/api/timeline')).some((i) => i.label === 'Impfung: Boostrix' && i.day === '2015-04-12'));
  assert.deepEqual(await get('/api/chat/reports'), { reports: [], omitted: 0 });

  // Derselbe Ausweis noch einmal fotografiert: erkannt, nicht verdoppelt
  await uploadFile('Ausweis 2');
  const again = (await get('/api/documents/2/review')).draft;
  assert.deepEqual(again.suggestions.map((s) => s.known.impfung), ['Boostrix, 12.04.2015', null, 'Impfung gegen Masern, Mumps, Röteln, 1985']);
  again.suggestions.forEach((s) => { s.take = s.begin !== ''; });
  assert.equal((await call('POST', '/api/documents/2/confirm', again)).status, 200);
  assert.equal((await get('/api/vaccinations')).length, 2);

  // Von Hand
  const post = (body) => call('POST', '/api/vaccinations', body);
  assert.equal((await post({ diseases: [], given_on: '2020' })).status, 400);
  assert.equal((await post({ diseases: ['fsme'], given_on: '31.02.2020' })).status, 400);
  assert.equal((await post({ diseases: ['fsme'], given_on: '2999' })).status, 400);
  assert.equal((await post({ name: 'boostrix', diseases: ['tetanus'], given_on: '12.04.2015' })).status, 409);
  list = (await post({ diseases: ['fsme'], given_on: '05.2024' })).body;
  assert.partialDeepStrictEqual(list[0], { name: 'Impfung gegen Zecken (FSME)', given_on: '2024-05', document_id: null });
  list = (await call('PUT', `/api/vaccinations/${list[0].id}`, { name: 'Encepur', diseases: ['fsme'], given_on: '03.05.2024' })).body;
  assert.partialDeepStrictEqual(list[0], { name: 'Encepur', given_on: '2024-05-03' });
  assert.equal((await call('DELETE', `/api/vaccinations/${list[0].id}`)).body.length, 2);
  assert.equal((await call('DELETE', '/api/vaccinations/99')).status, 404);

  // Ausweis gelöscht: die Impfung bleibt, der Link fällt weg
  await call('POST', '/api/documents/delete', { ids: [1, 2] });
  assert.partialDeepStrictEqual((await get('/api/vaccinations'))[0], { name: 'Boostrix', document_id: null, source_label: 'Impfausweis' });
});
