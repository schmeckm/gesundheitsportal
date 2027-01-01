import './test-key.mjs';
// Andere KI-Anbieter für Akte fragen. Alle Anbieter sind nachgestellt, Personen und Schlüssel erfunden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';
import bcrypt from 'bcryptjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-anbieter-'));
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
process.env.DB_PATH = path.join(dir, 'einheit.db');
const { costOf } = await import('../src/ai-costs.js');
const { PROVIDERS, ollamaUrl } = await import('../src/providers.js');

const ANSWERS = {
  openai: { status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: 'Von OpenAI' }] }], usage: { input_tokens: 10_000, input_tokens_details: { cached_tokens: 4_000, cache_write_tokens: 1_000 }, output_tokens: 2_000 } },
  gemini: { status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: 'Von Google' }] }], usage: { total_input_tokens: 10_000, total_cached_tokens: 0, total_output_tokens: 500, total_thought_tokens: 1_500 } },
  mistral: { choices: [{ finish_reason: 'stop', message: { content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'geheim gedacht' }] }, { type: 'text', text: 'Von Mistral' }] } }], usage: { prompt_tokens: 10_000, completion_tokens: 2_000 } },
  ollama: { message: { content: 'Von lokal', thinking: 'geheim gedacht' }, done_reason: 'stop', prompt_eval_count: 900, eval_count: 50 },
  claude: { model: 'claude-sonnet-5-6', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Von Claude' }], usage: { input_tokens: 10, output_tokens: 2 } },
};

test('Preise der anderen Anbieter', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} statt ${b}`);
  for (const m of PROVIDERS.flatMap((p) => p.models || [])) assert.ok(costOf(m.id, { input_tokens: 1 }).known, m.id);
  near(costOf('gpt-6.1-terra', { input_tokens: 272_000, output_tokens: 1_000 }).cost, 0.277);
  near(costOf('gpt-6.1-terra', { input_tokens: 300_000, output_tokens: 1_000 }).cost, 0.6075); // langer Aufruf: Eingabe doppelt, Ausgabe 1.5-fach
  assert.deepEqual(costOf('ollama/gemma4:latest', { input_tokens: 1e6, output_tokens: 1e6 }), { cost: 0, known: true });
});

test('Ollama nur auf dem eigenen Rechner oder im eigenen Netz', () => {
  const at = (url) => { process.env.OLLAMA_URL = url; return ollamaUrl(); };
  for (const ok of ['http://host.docker.internal:11434', 'http://localhost:11434/', 'http://192.168.1.20:11434', 'http://100.101.1.2:11434']) assert.equal(at(ok), new URL(ok).origin);
  for (const bad of ['', 'kein-url', 'https://ollama.com', 'http://8.8.8.8:11434', 'http://localhost.example.com', 'http://localhost@example.com', 'file:///etc']) assert.equal(at(bad), null, bad);
  delete process.env.OLLAMA_URL;
});

test('Anbieter wählen: nur eingerichtet, nur bestätigt, nur Admins, ohne stillen Wechsel', async (t) => {
  const PORT = 4091;
  const url = `http://127.0.0.1:${PORT}`;
  const answers = path.join(dir, 'answers.json');
  const log = path.join(dir, 'log');
  const tags = [{ name: 'gemma4:latest' }, { name: 'gemma4:cloud' }, { name: 'umbenannt', remote_host: 'https://ollama.com', remote_model: 'x' }];
  const answer = (more = {}) => fs.writeFileSync(answers, JSON.stringify({ ...ANSWERS, tags: { models: tags }, ...more }));
  answer();
  fs.writeFileSync(log, '');
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna',
    APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), MOCK_ANSWERS: answers, MOCK_LOG: log,
    ANTHROPIC_API_KEY: 'k-claude', OPENAI_API_KEY: 'k-openai', GEMINI_API_KEY: 'k-gemini', OLLAMA_URL: 'http://host.docker.internal:11434',
  };
  let srv;
  t.after(() => srv.kill());
  const start = async () => {
    srv = spawn(process.execPath, ['--import', './test/mock-providers.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
    for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  };
  const restart = async () => { const ended = new Promise((done) => srv.on('exit', done)); srv.kill(); await ended; await start(); };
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
  const chat = (who, provider) => call(who, 'POST', '/api/chat', { message: 'Frage', provider });
  const choose = (body, who = 'anna') => call(who, 'PUT', '/api/ai-costs/assistant', body);
  const lines = () => fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const spent = async () => (await call('anna', 'GET', '/api/ai-costs')).data.spent;

  // Voreinstellung Claude, Mistral ohne Schlüssel nicht wählbar
  let r = await call('anna', 'GET', '/api/ai-costs/assistant');
  assert.equal(r.data.provider, 'claude');
  assert.deepEqual(r.data.providers.map((p) => [p.id, p.ready]), [['claude', true], ['openai', true], ['gemini', true], ['mistral', false], ['ollama', true]]);
  assert.doesNotMatch(JSON.stringify(r.data), /k-openai|k-gemini/);
  assert.deepEqual(r.data.providers[4].models.map((m) => m.id), ['gemma4:latest']); // ohne Cloud-Modelle
  assert.equal((await chat('berta')).data.reply, 'Von Claude');

  assert.equal((await call('berta', 'GET', '/api/ai-costs/assistant')).status, 403);
  assert.equal((await choose({ provider: 'openai', model: 'gpt-6.1-terra', confirmed: 'openai' }, 'berta')).status, 403);
  for (const body of [{ provider: 'mistral', model: 'mistral-large-4-0', confirmed: 'mistral' }, { provider: 'openai', model: 'gibt-es-nicht', confirmed: 'openai' }, { provider: 'ollama', model: 'gemma4:cloud' }, { provider: 'x' }, {}]) {
    assert.equal((await choose(body)).status, 400, JSON.stringify(body));
  }
  // Ohne Bestätigung für genau diesen Anbieter bleibt es bei Claude
  for (const confirmed of [undefined, true, 'gemini']) {
    r = await choose({ provider: 'openai', model: 'gpt-6.1-terra', confirmed });
    assert.equal(r.status, 400);
    assert.match(r.data.error, /OpenAI \(USA\)/);
  }
  assert.equal((await call('berta', 'GET', '/api/chat/provider')).data.id, 'claude');

  // OpenAI: wer noch den alten Hinweis sieht, schickt nichts an den neuen Anbieter
  assert.equal((await choose({ provider: 'openai', model: 'gpt-6.1-terra', confirmed: 'openai' })).data.provider, 'openai');
  const count = lines().length;
  for (const seen of [undefined, 'claude', 'gemini']) assert.equal((await chat('berta', seen)).status, 409);
  assert.equal(lines().length, count);
  assert.equal((await call('berta', 'GET', '/api/chat/provider')).data.recipient, 'OpenAI (USA)');
  let before = await spent();
  assert.equal((await chat('berta', 'openai')).data.reply, 'Von OpenAI');
  let last = lines().at(-1);
  assert.equal(last.url, 'https://api.openai.com/v1/responses');
  assert.equal(last.headers.authorization, 'Bearer k-openai');
  assert.equal(last.body.store, false);
  assert.match(last.body.input, /Frage: Frage$/);
  assert.ok(Math.abs(await spent() - before - (5_000 * 1 + 2_000 * 5 + 1_000 * 1.25 + 4_000 * 0.05) / 1e6) < 1e-9);
  // Modell wechseln beim selben Anbieter braucht keine neue Bestätigung
  assert.equal((await choose({ provider: 'openai', model: 'gpt-6-luna' })).data.model, 'gpt-6-luna');

  // Erklärungen bleiben bei Claude
  db.prepare("INSERT INTO main.measurements (person_id, parameter, value, unit, measured_on, source) VALUES (1, 'Testwert', 1, 'x', '2020-01-01', 'manuell')").run();
  assert.equal((await call('anna', 'POST', '/api/explain', { parameter: 'Testwert' })).status, 200);
  assert.match(lines().at(-1).url, /^https:\/\/api\.anthropic\.com\//);

  // Gemini: Nachdenken zählt zur Ausgabe
  await choose({ provider: 'gemini', model: 'gemini-4-hydrogen', confirmed: 'gemini' });
  before = await spent();
  assert.equal((await chat('anna', 'gemini')).data.reply, 'Von Google');
  last = lines().at(-1);
  assert.equal(last.headers['x-goog-api-key'], 'k-gemini');
  assert.equal(last.body.store, false);
  assert.ok(Math.abs(await spent() - before - 0.03) < 1e-9);

  // Fehler beim Anbieter: Meldung ohne Schlüssel, keine Anfrage an einen anderen
  const sent = lines().length;
  answer({ gemini: { fail: 401 } });
  r = await chat('anna', 'gemini');
  assert.equal(r.status, 500);
  assert.match(r.data.error, /Google hat den Zugang abgelehnt/);
  assert.deepEqual(lines().slice(sent).map((l) => new URL(l.url).hostname), ['generativelanguage.googleapis.com']);
  answer();

  // Grenze erreicht: bezahlte Anbieter halten an, die lokale KI läuft weiter und kostet nichts
  await call('anna', 'PUT', '/api/ai-costs/limit', { limit: 0.01 });
  assert.equal((await chat('anna', 'gemini')).status, 429);
  assert.equal((await choose({ provider: 'ollama', model: 'gemma4:latest' })).data.provider, 'ollama');
  before = await spent();
  assert.equal((await chat('anna', 'ollama')).data.reply, 'Von lokal');
  assert.ok(lines().at(-1).body.options.num_ctx >= 8192);
  assert.equal(await spent(), before);
  assert.equal((await call('berta', 'GET', '/api/chat/provider')).data.recipient, null);
  // Zeigt der Name inzwischen auf ein Cloud-Modell, geht nichts hinaus
  answer({ tags: { models: [{ name: 'gemma4:latest', remote_host: 'https://ollama.com' }] } });
  assert.match((await chat('anna', 'ollama')).data.error, /nicht mehr installiert/);
  assert.match(lines().at(-1).url, /\/api\/tags$/);
  answer();
  await call('anna', 'PUT', '/api/ai-costs/limit', { limit: null });

  // Mistral mit Schlüssel, der Gedankengang bleibt draussen. Gilt nach dem Neustart weiter.
  env.MISTRAL_API_KEY = 'k-mistral';
  await restart();
  await choose({ provider: 'mistral', model: 'mistral-large-4-0', confirmed: 'mistral' });
  assert.equal((await chat('anna', 'mistral')).data.reply, 'Von Mistral');
  assert.equal(lines().at(-1).url, 'https://api.eu.mistral.ai/v1/chat/completions');
  // Schlüssel entfernt: Meldung statt Wechsel zu Claude
  delete env.MISTRAL_API_KEY;
  await restart();
  const n = lines().length;
  assert.match((await chat('berta', 'mistral')).data.error, /MISTRAL_API_KEY.*Admin-Rechten/);
  assert.equal(lines().length, n);
  // Zurück zu Claude geht immer, ohne Bestätigung
  assert.equal((await choose({ provider: 'claude' })).data.provider, 'claude');
  assert.equal((await chat('berta', 'claude')).data.reply, 'Von Claude');
});
