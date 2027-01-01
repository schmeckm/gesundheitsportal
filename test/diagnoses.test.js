import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PORT = 4021;
const URL_ = `http://127.0.0.1:${PORT}`;

// Alle Angaben sind erfunden
test('Überblick: Diagnosen und Empfehlungen', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-ov-'));
  const reply = path.join(dir, 'reply.json');
  const log = path.join(dir, 'log');
  fs.writeFileSync(log, '');
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ANTHROPIC_API_KEY: 'test', MOCK_REPLY: reply, MOCK_LOG: log };
  const srv = spawn(process.execPath, ['--import', './test/mock-recommend.mjs', '--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  let db;
  t.after(() => { db?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  let cookie;
  const call = async (method, p, body) => {
    const res = await fetch(URL_ + p, { method, headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
    return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] };
  };
  const calls = () => fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const answer = (empfehlungen, stop_reason = 'end_turn') => fs.writeFileSync(reply, JSON.stringify({ stop_reason, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify({ empfehlungen }) }] }));

  assert.equal((await call('GET', '/api/overview')).status, 401);
  cookie = (await call('POST', '/api/login', { username: 'test', password: 'erstes-passwort' })).cookie;

  // Ohne Daten: nichts voreingetragen, kein Aufruf
  assert.deepEqual((await call('GET', '/api/overview')).data, { diagnoses: [], events: [], input: [], recommendations: null });
  assert.equal((await call('POST', '/api/recommendations')).status, 400);

  // Eingaben prüfen
  for (const bad of [{}, { name: 'Testdiagnose' }, { name: 'Testdiagnose', status: 'constructor' }, { name: ' ', status: 'verdacht' }, { name: 'x', status: 'verdacht', begin_on: '1200' }]) {
    assert.equal((await call('POST', '/api/diagnoses', bad)).status, 400);
  }
  await call('POST', '/api/diagnoses', { name: 'Testdiagnose A', status: 'verdacht', begin_on: '2020' });
  assert.equal((await call('POST', '/api/diagnoses', { name: 'testdiagnose  a', status: 'bestaetigt' })).status, 400);
  const dx = (await call('POST', '/api/diagnoses', { name: 'Testdiagnose B', status: 'bestaetigt' })).data.diagnoses;
  assert.deepEqual(dx.map((d) => d.name), ['Testdiagnose B', 'Testdiagnose A']);
  const changed = await call('PUT', `/api/diagnoses/${dx[1].id}`, { name: 'Testdiagnose A', status: 'frueher', begin_on: '' });
  assert.partialDeepStrictEqual(changed.data.diagnoses[1], { id: dx[1].id, name: 'Testdiagnose A', status: 'frueher', begin_on: null, document_id: null });

  db = new Database(env.DB_PATH);
  db.prepare("INSERT INTO measurements (measured_on, parameter, value, unit, ref_high, lab, source, person_id) VALUES ('2020-01-01', 'Testwert', 9, 'mmol/l', 5, 'Geheimlabor', 'lab', 1)").run();
  db.prepare("INSERT INTO intakes (medication, taken_at, person_id) VALUES ('Geheimpräparat', '2020-01-01', 1)").run();

  const ok = { kategorie: 'ernaehrung', titel: 'Testtitel', text: 'Iss abwechslungsreich.', basis: ['L1', 'D999', 'L1'] };
  answer([
    ok,
    { ...ok, basis: ['X1'] }, // Grundlage erfunden
    { ...ok, text: 'Erhöhe die Dosis.' },
    { ...ok, text: 'Nimm täglich 200 mg davon.' },
    { ...ok, text: 'Setze das Präparat ab.' },
  ]);
  const { input } = (await call('GET', '/api/overview')).data;
  assert.equal(calls().length, 0); // Anzeigen allein kostet nichts

  // Doppelklick löst nur einen Aufruf aus
  const both = await Promise.all([call('POST', '/api/recommendations'), call('POST', '/api/recommendations')]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal(calls().length, 1);

  // Gesendet wird genau das, was vorher angezeigt wurde
  const [sent] = calls();
  assert.deepEqual(JSON.parse(sent.messages[0].content[0].text.split('Daten (JSON):\n')[1]), input);
  assert.ok(!JSON.stringify(sent).includes('Geheim'));
  assert.equal(sent.output_config.format.type, 'json_schema');

  // Werte in der Grundlage kommen aus der Datenbank, nicht aus der Antwort
  let { recommendations: rec } = (await call('GET', '/api/overview')).data;
  assert.equal(rec.items.length, 1);
  assert.equal(rec.omitted, 4);
  assert.equal(rec.outdated, false);
  assert.deepEqual(rec.items[0].basis.map((b) => [b.name, b.wert, b.referenz]), [['Testwert', 9, 'über Referenz']]);
  assert.ok(!Number.isNaN(Date.parse(rec.created_at)));

  // Abgebrochene Antwort: die alte Fassung bleibt
  answer([{ ...ok, titel: 'Neu' }], 'max_tokens');
  assert.equal((await call('POST', '/api/recommendations')).status, 500);
  rec = (await call('GET', '/api/overview')).data.recommendations;
  assert.equal(rec.items[0].titel, 'Testtitel');

  // Geänderte Diagnosen machen die Empfehlungen kenntlich veraltet
  const after = (await call('DELETE', `/api/diagnoses/${dx[0].id}`)).data;
  assert.equal(after.diagnoses.length, 1);
  assert.equal(after.recommendations.outdated, true);
  assert.equal((await call('DELETE', `/api/diagnoses/${dx[0].id}`)).status, 404);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE entity = 'diagnosis'").get().n, 5);

  assert.equal((await call('DELETE', '/api/recommendations')).data.recommendations, null);
});
