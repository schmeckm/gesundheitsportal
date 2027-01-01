import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { findKnowledge } from '../src/knowledge/index.js';
import { buildExplainData } from '../src/explain.js';

// Alle Werte sind erfunden
test('Erklärtexte: Schreibweisen werden erkannt, ähnliche andere Werte nicht', () => {
  for (const n of ['TSH', 'tsh basal', 'TSH (basal)', 'Thyreotropin (TSH)']) assert.equal(findKnowledge(n)?.id, 'tsh', n);
  for (const n of ['fT4', 'Freies T4', 'T4, frei', 'Freies T4 (fT4)']) assert.equal(findKnowledge(n)?.id, 'ft4', n);
  for (const n of ['TPO-Antikörper', 'Anti-TPO', 'TPO-AK']) assert.equal(findKnowledge(n)?.id, 'tpo-ak', n);
  for (const n of ['TSH-Rezeptor-Antikörper', 'T4', 'T4 gesamt', 'fT3', 'Testwert', '', undefined]) assert.equal(findKnowledge(n), null, String(n));
  assert.equal(findKnowledge('Eiweiss (Ernährung)')?.id, 'eiweiss-ernaehrung');
  assert.equal(findKnowledge('Eiweiß (Ernährung)')?.id, 'eiweiss-ernaehrung');
  assert.equal(findKnowledge('Fett (Ernährung)')?.id, 'fett-ernaehrung');
  for (const n of ['Eiweiss', 'Fett', 'Zucker', 'Energie']) assert.equal(findKnowledge(n), null, n);
});

test('Daten für die Erklärung: Einheiten getrennt, ohne Labor, Apple als Monatsmittel', () => {
  const row = (o) => ({ parameter: 'Testwert', unit: 'a', value_text: null, ref_low: null, ref_high: null, source: 'befund', lab: 'Testlabor', ...o });
  const d = buildExplainData('Testwert', [
    row({ measured_on: '2020-02-01', value: 9, ref_low: 1, ref_high: 5 }),
    row({ measured_on: '2020-01-01', value: 3, ref_low: 1, ref_high: 5 }),
    row({ measured_on: '2020-03-01', value: 300, unit: 'b' }),
    row({ measured_on: '2020-04-01', value: null, value_text: 'negativ' }),
    row({ measured_on: 'unbekannt', value: 4 }),
  ]);
  assert.deepEqual(d.reihen.map((r) => [r.einheit, r.werte.map((w) => [w.wert, w.status])]), [
    ['a', [[3, 'im Referenzbereich'], [9, 'über Referenzbereich']]],
    ['b', [[300, 'ohne Referenzbereich']]],
  ]);
  assert.equal(d.ohne_datum.length, 1);
  assert.equal(d.ohne_zahl[0].text, 'negativ');
  assert.ok(!JSON.stringify(d).includes('Testlabor'));

  const a = buildExplainData('Schritte', [10, 20].map((value, i) => row({ parameter: 'Schritte', measured_on: `2020-01-0${i + 1}`, value, source: 'apple' })));
  assert.deepEqual(a.reihen[0].monatsmittel, [{ monat: '2020-01', mittel: 15, tage: 2 }]);
});

test('Schnittstellen: fester Text ohne API, Erklärung schickt nur den gewählten Wert', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-ex-'));
  const PORT = 3990;
  const url = `http://127.0.0.1:${PORT}`;
  // Ersetzt die Anthropic-API: schreibt die Anfrage in eine Datei und antwortet fest
  const sent = path.join(dir, 'sent.json');
  const stub = path.join(dir, 'stub.mjs');
  fs.writeFileSync(stub, `import fs from 'node:fs';
globalThis.fetch = async (u, o) => { fs.writeFileSync(${JSON.stringify(sent)}, o.body); return Response.json({ content: [{ type: 'text', text: 'Testantwort' }] }); };`);
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test' };
  const srv = spawn(process.execPath, ['--import', pathToFileURL(stub).href, '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  const call = (p, body, cookie) => fetch(url + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
  assert.equal((await call('/api/explain', { parameter: 'TSH' })).status, 401);
  const cookie = (await call('/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];
  await call('/api/values', { parameter: 'TSH', value: '77', unit: 'x', measured_on: '2020-01-01' }, cookie);
  await call('/api/values', { parameter: 'Anderer Testwert', value: '88', measured_on: '2020-01-01' }, cookie);

  const k = await (await call('/api/knowledge?parameter=TSH', null, cookie)).json();
  assert.equal(k.id, 'tsh');
  assert.match(k.source.url, /^https:\/\/medlineplus\.gov\//);
  assert.equal(await (await call('/api/knowledge?parameter=Anderer%20Testwert', null, cookie)).json(), null);
  assert.equal((await call('/api/explain', { parameter: 'Unbekannt' }, cookie)).status, 404);
  assert.ok(!fs.existsSync(sent), 'ohne Klick auf die Erklärung geht nichts hinaus');

  assert.deepEqual(await (await call('/api/explain', { parameter: 'TSH' }, cookie)).json(), { reply: 'Testantwort' });
  const body = fs.readFileSync(sent, 'utf8');
  assert.match(body, /77/);
  assert.doesNotMatch(body, /Anderer Testwert/);
});
