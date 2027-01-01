import './test-key.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';
import bcrypt from 'bcryptjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-kosten-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
process.env.DB_PATH = path.join(dir, 'einheit.db');
const { costOf } = await import('../src/ai-costs.js');

test('Kosten aus dem gemeldeten Verbrauch', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} statt ${b}`);
  near(costOf('claude-sonnet-5-6', { input_tokens: 10_000, output_tokens: 2_000 }).cost, 0.04);
  near(costOf('claude-sonnet-5-6', { input_tokens: 10_000, output_tokens: 2_000, inference_geo: 'us' }).cost, 0.044);
  near(costOf('claude-opus-5-6', { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1e6, cache_read_input_tokens: 1e6 }).cost, 5.2);
  near(costOf('claude-haiku-5-5', { input_tokens: 100_000, output_tokens: 0 }).cost, 0.01);
  near(costOf('claude-haiku-5-5', { input_tokens: 200_000, output_tokens: 0 }).cost, 0.1);
  near(costOf('claude-haiku-4-5-20251001', { input_tokens: 1e6, output_tokens: 0 }).cost, 1);
  assert.deepEqual(costOf('claude-neu-9', { input_tokens: 1e6, output_tokens: 0 }), { cost: 10, known: false });
});

// Personen und Werte sind erfunden
test('Übersicht nur für das erste Konto, Grenze hält Aufrufe an, Befund bleibt gespeichert', async (t) => {
  const PORT = 4073;
  const url = `http://127.0.0.1:${PORT}`;
  const f = (n, text = '') => { fs.writeFileSync(path.join(dir, n), text); return path.join(dir, n); };
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_REPLY: f('reply'), MOCK_LOG: f('log'),
  };
  const reply = (text, more = {}) => f('reply', JSON.stringify({ model: 'claude-sonnet-5-6', stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 10_000, output_tokens: 2_000 }, ...more }));
  const srv = spawn(process.execPath, ['--import', './test/mock-recommend.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => srv.kill());
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const db = new Database(env.DB_PATH);
  t.after(() => db.close());
  db.prepare('INSERT INTO persons (id) VALUES (2)').run();
  db.prepare('INSERT INTO users (username, pass_hash, person_id) VALUES (?, ?, 2)').run('berta', bcrypt.hashSync('passwort-berta', 4));

  const cookies = {};
  const call = async (who, method, p, body) => {
    const r = await fetch(url + p, { method, headers: { cookie: cookies[who] || '', ...(body && !(body instanceof FormData) && { 'content-type': 'application/json' }) }, body: body instanceof FormData ? body : body && JSON.stringify(body) });
    if (p === '/api/login') cookies[who] = r.headers.get('set-cookie').split(';')[0];
    return { status: r.status, data: await r.json() };
  };
  for (const username of ['anna', 'berta']) await call(username, 'POST', '/api/login', { username, password: `passwort-${username}` });
  const sent = () => fs.readFileSync(env.MOCK_LOG, 'utf8').split('\n').length - 1;
  const chat = (who) => call(who, 'POST', '/api/chat', { message: 'Geheime Frage' });
  const upload = (who, text) => { const fd = new FormData(); fd.append('file', new Blob([text], { type: 'application/pdf' }), 'b.pdf'); return call(who, 'POST', '/api/documents', fd); };

  let r = await call('anna', 'GET', '/api/ai-costs');
  assert.equal(r.data.limit, null);
  assert.equal(r.data.spent, 0);

  // Ohne Grenze läuft alles. Auch eine abgeschnittene Antwort wird abgerechnet und zählt.
  reply('Antwort');
  assert.equal((await chat('anna')).status, 200);
  assert.equal((await chat('berta')).status, 200);
  const befund = JSON.stringify({ doc_type: 'Laborbefund', doc_date: '2020-05-05', values: [] });
  reply(befund, { stop_reason: 'max_tokens' });
  assert.equal((await upload('anna', '%PDF-1.4 eins')).status, 500);

  r = await call('anna', 'GET', '/api/ai-costs');
  assert.ok(Math.abs(r.data.spent - 0.16) < 1e-9);
  assert.deepEqual(r.data.by.map((x) => [x.purpose, x.calls]).sort(), [['befund', 2], ['chat', 2]]);
  assert.doesNotMatch(JSON.stringify([r.data, db.prepare('SELECT * FROM ai_usage').all()]), /Geheime|berta/);

  // Andere Konten sehen und ändern nichts
  assert.equal((await call('berta', 'GET', '/api/ai-costs')).status, 403);
  assert.equal((await call('berta', 'PUT', '/api/ai-costs/limit', { limit: 5 })).status, 403);
  for (const limit of [0, -1, '5', 10_001, undefined]) assert.equal((await call('anna', 'PUT', '/api/ai-costs/limit', { limit })).status, 400);

  // Grenze erreicht: kein Aufruf mehr, die Datei bleibt
  assert.equal((await call('anna', 'PUT', '/api/ai-costs/limit', { limit: 0.16 })).data.limit, 0.16);
  reply(befund);
  const before = sent();
  r = await chat('anna');
  assert.equal(r.status, 429);
  assert.match(r.data.error, /Monatsgrenze.*du die Grenze im Benutzermenü/);
  r = await chat('berta');
  assert.equal(r.status, 429);
  assert.match(r.data.error, /Admin-Rechten die Grenze ändert/);
  assert.doesNotMatch(r.data.error, /0\.12/);
  r = await upload('anna', '%PDF-1.4 zwei');
  assert.equal(r.status, 429);
  assert.match(r.data.error, /Die Datei ist gespeichert/);
  assert.equal(sent(), before);
  const doc = db.prepare("SELECT id, status, stored_path FROM main.documents ORDER BY id DESC LIMIT 1").get();
  assert.equal(doc.status, 'error');
  assert.ok(fs.statSync(doc.stored_path).size > 0);

  // Grenze aus: derselbe Befund lässt sich ohne neues Hochladen auslesen
  assert.equal((await call('anna', 'PUT', '/api/ai-costs/limit', { limit: null })).data.limit, null);
  assert.equal((await call('anna', 'POST', `/api/documents/${doc.id}/read`, {})).data.status, 'review');

  // Ein früherer Monat zählt nicht zur Grenze
  db.prepare("UPDATE ai_usage SET month = '2020-01'").run();
  assert.equal((await call('anna', 'PUT', '/api/ai-costs/limit', { limit: 0.01 })).data.earlier[0].calls, 5);
  reply('Antwort');
  assert.equal((await chat('anna')).status, 200);
});

test('KI-Modell: Startwert aus der .env, Auswahl gilt sofort für alle, nur das erste Konto wählt', async (t) => {
  const PORT = 4074;
  const url = `http://127.0.0.1:${PORT}`;
  const f = (n, text = '') => { fs.writeFileSync(path.join(dir, n), text); return path.join(dir, n); };
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 'm.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', ANTHROPIC_MODEL: 'claude-opus-5-5', MOCK_LOG: f('mlog'),
    MOCK_REPLY: f('mreply', JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Antwort' }], usage: { input_tokens: 10, output_tokens: 2 } })),
  };
  // Datenbank von vor dieser Funktion: ohne Spalte für das Modell, mit gesetzter Grenze
  const old = new Database(env.DB_PATH);
  old.exec("CREATE TABLE ai_settings (id INTEGER PRIMARY KEY CHECK (id = 1), limit_usd REAL, since TEXT NOT NULL); INSERT INTO ai_settings VALUES (1, 7, '2026-12-31')");
  old.close();
  let srv;
  t.after(() => srv.kill());
  const start = async () => {
    srv = spawn(process.execPath, ['--import', './test/mock-recommend.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
    for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  };
  await start();
  const db = new Database(env.DB_PATH);
  t.after(() => db.close());
  db.prepare('INSERT INTO persons (id) VALUES (2)').run();
  db.prepare('INSERT INTO users (username, pass_hash, person_id) VALUES (?, ?, 2)').run('berta', bcrypt.hashSync('passwort-berta', 4));
  const cookies = {};
  const call = async (who, method, p, body) => {
    const r = await fetch(url + p, { method, headers: { cookie: cookies[who] || '', 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
    if (p === '/api/login') cookies[who] = r.headers.get('set-cookie').split(';')[0];
    return { status: r.status, data: await r.json() };
  };
  for (const username of ['anna', 'berta']) await call(username, 'POST', '/api/login', { username, password: `passwort-${username}` });
  const used = async (who) => {
    assert.equal((await call(who, 'POST', '/api/chat', { message: 'Frage' })).status, 200);
    return JSON.parse(fs.readFileSync(env.MOCK_LOG, 'utf8').trim().split('\n').at(-1)).model;
  };

  // Ohne Auswahl gilt die .env, auch mit einem Modell ausserhalb der Liste
  assert.equal(await used('anna'), 'claude-opus-5-5');
  let r = await call('anna', 'GET', '/api/ai-costs/model');
  assert.equal(r.data.current, 'claude-opus-5-5');
  assert.deepEqual(r.data.models.map((m) => m.id), ['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6', 'claude-fable-5-2', 'claude-opus-5-5']);
  assert.ok(r.data.models.every((m) => m.example > 0)); // jedes Modell hat einen Preis
  assert.equal((await call('anna', 'GET', '/api/ai-costs')).data.limit, 7);

  assert.equal((await call('berta', 'GET', '/api/ai-costs/model')).status, 403);
  assert.equal((await call('berta', 'PUT', '/api/ai-costs/model', { model: 'claude-haiku-5-5' })).status, 403);
  for (const model of ['gibt-es-nicht', '', null, 5]) assert.equal((await call('anna', 'PUT', '/api/ai-costs/model', { model })).status, 400);

  // Gilt ab dem nächsten Aufruf, für alle Konten und nach einem Neustart
  assert.equal((await call('anna', 'PUT', '/api/ai-costs/model', { model: 'claude-haiku-5-5' })).data.current, 'claude-haiku-5-5');
  assert.equal(await used('berta'), 'claude-haiku-5-5');
  assert.equal((await call('anna', 'GET', '/api/ai-costs/model')).data.max_tokens, 16000);
  assert.equal((await call('berta', 'PUT', '/api/ai-costs/model', { max_tokens: 64000 })).status, 403);
  for (const max_tokens of [1000, 16000.5, '64000', null]) assert.equal((await call('anna', 'PUT', '/api/ai-costs/model', { max_tokens })).status, 400);
  assert.equal((await call('anna', 'PUT', '/api/ai-costs/model', { max_tokens: 64000 })).data.max_tokens, 64000);
  assert.equal((await call('anna', 'POST', '/api/chat', { message: 'Frage' })).status, 200);
  assert.equal(JSON.parse(fs.readFileSync(env.MOCK_LOG, 'utf8').trim().split('\n').at(-1)).max_tokens, 64000);
  const ended = new Promise((done) => srv.on('exit', done));
  srv.kill();
  await ended;
  await start();
  assert.equal(await used('anna'), 'claude-haiku-5-5');
  assert.equal((await call('anna', 'GET', '/api/ai-costs/model')).data.max_tokens, 64000);
});

test('Meldung nur, wenn das Modell fehlt', async () => {
  const { modelMissing } = await import('../src/ai-costs.js');
  assert.ok(modelMissing(404, '{"error":{"type":"not_found_error","message":"model: claude-x"}}'));
  assert.ok(modelMissing(400, '{"error":{"message":"In order to access this model, your organization or workspace must have data retention enabled."}}'));
  assert.ok(!modelMissing(400, '{"error":{"message":"prompt is too long"}}'));
  assert.ok(!modelMissing(529, 'overloaded'));
});
