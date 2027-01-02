import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Alle Angaben sind erfunden
const PORT = 4033;
const URL_ = `http://127.0.0.1:${PORT}`;
const LETTER = {
  doc_date: '2020-01-31', provider: 'Praxis Muster', doc_type: 'Arztbrief', notes: 'Testzusammenfassung', findings: ['Testauffälligkeit'], values: [],
  diagnoses: [
    { name: 'Testdiagnose A', status: 'verdacht', begin: null, quote: 'V. a. Testdiagnose A' },
    { name: 'Testdiagnose B', status: 'bestaetigt', begin: 2018, quote: 'Eine andere Zeile' },
    { name: 'Testdiagnose C', status: 'vielleicht', quote: 'Testdiagnose C' },
    null, { name: '' },
  ],
  medications: [{ name: 'Testpräparat', dose: '10 mg 1-0-0', status: 'aktuell', quote: 'Testpräparat 10 mg 1-0-0' }],
  checkups: [
    { name: 'Testkontrolle', due: null, after: { n: 1, unit: 'monate' }, quote: 'Testkontrolle in 1 Monat' },
    { name: 'Spätkontrolle', due: '2099-01-01', after: null, quote: 'Spätkontrolle am 1.1.2099' },
  ],
};

test('Arztbericht: Vorschläge einzeln übernehmen, Verweis, Erinnerung und Akte fragen', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-rep-'));
  const reply = path.join(dir, 'reply.json');
  const log = path.join(dir, 'log');
  fs.writeFileSync(log, '');
  const answer = (x) => fs.writeFileSync(reply, JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: typeof x === 'string' ? x : JSON.stringify(x) }] }));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_REPLY: reply, MOCK_LOG: log };
  const srv = spawn(process.execPath, ['--import', './test/mock-recommend.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  let cookie = '';
  const call = async (method, p, body) => {
    const r = await fetch(URL_ + p, { method, headers: { cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: r.status, headers: r.headers, body: await r.json() };
  };
  const uploadFile = async (content) => {
    const fd = new FormData();
    fd.append('file', new Blob([content], { type: 'image/png' }), 'Testbrief.png');
    return (await fetch(`${URL_}/api/documents`, { method: 'POST', headers: { cookie }, body: fd })).json();
  };
  assert.equal((await call('GET', '/api/report-items')).status, 401);
  assert.equal((await call('GET', '/api/chat/reports')).status, 401);
  cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];
  const get = async (p) => (await call('GET', p)).body;
  const lastPrompt = () => JSON.parse(fs.readFileSync(log, 'utf8').trim().split('\n').at(-1)).messages[0].content[0].text;

  answer(LETTER);
  assert.deepEqual(await uploadFile('Brief 1'), { id: 1, status: 'review', values: 0, suggestions: 6 });

  // Vor der Bestätigung zählt nichts
  assert.deepEqual((await get('/api/overview')).diagnoses, []);
  assert.deepEqual(await get('/api/report-items'), { medications: [], checkups: [] });
  assert.deepEqual(await get('/api/chat/reports'), { reports: [], omitted: 0 });

  const { draft } = await get('/api/documents/1/review');
  assert.deepEqual(draft.suggestions.map((s) => [s.kind, s.name, s.status, s.literal, s.take]), [
    ['diagnose', 'Testdiagnose A', 'verdacht', true, null], ['diagnose', 'Testdiagnose B', 'bestaetigt', false, null], ['diagnose', 'Testdiagnose C', '', true, null],
    ['medikament', 'Testpräparat', 'aktuell', true, null], ['kontrolle', 'Testkontrolle', '', true, null], ['kontrolle', 'Spätkontrolle', '', true, null],
  ]);
  assert.deepEqual(draft.suggestions[4].after, { n: 1, unit: 'monate' });

  // Jeder Punkt braucht eine Entscheidung
  const open = await call('POST', '/api/documents/1/confirm', draft);
  assert.deepEqual([open.status, open.body.problems.map((p) => p.field)], [400, Array(6).fill('take')]);
  const [a, b, c, med, soon, late] = draft.suggestions;
  a.take = med.take = soon.take = late.take = c.take = true;
  b.take = false;
  const bad = await call('POST', '/api/documents/1/confirm', draft);
  assert.deepEqual([bad.status, bad.body.problems.map((p) => [p.item, p.field])], [400, [[2, 'status']]]);
  assert.deepEqual((await get('/api/overview')).diagnoses, []);
  c.take = false;
  soon.due = '2020-02-29';

  // Zwischenspeichern behält die Entscheidungen
  await call('PUT', '/api/documents/1/review', draft);
  assert.deepEqual((await get('/api/documents/1/review')).draft.suggestions.map((s) => s.take), [true, false, false, true, true, true]);
  assert.equal((await call('POST', '/api/documents/1/confirm', draft)).status, 200);

  const dx = (await get('/api/overview')).diagnoses;
  assert.equal(dx.length, 1);
  assert.partialDeepStrictEqual(dx[0], { name: 'Testdiagnose A', status: 'verdacht', document_id: 1, source_label: 'Arztbrief, Praxis Muster', source_day: '2020-01-31', quote: 'V. a. Testdiagnose A' });
  let items = await get('/api/report-items');
  assert.deepEqual(items.medications.map((m) => [m.name, m.dose, m.status, m.document_id]), [['Testpräparat', '10 mg 1-0-0', 'aktuell', 1]]);
  assert.deepEqual(items.checkups.map((x) => [x.name, x.due_on]), [['Testkontrolle', '2020-02-29'], ['Spätkontrolle', '2099-01-01']]);
  assert.deepEqual(await get('/api/intakes'), []); // keine erfundene Einnahme
  assert.equal((await get('/api/catalog'))[0].name, 'Testpräparat');

  // Fällige Kontrolle erscheint bei den Erinnerungen, erledigt nicht mehr
  const due = async () => (await get('/api/reminders')).filter((r) => /kontrolle: /.test(r));
  assert.deepEqual(await due(), ['Testkontrolle: war fällig am 29.02.2020 (Arztbrief, Praxis Muster vom 31.01.2020).']);
  assert.equal((await call('PUT', '/api/checkups/1', { done: 'ja' })).status, 400);
  await call('PUT', '/api/checkups/1', { done: true });
  assert.deepEqual(await due(), []);

  // Akte fragen bekommt genau die angezeigten Berichte, ohne Praxis
  const { reports } = await get('/api/chat/reports');
  assert.deepEqual(reports, [{ datum: '2020-01-31', art: 'Arztbrief', zusammenfassung: 'Testzusammenfassung', auffaelligkeiten: ['Testauffälligkeit'] }]);
  answer('Antwort');
  assert.equal((await call('POST', '/api/chat', { message: 'Testfrage zum Befund' })).body.reply, 'Antwort');
  assert.ok(lastPrompt().includes(JSON.stringify(reports)));
  assert.ok(!lastPrompt().includes('Praxis Muster'));
  // Fremdes Thema: keine Auswertung und keine Berichte an die KI, nur die Frage
  await call('POST', '/api/chat', { message: 'Wie wird das Wetter morgen?' });
  assert.ok(!lastPrompt().includes('Vorberechnete Auswertung') && !lastPrompt().includes(JSON.stringify(reports)));
  assert.match(lastPrompt(), /Wie wird das Wetter morgen/);

  // Laborbefunde gehen nicht als Bericht mit. Bekanntes wird markiert und aktualisiert statt verdoppelt.
  answer({ ...LETTER, doc_date: '2020-06-01', doc_type: 'Laborbefund', checkups: [], diagnoses: [{ ...LETTER.diagnoses[0], name: 'testdiagnose a', status: 'bestaetigt' }], medications: [{ name: 'Testpräparat', dose: null, status: 'abgesetzt', quote: 'Testpräparat abgesetzt' }] });
  await uploadFile('Brief 2');
  const second = (await get('/api/documents/2/review')).draft;
  assert.deepEqual(second.suggestions.map((s) => s.known[s.kind]), ['Verdacht', '10 mg 1-0-0, aktuell']);
  second.suggestions.forEach((s) => { s.take = true; });
  assert.equal((await call('POST', '/api/documents/2/confirm', second)).status, 200);
  assert.deepEqual((await get('/api/overview')).diagnoses.map((d) => [d.name, d.status, d.document_id]), [['Testdiagnose A', 'bestaetigt', 2]]);
  assert.deepEqual((await get('/api/report-items')).medications.map((m) => [m.dose, m.status]), [['10 mg 1-0-0', 'abgesetzt']]);
  assert.equal((await get('/api/chat/reports')).reports.length, 1);

  // Bericht gelöscht: Eintrag und Verweis bleiben, der Link fällt weg, Akte fragen sieht ihn nicht mehr
  await call('POST', '/api/documents/delete', { ids: [1, 2] });
  assert.partialDeepStrictEqual((await get('/api/overview')).diagnoses[0], { document_id: null, source_day: '2020-06-01' });
  assert.deepEqual((await get('/api/chat/reports')).reports, []);
  await call('DELETE', '/api/medications/1');
  items = (await call('DELETE', '/api/checkups/1')).body;
  assert.deepEqual([items.medications.length, items.checkups.map((x) => x.name)], [0, ['Spätkontrolle']]);
});
