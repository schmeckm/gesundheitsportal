import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Alle Werte, Namen und Zugangsdaten sind erfunden
const PORT = 4041;
const URL_ = `http://127.0.0.1:${PORT}`;
const TOKEN = '1:geheim';

test('Hinweis bei auffälligen Werten: einer pro Eingabe, ohne Werte, Ausfall stört nicht', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-note-'));
  const f = (n, text) => { const p = path.join(dir, n); fs.writeFileSync(p, text); return p; };
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: '42',
    MOCK_MODE: f('mode', 'ok'), MOCK_LOG: f('log', ''), MOCK_REPLY: f('reply', ''),
  };
  const srv = spawn(process.execPath, ['--import', './test/mock-telegram.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  srv.stderr.on('data', (d) => { stderr += d; });
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  let cookie = '';
  const call = (method, p, body) => fetch(URL_ + p, { method, headers: { cookie, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
  const json = async (...a) => (await call(...a)).json();
  assert.equal((await call('POST', '/api/telegram/test')).status, 401);
  cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];

  const sent = async () => { await new Promise((r) => setTimeout(r, 80)); return fs.readFileSync(env.MOCK_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); };
  const value = { parameter: 'Testwert', measured_on: '2020-01-02', unit: 'g/l', ref_low: '1', ref_high: '5' };

  // Von Hand: normal keine, auffällig eine
  const { id } = await json('POST', '/api/values', { ...value, value: '3' });
  await json('POST', '/api/values', { ...value, value: '3', ref_low: '', ref_high: '' });
  assert.equal((await sent()).length, 0);
  await json('POST', '/api/values', { ...value, value: '9' });
  const [msg] = await sent();
  assert.equal((await sent()).length, 1);
  assert.equal(msg.chat_id, '42');
  assert.doesNotMatch(msg.text, /Testwert|\d/);

  // Korrektur: nur wenn der Wert dadurch aus dem Bereich fällt
  await json('PATCH', `/api/values/${id}`, { value: '4' });
  assert.equal((await sent()).length, 1);
  await json('PATCH', `/api/values/${id}`, { value: '8' });
  assert.equal((await sent()).length, 2);
  await json('PATCH', `/api/values/${id}`, { value: '9' });
  assert.equal((await sent()).length, 2);

  // Schilddrüsen-Eingabe: zwei auffällige Werte, eine Nachricht. Nochmal dieselben, keine.
  const thyroid = { measured_on: '2020-01-03', tsh: { value: '9', unit: 'mU/l', ref_low: '1', ref_high: '4' }, ft4: { value: '99', unit: 'pmol/l', ref_low: '10', ref_high: '20' } };
  assert.equal((await json('POST', '/api/thyroid', thyroid)).saved.length, 2);
  assert.equal((await sent()).length, 3);
  await json('POST', '/api/thyroid', thyroid);
  assert.equal((await sent()).length, 3);

  // Befund mit zwei auffälligen Werten: eine Nachricht. Danach ist Telegram weg: Der Befund wird trotzdem fertig.
  const upload = async (day) => {
    const v = (parameter) => ({ parameter, value: 9, value_text: null, unit: 'g/l', ref_low: 1, ref_high: 5 });
    fs.writeFileSync(env.MOCK_REPLY, JSON.stringify({ doc_date: day, provider: null, doc_type: 'Laborbefund', lab: null, notes: '', findings: [], values: [v('Testwert A'), v('Testwert B')] }));
    const fd = new FormData();
    fd.append('file', new Blob([day], { type: 'image/png' }), 'Test.png');
    const doc = await (await fetch(`${URL_}/api/documents`, { method: 'POST', headers: { cookie }, body: fd })).json();
    const { draft } = await json('GET', `/api/documents/${doc.id}/review`);
    const r = await call('POST', `/api/documents/${doc.id}/confirm`, draft);
    assert.deepEqual([r.status, (await r.json()).alerts], [200, 2]);
    return doc.id;
  };
  await upload('2020-02-01');
  assert.equal((await sent()).length, 4);
  fs.writeFileSync(env.MOCK_MODE, 'weg');
  const down = await upload('2020-02-02');
  assert.equal((await sent()).length, 4);
  assert.equal((await json('GET', `/api/documents/${down}`)).status, 'done');
  assert.match(stderr, /Benachrichtigung fehlgeschlagen: Telegram ist nicht erreichbar/);
  assert.equal((await json('GET', '/api/telegram')).lastError, 'Telegram ist nicht erreichbar.');

  // Probe nennt den Grund, nie den Token
  fs.writeFileSync(env.MOCK_MODE, '401');
  const bad = await call('POST', '/api/telegram/test');
  assert.deepEqual([bad.status, /TELEGRAM_BOT_TOKEN/.test((await bad.json()).error)], [502, true]);
  fs.writeFileSync(env.MOCK_MODE, 'ok');
  assert.equal((await call('POST', '/api/telegram/test')).status, 200);
  assert.deepEqual(await json('GET', '/api/telegram'), { configured: true, missing: [], lastError: null });
  assert.doesNotMatch(stderr, /geheim|Testwert/);
});
