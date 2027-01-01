import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PORT = 4069;
const URL_ = `http://127.0.0.1:${PORT}`;

// Alle Angaben sind erfunden
test('Freigabe: nur gewählte Abschnitte, nur lesend, befristet, widerrufbar', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-frei-'));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  let db;
  t.after(() => { db?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  db = new Database(env.DB_PATH);

  const call = async (method, p, body, headers) => {
    const r = await fetch(URL_ + p, { method, headers: { ...(body && { 'content-type': 'application/json' }), ...headers }, body: body && JSON.stringify(body) });
    return { status: r.status, headers: r.headers, body: await r.json() };
  };
  const cookie = (await call('POST', '/api/login', { username: 'anna', password: 'passwort-anna' })).headers.get('set-cookie').split(';')[0];
  const anna = (method, p, body) => call(method, p, body, { cookie });
  const open = (token) => call('GET', '/api/share', null, { authorization: `Bearer ${token}` });

  await anna('POST', '/api/questions', { text: 'GEHEIM Frage' });
  await anna('POST', '/api/diagnoses', { name: 'GEHEIM Diagnose', status: 'bestaetigt', begin_on: '2019', note: 'GEHEIM' });
  await anna('POST', '/api/intakes', { medication: 'GEHEIM Mittel', taken_at: '2020-01-01T08:00' });
  await anna('POST', '/api/checkins', { day: '2020-01-01', energie: 1, notiz: 'GEHEIM Notiz' });
  await anna('POST', '/api/values', { parameter: 'Testwert', value: '9', ref_high: '5', measured_on: '2020-01-01' });

  const good = { label: 'Praxis Muster', days: 7, sections: ['auffaellig', 'labor', 'zeitachse'] };
  for (const bad of [{ label: ' ' }, { days: 0 }, { days: 31 }, { days: '7' }, { sections: [] }, { sections: ['alles'] }, { sections: ['checkin'] }]) assert.equal((await anna('POST', '/api/shares', { ...good, ...bad })).status, 400, JSON.stringify(bad));
  const { token, shares } = (await anna('POST', '/api/shares', good)).body;
  assert.match(token, /^[\w-]{43}$/);
  assert.ok(!JSON.stringify([shares, db.prepare('SELECT * FROM shares').all(), db.prepare('SELECT * FROM audit_log').all()]).includes(token));
  assert.ok(!('token_hash' in shares[0]));

  // Gewähltes kommt an, alles andere verlässt den Server nicht, auch nicht über Zeitachse und Auffälligkeiten
  const r = await open(token);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.body.laborwerte[0].parameter, 'Testwert');
  assert.match(JSON.stringify(r.body.ausreisser), /Testwert 9/);
  assert.equal(r.body.freigabe.von, 'anna');
  assert.doesNotMatch(JSON.stringify(r.body), /GEHEIM/);
  const all = (await anna('POST', '/api/shares', { ...good, sections: ['fragen', 'historie', 'medikamente', 'auffaellig', 'labor', 'schilddruese', 'zeitachse', 'checkin'] })).body.token;
  const full = (await anna('GET', '/api/chronology')).body;
  const { freigabe, erstellt, ...seen } = (await open(all)).body;
  const { erstellt: _, ...expected } = full;
  assert.deepEqual(seen, expected);

  // Der Schlüssel öffnet sonst nichts und gilt nicht als Anmeldung
  for (const [m, p] of [['GET', '/api/documents'], ['GET', '/api/chronology'], ['GET', '/api/shares'], ['POST', '/api/questions']]) {
    assert.equal((await call(m, p, m === 'POST' ? { text: 'x' } : null, { authorization: `Bearer ${token}`, cookie: `gp_session=${token}` })).status, 401, p);
  }
  assert.equal((await fetch(`${URL_}/api/share?token=${token}`)).status, 404);
  assert.equal((await open('x'.repeat(43))).status, 404);

  // Zugriffe sind sichtbar, Widerruf und Ablauf gelten sofort
  assert.equal((await anna('GET', '/api/shares')).body.find((s) => s.label === 'Praxis Muster' && s.sections.length === 3).uses, 1);
  assert.equal((await anna('POST', '/api/shares/1/revoke')).body.shares.find((s) => s.id === 1).active, false);
  assert.equal((await open(token)).status, 404);
  assert.equal((await open(all)).status, 200);
  db.prepare('UPDATE shares SET expires_at = ? WHERE id = 2').run(Date.now() - 1);
  assert.equal((await open(all)).status, 404);
  assert.equal((await anna('POST', '/api/shares/99/revoke')).status, 404);

  const page = await fetch(`${URL_}/freigabe`);
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
  assert.match(await page.text(), /Zusammenfassung für den Arzttermin/);
});
