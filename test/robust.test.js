import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4081;
const URL_ = `http://localhost:${PORT}`;

test('Fehlerhafte Anfragen beenden das Portal nicht und landen nicht im Log', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-robust-'));
  const env = {
    PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), NODE_ENV: 'production',
    APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env });
  let log = '';
  for (const s of [srv.stdout, srv.stderr]) s.on('data', (d) => { log += d; });
  t.after(() => { srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const send = (p, body, headers = {}) => fetch(URL_ + p, { method: 'POST', headers: { 'content-type': 'application/json', origin: URL_, ...headers }, body });

  // Ohne Anmeldung: ein Fehler in einer async-Funktion
  const odd = '{"id":{"toString":1,"valueOf":1}}';
  const r = await send('/api/passkey/login', odd);
  assert.equal(r.status, 500);
  assert.deepEqual(await r.json(), { error: 'Im Portal ist ein Fehler aufgetreten.' });
  assert.equal(srv.exitCode, null, 'das Portal läuft weiter');

  // Ungültiges JSON: die Eingabe darf weder in der Antwort noch im Log stehen
  for (const body of ['streng-geheim', '{"password":"streng-geheim']) {
    const bad = await send('/api/login', body);
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { error: 'Ungültige Anfrage' });
  }
  assert.equal((await send('/api/login', JSON.stringify({ password: 'x'.repeat(5000) }))).status, 413);

  // Mit Anmeldung dasselbe beim Dr. Assistant
  const login = await send('/api/login', JSON.stringify({ username: 'test', password: 'erstes-passwort' }));
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await send('/api/chat', '{"message":{"toString":1,"valueOf":1}}', { cookie })).status, 500);
  // Abgeschnittener Upload
  const part = '--x\r\nContent-Disposition: form-data; name="file"; filename="a.pdf"\r\nContent-Type: application/pdf\r\n\r\n%PDF';
  assert.equal((await send('/api/documents', part, { cookie, 'content-type': 'multipart/form-data; boundary=x' })).status, 400);
  // Mehrere Seiten ohne Grössenangabe, sonst liefe der Arbeitsspeicher voll
  const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(part)); c.close(); } });
  const pages = await fetch(`${URL_}/api/documents/pages`, { method: 'POST', duplex: 'half', headers: { cookie, 'content-type': 'multipart/form-data; boundary=x' }, body: stream });
  assert.equal(pages.status, 411);
  assert.equal((await fetch(`${URL_}/healthz`)).status, 200);
  assert.doesNotMatch(log, /streng-geheim/);
  assert.match(log, /Fehler bei POST \/api\/passkey\/login: TypeError/);
});
