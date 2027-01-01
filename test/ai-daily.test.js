import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';

// Personen und Werte sind erfunden
test('Tageslimit je Konto: eigener Verbrauch, gleichzeitige Aufrufe, Berichte nacheinander, nichts geht verloren', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-tag-'));
  const PORT = 4163;
  const url = `http://127.0.0.1:${PORT}`;
  const f = (n, text = '') => { fs.writeFileSync(path.join(dir, n), text); return path.join(dir, n); };
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_REPLY: f('reply'), MOCK_LOG: f('log'),
  };
  const reply = (text) => f('reply', JSON.stringify({ model: 'claude-sonnet-5-6', stop_reason: 'end_turn', content: [{ type: 'text', text }], usage: { input_tokens: 10_000, output_tokens: 2_000 } }));
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', '--import', './test/mock-recommend.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const db = new Database(env.DB_PATH);
  t.after(() => db.close());
  db.prepare('INSERT INTO persons (id) VALUES (2)').run();
  db.prepare('INSERT INTO users (username, pass_hash, person_id) VALUES (?, ?, 2)').run('berta', bcrypt.hashSync('passwort-berta', 4));
  const cookies = {};
  const call = async (who, method, p, body) => {
    const form = body instanceof FormData;
    const r = await fetch(url + p, { method, headers: { cookie: cookies[who] || '', ...(body && !form && { 'content-type': 'application/json' }) }, body: form ? body : body && JSON.stringify(body) });
    if (p === '/api/login') cookies[who] = r.headers.get('set-cookie').split(';')[0];
    return { status: r.status, data: await r.json() };
  };
  for (const username of ['anna', 'berta']) await call(username, 'POST', '/api/login', { username, password: `passwort-${username}` });
  const sent = () => fs.readFileSync(env.MOCK_LOG, 'utf8').split('\n').length - 1;
  const chat = (who) => call(who, 'POST', '/api/chat', { message: 'Frage' });
  const upload = (who, text) => { const fd = new FormData(); fd.append('file', new Blob([`%PDF-1.4 ${text}`], { type: 'application/pdf' }), `${text}.pdf`); return call(who, 'POST', '/api/documents', fd); };
  const daily = (who, body) => call(who, 'PUT', '/api/ai-costs/daily', body);
  const own = async (who) => (await call(who, 'GET', '/api/ai-usage')).data;

  // Startwerte, nur Admins ändern sie
  assert.deepEqual((await own('berta')).daily, { reports: 20, questions: 50 });
  assert.equal((await daily('berta', { reports: 99, questions: 99 })).status, 403);
  for (const bad of [0, -1, 1.5, '5', 10_001, undefined]) assert.equal((await daily('anna', { reports: bad, questions: 5 })).status, 400);
  assert.deepEqual((await daily('anna', { reports: 2, questions: 2 })).data.daily, { reports: 2, questions: 2 });

  // Fünf Fragen gleichzeitig: genau zwei gehen hinaus. Das andere Konto ist nicht betroffen.
  reply('Antwort');
  const answers = await Promise.all(Array.from({ length: 5 }, () => chat('berta')));
  assert.deepEqual(answers.map((r) => r.status).sort(), [200, 200, 429, 429, 429]);
  assert.match(answers.find((r) => r.status === 429).data.error, /Tageslimit für die KI ist erreicht \(2 Fragen\).*morgen.*jemand mit Admin-Rechten/);
  assert.equal(sent(), 2);
  assert.equal((await chat('anna')).status, 200);

  // Vier Berichte gleichzeitig: nacheinander gelesen, zwei warten gespeichert auf morgen
  reply(JSON.stringify({ doc_type: 'Laborbefund', doc_date: '2020-05-05', values: [] }));
  const start = Date.now();
  const docs = await Promise.all(['a', 'b', 'c', 'd'].map((n) => upload('berta', n)));
  assert.ok(Date.now() - start >= 195, 'zwei Aufrufe zu je 100 ms hintereinander');
  assert.deepEqual(docs.map((r) => r.status).sort(), [200, 200, 429, 429]);
  assert.match(docs.find((r) => r.status === 429).data.error, /2 Berichte\).*Die Datei ist gespeichert/);
  const waiting = db.prepare("SELECT id, stored_path FROM documents WHERE person_id = 2 AND status = 'error'").all();
  assert.equal(waiting.length, 2);
  assert.ok(waiting.every((d) => fs.statSync(d.stored_path).size > 0));

  // Jedes Konto sieht nur sich selbst, Gesamtkosten und Grenze nur Admins
  const berta = await own('berta');
  assert.deepEqual(berta.today, { reports: 2, questions: 2 });
  assert.deepEqual(Object.keys(berta).sort(), ['by', 'daily', 'month', 'today']);
  assert.deepEqual((await own('anna')).today, { reports: 0, questions: 1 });
  assert.equal((await call('berta', 'GET', '/api/ai-costs')).status, 403);
  assert.deepEqual((await call('anna', 'GET', '/api/admin')).data.costs.today, { 1: { reports: 0, questions: 1 }, 2: { reports: 2, questions: 2 } });

  // Am nächsten Tag geht es weiter
  db.prepare("UPDATE ai_usage SET at = '2026-01-01T12:00:00.000Z'").run();
  assert.equal((await call('berta', 'POST', `/api/documents/${waiting[0].id}/read`, {})).data.status, 'review');

  // Ein gescheiterter Aufruf ohne Antwort belegt keinen Platz
  f('reply', 'kaputt');
  for (let i = 0; i < 3; i++) assert.equal((await chat('berta')).status, 500);
  reply('Antwort');
  assert.equal((await chat('berta')).status, 200);

  // Die lokale KI zählt nicht, ohne Limit läuft alles
  db.prepare("UPDATE ai_usage SET model = 'ollama/test' WHERE purpose = 'chat'").run();
  assert.equal((await own('berta')).today.questions, 0);
  assert.deepEqual((await daily('anna', { reports: null, questions: null })).data.daily, { reports: null, questions: null });
  for (let i = 0; i < 3; i++) assert.equal((await chat('berta')).status, 200);
});
