import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readOrnament, OrnamentError } from '../src/ornament.js';
import { ornamentPdf, makePdf } from './ornament-pdf.mjs';

// Alle Werte sind erfunden
const PORT = 3971;
const URL_ = `http://127.0.0.1:${PORT}`;
const REPORTS = [
  {
    day: '02.03.2021', lab: 'Praxis Beispiel', breakAt: 2, rows: [
      ['Aspartat-Aminotransferase (AST)', '30', 'IU/L', '10 − 35'],
      ['Mittlere zelluläre|Hämoglobinkonzentration', '40.5*', 'g/dL', '32 − 36'],
      ['Glomeruläre Filtrationsrate (GFR)', '80', 'mL/min/1.73|m²', '60 − 130'],
      ['Basophiler', '0.02', '×10⁹/L', '1.00e-2 − 0.08'],
    ],
  },
  { day: '02.03.2021', orphan: true, rows: [['Aspartat-Aminotransferase (AST)', '30', 'IU/L', '10 − 35'], ['TSH', '1.5', 'mIU/L', '0.30 − 4.2']] },
  { day: '05.06.2019', lab: 'Labor Test', breakAt: 0, rows: [['Serumkreatinin', '80', 'mcmol/L', '61.88 − 117.6'], ['Nitrit, qualitativer Urin', 'Undetected', '—', 'Undetected'], ['INR-Wert', '1.1*', '×100%', '0.90 − 1.1']] },
  { day: '07.08.2018', rows: [['Ferritin', '100', 'mcg/L', '38 − 379.99']] },
];

test('Export lesen: Umbrüche, einsame Kopfzeilen, Wörter statt Zahlen', async () => {
  const rs = await readOrnament(ornamentPdf(REPORTS));
  assert.deepEqual(rs.map((r) => [r.draft.doc_date, r.draft.lab, r.draft.values.length, r.draft.warning]), [
    ['2021-03-02', 'Praxis Beispiel', 4, ''], ['2021-03-02', '', 2, ''], ['2019-06-05', 'Labor Test', 3, ''], ['2018-08-07', '', 1, ''],
  ]);
  const short = (v) => [v.parameter, v.value, v.unit, v.ref_low, v.ref_high];
  assert.deepEqual(rs[0].draft.values.map(short), [
    ['AST', '30', 'IU/L', '10', '35'], ['MCHC', '40.5', 'g/dL', '32', '36'], ['eGFR', '80', 'mL/min/1.73 m²', '60', '130'], ['Basophile', '0.02', '×10⁹/L', '0.01', '0.08'],
  ]);
  assert.deepEqual(rs[2].draft.values.map(short), [['Kreatinin', '80', 'mcmol/L', '61.88', '117.6'], ['Nitrit im Urin', 'nicht nachweisbar', '', '', ''], ['INR', '1.1', '', '0.9', '1.1']]);
  assert.match(rs[2].draft.values[2].hint, /×100%.*ausserhalb markiert/);
  assert.equal(rs[1].page, 3);
});

test('Fehlende Zeilen fallen auf, fremde Dateien bleiben unberührt', async () => {
  const [r] = await readOrnament(ornamentPdf([{ ...REPORTS[3], count: 3 }]));
  assert.match(r.draft.warning, /nennt 3 Werte, gelesen wurden 1/);
  assert.equal(await readOrnament(makePdf([[[35, 700, 10, 'Laborbefund Praxis Beispiel']]])), null);
  assert.equal(await readOrnament(Buffer.from('kein PDF')), null);
  await assert.rejects(readOrnament(makePdf([[[35, 700, 10, 'https://ornament.health'], [35, 650, 16, 'Übersicht der Biomarker'], [35, 600, 10, 'Neuer Aufbau']]])), OrnamentError);
});

test('Hochladen, Vorschau, sammelnd übernehmen, Doppelte', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-orn-'));
  const log = path.join(dir, 'log');
  fs.writeFileSync(log, '');
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_REPLY: path.join(dir, 'reply'), MOCK_LOG: log,
  };
  const srv = spawn(process.execPath, ['--import', './test/mock-anthropic.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  let cookie = '';
  const call = async (method, p, body) => {
    const r = await fetch(URL_ + p, { method, headers: { cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: r.status, headers: r.headers, body: await r.json() };
  };
  const send = async (content) => {
    const fd = new FormData();
    fd.append('file', new Blob([content], { type: 'application/pdf' }), 'export.pdf');
    return (await fetch(`${URL_}/api/documents`, { method: 'POST', headers: { cookie }, body: fd })).json();
  };
  cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];
  // Schon im Portal: GOT gleich, TSH vom selben Tag mit anderem Ergebnis
  await call('POST', '/api/values', { parameter: 'GOT', value: '30', unit: 'U/l', measured_on: '2021-03-02' });
  await call('POST', '/api/values', { parameter: 'TSH', value: '2.5', unit: 'mU/l', measured_on: '2021-03-02' });

  const pdf = ornamentPdf(REPORTS);
  assert.deepEqual(await send(pdf), { id: 1, ornament: true, status: 'review', documents: 4, values: 10, skipped: 0 });
  assert.equal(fs.readFileSync(log, 'utf8'), ''); // kein Aufruf der Anthropic-API
  assert.deepEqual((await call('GET', '/api/parameters')).body, ['GOT', 'TSH']);

  const preview = async () => (await call('GET', '/api/ornament')).body;
  const items = await preview();
  assert.deepEqual(items.map((i) => [i.doc_date, i.values, i.duplicates, i.differing, i.ready]), [['2018-08-07', 1, 0, 0, true], ['2019-06-05', 3, 0, 0, true], ['2021-03-02', 3, 1, 0, true], ['2021-03-02', 1, 1, 1, false]]);
  assert.deepEqual(await preview(), items); // die Vorschau ändert nichts
  assert.deepEqual((await call('GET', '/api/parameters')).body, ['GOT', 'TSH']);

  const ids = items.map((i) => i.id);
  assert.deepEqual((await call('POST', '/api/ornament/confirm', { ids })).body, { confirmed: 3, values: 7, duplicates: 1, left: 1 });
  assert.deepEqual((await call('POST', '/api/ornament/confirm', { ids })).body, { confirmed: 0, values: 0, duplicates: 0, left: 1 });
  assert.equal((await call('GET', '/api/values?parameter=GOT')).body.length, 1);

  // Abweichung einzeln entscheiden: beide Messungen behalten
  const { draft, page } = (await call('GET', `/api/documents/${items[3].id}/review`)).body;
  assert.equal(page, 3);
  assert.deepEqual(draft.values.map((v) => [v.parameter, v.known, v.removed, v.others]), [['GOT', true, true, []], ['TSH', false, false, ['2.5 mU/l']]]);
  assert.equal((await call('POST', `/api/documents/${items[3].id}/confirm`, draft)).body.values, 1);
  assert.deepEqual((await call('GET', '/api/values?parameter=TSH')).body.map((v) => v.value).sort(), [1.5, 2.5]);

  const { series } = (await call('GET', '/api/trends')).body;
  assert.equal(series.find((s) => s.parameter === 'Kreatinin').points[0].ref_source, 'Ornament');
  assert.equal(await (await fetch(`${URL_}/api/documents/1/file`, { headers: { cookie } })).arrayBuffer().then((b) => Buffer.from(b).equals(pdf)), true);

  // Derselbe Export und ein neuerer mit einem Befund mehr
  assert.deepEqual([(await send(pdf)).skipped, (await preview()).length], [4, 0]);
  const newer = await send(ornamentPdf([{ day: '09.09.2022', rows: [['TSH', '3', 'mIU/L', '0.30 − 4.2']] }, ...REPORTS]));
  assert.deepEqual([newer.documents, newer.skipped], [1, 4]);
});
