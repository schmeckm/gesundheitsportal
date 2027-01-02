import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Alle Mails und Werte sind erfunden
const PORT = 3993;
const URL_ = `http://localhost:${PORT}`;

test('Gmail verbinden, suchen, auswählen, importieren und trennen', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-gmail-'));
  const f = (n, content = '') => { const p = path.join(dir, n); fs.writeFileSync(p, content); return p; };
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_LOG: f('ai'), GOOGLE_LOG: f('google'), GOOGLE_STATE: f('state'),
    MOCK_REPLY: f('reply', JSON.stringify({ doc_date: '2020-03-01', doc_type: 'Laborbefund', values: [{ parameter: 'Testwert', value: 1 }] })),
  };
  const mode = (s) => fs.writeFileSync(env.GOOGLE_STATE, s);
  const google = () => fs.readFileSync(env.GOOGLE_LOG, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  const aiCalls = () => fs.readFileSync(env.MOCK_LOG, 'utf8').length;
  let srv;
  const start = async () => {
    srv = spawn(process.execPath, ['--import', './test/mock-anthropic.mjs', '--import', './test/mock-google.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
    for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  };
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  await start();

  let cookie = '';
  const call = async (method, p, body, origin = URL_) => {
    const r = await fetch(URL_ + p, { method, headers: { cookie, origin, 'sec-fetch-site': 'same-origin', ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body) });
    return { status: r.status, headers: r.headers, body: await r.json() };
  };
  assert.equal((await call('GET', '/api/gmail')).status, 401);
  assert.equal((await call('POST', '/api/gmail/search', {})).status, 401);
  assert.equal((await call('POST', '/api/gmail/preview', { message_id: 'm1', part_id: '0.2' })).status, 401);
  cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];

  // Zugangsdaten
  assert.equal((await call('POST', '/api/gmail/login', {})).status, 409);
  assert.equal((await call('PUT', '/api/gmail/client', { client_id: 'falsch', client_secret: 'geheim' })).status, 400);
  assert.equal((await call('PUT', '/api/gmail/client', { client_id: '1-a.apps.googleusercontent.com', client_secret: 'geheim' })).status, 200);
  assert.deepEqual((await call('GET', '/api/gmail')).body, { configured: true, connected: false, send: false, email: null, expired: false });

  // Anmeldung: nur Lesezugriff, nur über https oder localhost
  assert.equal((await call('POST', '/api/gmail/login', {}, 'http://100.64.0.1:3000')).status, 400);
  const login = async () => new URL((await call('POST', '/api/gmail/login', {})).body.url).searchParams;
  let q = await login();
  assert.deepEqual([q.get('redirect_uri'), q.get('scope'), q.get('access_type')], [`${URL_}/gmail`, 'https://www.googleapis.com/auth/gmail.readonly', 'offline']);
  assert.equal((await call('POST', '/api/gmail/connect', { state: 'erfunden', code: 'c' })).status, 400);
  mode('noscope');
  assert.match((await call('POST', '/api/gmail/connect', { state: q.get('state'), code: 'c' })).body.error, /Haken/);
  mode('');
  assert.equal((await call('POST', '/api/gmail/connect', { state: q.get('state'), code: 'c' })).status, 400, 'state gilt nur einmal');
  q = await login();
  assert.equal((await call('POST', '/api/gmail/connect', { state: q.get('state'), code: 'c' })).status, 200);
  assert.deepEqual((await call('GET', '/api/gmail')).body, { configured: true, connected: true, send: false, email: 'test@example.com', expired: false });

  // Weder Schlüssel noch Token stehen lesbar in der Datenbank
  const raw = ['', '-wal'].map((s) => fs.readFileSync(env.DB_PATH + s, 'latin1')).join('');
  for (const secret of ['geheim', 'dauerhaft', 'test@example.com']) assert.ok(!raw.includes(secret), secret);

  // Suche: Logo, andere Dateitypen und verschwundene Mails fehlen, der Mailtext wird nicht abgefragt
  const list = (await call('POST', '/api/gmail/search', {})).body;
  assert.deepEqual(list.files.map((x) => [x.message_id, x.part_id, x.filename, x.from, x.date, x.likely, x.imported]), [
    ['m1', '0.2', 'Laborbefund März 2020.pdf', 'Labor Muster', '2020-03-02', true, false],
    ['m1', '1', 'Blutbild Seite 2.jpg', 'Labor Muster', '2020-03-02', true, false],
    ['m2', '1', 'Dokument.pdf', 'Praxis Beispiel', '2019-10-11', false, false],
  ]);
  const gets = google().filter((c) => /messages\/m/.test(c.path));
  assert.ok(gets.length && gets.every((c) => c.query.fields && !/data|snippet|raw/.test(c.query.fields)));
  assert.match(google().find((c) => c.path.endsWith('/messages')).query.q, /arztbrief/);
  assert.equal(aiCalls(), 0);
  assert.deepEqual((await call('POST', '/api/gmail/search', { page: list.next })).body.files.map((x) => x.message_id), ['m3']);

  // Ansehen holt den Anhang, speichert ihn nicht und ruft die KI nicht auf
  const preview = await fetch(`${URL_}/api/gmail/preview`, { method: 'POST', headers: { cookie, origin: URL_, 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }, body: JSON.stringify({ message_id: 'm1', part_id: '0.2' }) });
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get('content-type'), 'application/pdf');
  assert.equal(await preview.text(), '%PDF-1.4 Testbefund A');
  assert.deepEqual([(await call('POST', '/api/gmail/preview', { message_id: '../x', part_id: '1' })).status, (await call('POST', '/api/gmail/preview', { message_id: 'm1', part_id: '0.1' })).status, (await call('POST', '/api/gmail/preview', { message_id: 'm3', part_id: '1' })).status], [400, 404, 400]);
  assert.deepEqual((await call('GET', '/api/documents')).body, []);
  assert.equal(aiCalls(), 0);
  await call('POST', '/api/gmail/search', { term: 'from:muster) OR (x' });
  assert.match(google().filter((c) => c.path.endsWith('/messages')).at(-1).query.q, /\(from:muster {2}OR {2}x\)$/);

  // Import wartet auf die Prüfung, zählt vorher nirgends
  const imp = (message_id, part_id) => call('POST', '/api/gmail/import', { message_id, part_id });
  assert.deepEqual((await imp('m1', '0.2')).body, { id: 1, status: 'review', values: 1, suggestions: 0 });
  assert.deepEqual((await call('GET', '/api/parameters')).body, []);
  assert.deepEqual((await call('GET', '/api/documents')).body.map((d) => [d.filename, d.status]), [['Laborbefund März 2020.pdf', 'review']]);
  assert.equal(await (await fetch(`${URL_}/api/documents/1/file`, { headers: { cookie } })).text(), '%PDF-1.4 Testbefund A');
  assert.deepEqual([(await imp('m1', '0.2')).status, aiCalls()], [409, 1]);
  assert.equal((await imp('m1', '1')).status, 200);
  assert.deepEqual([(await imp('m3', '1')).status, (await imp('m1', '0.1')).status, (await imp('../x', '1')).status, aiCalls()], [400, 404, 400, 2]);
  assert.deepEqual((await call('POST', '/api/gmail/search', {})).body.files.map((x) => x.imported), [true, true, false]);
  // Nach dem Löschen im Portal wieder wählbar
  await call('POST', '/api/documents/delete', { ids: [1] });
  assert.deepEqual((await call('POST', '/api/gmail/search', {})).body.files.map((x) => x.imported), [false, true, false]);

  // Verständliche Fehler, nie 401 (das würde im Portal abmelden)
  mode('noapi');
  assert.match((await call('POST', '/api/gmail/search', {})).body.error, /aktiviert/);
  mode('limit');
  assert.equal((await call('POST', '/api/gmail/search', {})).status, 429);

  // Verbindung übersteht einen Neustart, eine abgelaufene wird erkannt
  await new Promise((r) => { srv.once('exit', r); srv.kill(); });
  mode('');
  await start();
  assert.equal((await call('POST', '/api/gmail/search', {})).status, 200);
  assert.equal((await call('PUT', '/api/gmail/client', { client_id: '2-b.apps.googleusercontent.com', client_secret: 'x' })).status, 409);

  // Trennen widerruft bei Google und löscht das Token
  assert.deepEqual((await call('POST', '/api/gmail/disconnect', {})).body, { ok: true, revoked: true });
  assert.deepEqual([google().at(-1).path, google().at(-1).body.token], ['/revoke', 'dauerhaft']);
  assert.equal((await call('POST', '/api/gmail/search', {})).status, 409);
  mode('short');
  await call('POST', '/api/gmail/connect', { state: (await login()).get('state'), code: 'c' });
  mode('expired');
  assert.equal((await call('POST', '/api/gmail/search', {})).status, 409);
  assert.deepEqual((await call('GET', '/api/gmail')).body, { configured: true, connected: false, send: false, email: null, expired: true });
  assert.equal((await call('DELETE', '/api/gmail/client')).status, 200);
  assert.equal((await call('GET', '/api/gmail')).body.configured, false);
});
