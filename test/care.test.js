import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import Database from './open-db.js';

test('Pflege: Land, Plan, Gabe, Besuch und enger Zugang', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-care-'));
  const PORT = 3978;
  const url = `http://127.0.0.1:${PORT}`;
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'anna', APP_PASSWORD: 'passwort-anna', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  let srv;
  const stop = () => new Promise((r) => { if (!srv || srv.exitCode !== null) return r(); srv.once('exit', r); srv.kill(); });
  t.after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env });
  for (let i = 0; i < 300; i++) { try { await fetch(`${url}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  const login = async (username, password) => (await fetch(`${url}/api/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) })).headers.get('set-cookie').split(';')[0];
  const call = (cookie, method, p, body) => fetch(url + p, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });

  const anna = await login('anna', 'passwort-anna');
  assert.equal((await (await call(anna, 'GET', '/api/admin/country')).json()).country, null);
  assert.equal((await call(anna, 'PUT', '/api/admin/country', { country: 'de' })).status, 200);
  assert.equal((await (await call(anna, 'GET', '/api/admin/country')).json()).code, 'PZN');

  const saved = await (await call(anna, 'POST', '/api/care/meds', { name: 'Testmittel', dose: '1 Tablette', times: ['morgen'], code: '12345678' })).json();
  assert.equal(saved.due.length, 1);
  const med = saved.due[0].med_id;
  const taken = await (await call(anna, 'POST', '/api/care/doses', { med_id: med, slot: 'morgen', status: 'genommen' })).json();
  assert.equal(taken.due[0].status, 'genommen');
  const visit = await (await call(anna, 'POST', '/api/care/visits', { observation: 'ruhig', bp_sys: 120, bp_dia: 80, pulse: 70, weight: 70 })).json();
  assert.equal(visit.visits[0].observation, 'ruhig');
  assert.equal(visit.vitals.blutdruck.value, 120);

  const db = new Database(path.join(dir, 't.db'));
  db.prepare('INSERT INTO persons (id) VALUES (2)').run();
  db.prepare('INSERT INTO users (username, pass_hash, person_id, must_change, notice_version) VALUES (?, ?, 2, 0, ?)').run('pflege', bcrypt.hashSync('passwort-pflege', 4), '2027-01-01');
  db.close();
  assert.equal((await call(anna, 'POST', '/api/care-access/allow', { username: 'pflege', password: 'passwort-anna' })).status, 200);

  const pflege = await login('pflege', 'passwort-pflege');
  assert.equal((await call(pflege, 'POST', '/api/care-access/open', { person: 1 })).status, 200);
  const today = await call(pflege, 'GET', '/api/care/today');
  assert.equal(today.status, 200);
  assert.equal((await today.json()).due[0].name, 'Testmittel');
  assert.equal((await call(pflege, 'GET', '/api/overview')).status, 403);
  assert.equal((await call(pflege, 'GET', '/api/documents')).status, 403);
  assert.equal((await call(pflege, 'POST', '/api/care/meds', { name: 'Fremd' })).status, 403);
  assert.equal((await call(pflege, 'POST', '/api/care/doses', { med_id: med, slot: 'morgen', status: 'gegeben' })).status, 200);
  const me = await (await call(pflege, 'GET', '/api/me')).json();
  assert.equal(me.care, true);
  assert.equal(me.person, 1);
});
