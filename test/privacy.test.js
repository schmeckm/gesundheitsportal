// Nutzungshinweis, Zustimmung zur KI und Datenschutzhinweis. Anbieter nachgestellt, Personen und Werte erfunden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';
import bcrypt from 'bcryptjs';

test('Jede Verbindung nach aussen steht im Datenschutzhinweis', () => {
  // Ruft eine neue Datei fetch auf, zuerst src/privacy.js ergänzen und dann hier eintragen. backup.js fragt nur das eigene Portal.
  const files = fs.readdirSync('src').filter((n) => n.endsWith('.js') && /\bfetch\(|node:https?'|node:net'/.test(fs.readFileSync(`src/${n}`, 'utf8')));
  assert.deepEqual(files.sort(), ['backup.js', 'extract.js', 'gmail.js', 'notify.js', 'passkeys.js', 'protection.js', 'providers.js']);
  // Die beiden mit node:net prüfen nur Adressen
  for (const n of ['passkeys.js', 'protection.js']) assert.doesNotMatch(fs.readFileSync(`src/${n}`, 'utf8'), /\bfetch\(|net\.(connect|createConnection)/, n);
});

// anna = 1 (erste Person), berta = 2
test('Hinweis bestätigen, KI je Akte und Anbieter zustimmen, ohne Zustimmung geht nichts hinaus', async (t) => {
  const PORT = 4117;
  const url = `http://127.0.0.1:${PORT}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-datenschutz-'));
  const log = path.join(dir, 'log');
  const answers = path.join(dir, 'answers.json');
  fs.writeFileSync(log, '');
  fs.writeFileSync(answers, JSON.stringify({
    claude: { stop_reason: 'end_turn', content: [{ type: 'text', text: '{"doc_type":"Laborbefund","doc_date":"2020-05-05","values":[{"parameter":"Testwert","value":5,"unit":"mg/l"}]}' }] },
    openai: { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: 'Von OpenAI' }] }] },
    tags: { models: [] },
  }));
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), MOCK_ANSWERS: answers, MOCK_LOG: log, ANTHROPIC_API_KEY: 'k-claude', OPENAI_API_KEY: 'k-openai',
  };
  const srv = spawn(process.execPath, ['--import', './test/mock-providers.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const db = new Database(env.DB_PATH);
  t.after(() => { db.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  db.prepare('INSERT INTO persons (id) VALUES (2)').run();
  db.prepare('INSERT INTO users (username, pass_hash, person_id) VALUES (?, ?, 2)').run('berta', bcrypt.hashSync('passwort-berta', 4));

  const cookies = {};
  const call = async (who, method, p, body) => {
    const form = body instanceof FormData;
    const r = await fetch(url + p, { method, headers: { cookie: cookies[who] || '', ...(body && !form && { 'content-type': 'application/json' }) }, body: form ? body : body && JSON.stringify(body) });
    if (p === '/api/login') cookies[who] = r.headers.get('set-cookie').split(';')[0];
    return { status: r.status, body: await r.json() };
  };
  const sent = () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => new URL(JSON.parse(l).url).hostname);
  const upload = (who, text) => { const fd = new FormData(); fd.append('file', new Blob([`%PDF-1.4 ${text}`], { type: 'application/pdf' }), 't.pdf'); return call(who, 'POST', '/api/documents', fd); };

  // ---- Nutzungshinweis: auch das bestehende Konto muss ihn bestätigen, der Server hält alles andere zurück ----
  const opened = await call('anna', 'POST', '/api/login', { username: 'anna', password: 'passwort-anna' });
  assert.equal(opened.body.must_change, true);
  assert.equal((await call('anna', 'POST', '/api/password', { current: 'passwort-anna', next: 'passwort-anna-neu' })).status, 200);
  for (const [who, password] of [['anna', 'passwort-anna-neu'], ['berta', 'passwort-berta']]) {
    const r = await call(who, 'POST', '/api/login', { username: who, password });
    assert.deepEqual([r.body.notice, r.body.ask_ai], [false, true]);
  }
  for (const [m, p] of [['GET', '/api/documents'], ['POST', '/api/chat'], ['GET', '/api/ai-consent'], ['GET', '/api/family'], ['GET', '/api/noticexyz'], ['GET', '/api/admin/operator']]) assert.equal((await call('anna', m, p, m === 'POST' ? { message: 'x' } : undefined)).status, 403, p);
  assert.equal((await call('anna', 'GET', '/api/privacy')).status, 200);
  const notice = (await call('anna', 'GET', '/api/notice')).body;
  assert.equal(notice.accepted_at, null);
  assert.match(JSON.stringify(notice), /keine Diagnosen.*144.*Original.*Medikamente.*ohne Gewähr/);
  assert.doesNotMatch(JSON.stringify(notice), /haftet nicht|jede Haftung|Haftung ausgeschlossen/i);
  for (const body of [{}, { version: 'alt' }]) assert.equal((await call('anna', 'POST', '/api/notice', body)).status, 409);
  for (const who of ['anna', 'berta']) assert.ok((await call(who, 'POST', '/api/notice', { version: notice.version })).body.accepted_at > 1e12);
  assert.equal((await call('anna', 'GET', '/api/me')).body.notice, true);
  // Neue Fassung: erneut fragen
  db.prepare("UPDATE users SET notice_version = '2020-01-01' WHERE person_id = 1").run();
  assert.equal((await call('anna', 'GET', '/api/documents')).status, 403);
  assert.equal((await call('anna', 'GET', '/api/notice')).body.earlier, true);
  await call('anna', 'POST', '/api/notice', { version: notice.version });

  // ---- Ohne Zustimmung: kein Aufruf, der Befund bleibt und lässt sich von Hand ausfüllen ----
  await call('anna', 'POST', '/api/diagnoses', { kind: 'diagnose', name: 'Testdiagnose', status: 'bestaetigt' });
  for (const [p, body] of [['/api/chat', { message: 'Hallo' }], ['/api/recommendations', {}]]) assert.equal((await call('anna', 'POST', p, body)).status, 428, p);
  const first = (await upload('anna', 'eins')).body;
  assert.deepEqual([first.status, first.values, first.unread], ['review', 0, true]);
  assert.equal((await call('anna', 'POST', `/api/documents/${first.id}/read`, {})).status, 428);
  const draft = (await call('anna', 'GET', `/api/documents/${first.id}/review`)).body.draft;
  assert.match(draft.warning, /von Hand/);
  const value = { orig: null, parameter: 'Testwert', value: '5', value_text: '', unit: 'mg/l', ref_low: '', ref_high: '', measured_on: '2020-01-01' };
  const filled = { ...draft, doc_date: '2020-01-01', values: [value] };
  await call('anna', 'PUT', `/api/documents/${first.id}/review`, filled);
  assert.equal((await call('anna', 'POST', `/api/documents/${first.id}/read`, {})).status, 409);
  assert.equal((await call('anna', 'POST', `/api/documents/${first.id}/confirm`, filled)).body.values, 1);
  assert.equal((await call('anna', 'POST', '/api/explain', { parameter: 'Testwert' })).status, 428);
  const preview = (await call('anna', 'GET', '/api/chat/specialists/labs')).body;
  assert.equal(preview.rows.length, 1);
  const specialist = { provider:'claude', message:'Test', version:preview.version, indices:[0] };
  assert.equal((await call('anna', 'POST', '/api/chat/specialists/labs', specialist)).status, 428);
  const second = (await upload('anna', 'zwei')).body;
  assert.deepEqual(sent(), []);

  // ---- Zustimmen: nur die gelesene Fassung, nur ein benutzter Anbieter. Gilt für Anna, nicht für Berta. ----
  const view = (await call('anna', 'GET', '/api/ai-consent')).body;
  assert.deepEqual(view.providers.map((p) => [p.id, p.agreed]), [['claude', null]]);
  const say = (who, provider, agreed, version = view.version) => call(who, 'POST', '/api/ai-consent', { provider, agreed, version });
  assert.equal((await say('anna', 'claude', true, 'alt')).status, 409);
  assert.equal((await say('anna', 'openai', true)).status, 409);
  for (const args of [['ollama', true], ['x', true], ['claude', 'ja']]) assert.equal((await say('anna', ...args)).status, 400);
  assert.equal((await say('anna', 'claude', true)).body.pending, false);
  assert.equal((await call('anna', 'POST', `/api/documents/${second.id}/read`, {})).body.values, 1);
  assert.equal((await call('anna', 'POST', '/api/chat', { message: 'Hallo', provider: 'claude' })).status, 200);
  assert.deepEqual(sent(), ['api.anthropic.com', 'api.anthropic.com']);
  assert.equal((await call('berta', 'POST', '/api/chat', { message: 'Hallo', provider: 'claude' })).status, 428);

  // ---- Neuer Anbieter im Chat: das Portal fragt erneut ----
  const model = (await call('anna', 'GET', '/api/ai-costs/assistant')).body.providers.find((p) => p.id === 'openai').models[0].id;
  assert.equal((await call('anna', 'PUT', '/api/ai-costs/assistant', { provider: 'openai', model, confirmed: 'openai' })).status, 200);
  assert.equal((await call('anna', 'GET', '/api/me')).body.ask_ai, true);
  assert.equal((await call('anna', 'POST', '/api/chat', { message: 'Hallo', provider: 'openai' })).status, 428);
  await say('anna', 'openai', true);
  assert.equal((await call('anna', 'POST', '/api/chat', { message: 'Hallo', provider: 'openai' })).body.reply, 'Von OpenAI');
  assert.equal(sent().length, 3);

  // ---- Ablehnen und zurückziehen, mit Datum und Fassung gespeichert ----
  for (const p of ['claude', 'openai']) await say('berta', p, false);
  assert.equal((await call('berta', 'GET', '/api/me')).body.ask_ai, false);
  await say('anna', 'openai', false);
  assert.equal((await call('anna', 'POST', '/api/chat', { message: 'Hallo', provider: 'openai' })).status, 428);
  assert.equal(sent().length, 3);
  const rows = db.prepare('SELECT provider, version, agreed, at, decided_by FROM ai_consents WHERE person_id = 1 ORDER BY id').all();
  assert.deepEqual(rows.map((r) => [r.provider, r.version, r.agreed, r.decided_by]), [['claude', view.version, 1, 1], ['openai', view.version, 1, 1], ['openai', view.version, 0, 1]]);
  assert.ok(rows.every((r) => r.at > 1e12));
  // Zu einer älteren Fassung gilt die Zustimmung nicht mehr
  db.prepare("UPDATE ai_consents SET version = '2020-01-01' WHERE provider = 'claude' AND person_id = 1").run();
  assert.equal((await call('anna', 'POST', '/api/explain', { parameter: 'Testwert' })).status, 428);
  await say('anna', 'claude', true);

  // ---- Mitgeführte Akten: beim Kind entscheidet, wer sie führt, bei Erwachsenen nur die Person selbst ----
  const kind = (await call('anna', 'POST', '/api/family/records', { name: 'Testkind' })).body.carried[0].id;
  await call('anna', 'POST', '/api/family/open', { person: kind });
  assert.equal((await call('anna', 'GET', '/api/me')).body.ask_ai, true);
  assert.equal((await upload('anna', 'kind')).body.unread, true);
  await say('anna', 'claude', true);
  assert.equal((await upload('anna', 'kind2')).body.values, 1);
  assert.equal(db.prepare("SELECT decided_by FROM ai_consents WHERE person_id = ? AND provider = 'claude'").get(kind).decided_by, 1);
  await call('berta', 'POST', '/api/family/allow', { username: 'anna', password: 'passwort-berta' });
  await call('anna', 'POST', '/api/family/open', { person: 2 });
  assert.equal((await call('anna', 'GET', '/api/me')).body.ask_ai, false);
  assert.equal((await call('anna', 'GET', '/api/ai-consent')).body.can_decide, false);
  assert.equal((await say('anna', 'claude', true)).status, 403);
  const before = sent().length;
  assert.equal((await call('anna', 'POST', '/api/chat', { message: 'Hallo', provider: 'openai' })).status, 403);
  assert.equal((await upload('anna', 'berta')).body.unread, true);
  assert.equal(sent().length, before);

  // ---- Datenschutzhinweis: nur Eingerichtetes ist aktiv, den Betreiber tragen nur Admins ein ----
  const ways = async () => Object.fromEntries((await call('berta', 'GET', '/api/privacy')).body.ways.map((w) => [w.name, w.active]));
  assert.deepEqual(await ways(), {
    'KI: Claude von Anthropic': true, 'KI: ChatGPT von OpenAI': true, 'Befunde aus Gmail holen': false, 'Bericht an eine Praxis senden': false,
    'Hinweise über Telegram': false, 'Freigabe-Link': false, 'Backup in einen Cloud-Speicher': false,
  });
  await call('berta', 'POST', '/api/shares', { label: 'Praxis', days: 3, sections: ['labor'] });
  await call('anna', 'PUT', '/api/ai-costs/assistant', { provider: 'claude' });
  const now = await ways();
  assert.deepEqual([now['KI: ChatGPT von OpenAI'], now['Freigabe-Link']], [false, true]);
  const contact = { name: 'Testbetreiber', contact: 'frage@example.com' };
  assert.equal((await call('berta', 'PUT', '/api/admin/operator', contact)).status, 403);
  assert.equal((await call('anna', 'PUT', '/api/admin/operator', { name: 'x'.repeat(81) })).status, 400);
  await call('anna', 'PUT', '/api/admin/operator', contact);
  assert.deepEqual((await call('berta', 'GET', '/api/privacy')).body.operator, contact);
});
