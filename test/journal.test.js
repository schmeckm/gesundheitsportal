// Journal-Modus der Datenbank. Werte und Schlüssel sind erfunden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from './open-db.js';

const KEY = Buffer.alloc(32, 1).toString('base64');

function startEnv(dir, extra = {}) {
  return {
    PATH: process.env.PATH,
    DB_PATH: path.join(dir, 'health.db'),
    SCAN_DIR: path.join(dir, 'scans'),
    PORT: extra.PORT,
    APP_USER: 'test',
    APP_PASSWORD: 'erstes-passwort',
    APP_ENCRYPTION_KEY: KEY,
    ...extra,
  };
}

async function waitHealth(port) {
  for (let i = 0; i < 50; i++) {
    try { return await fetch(`http://127.0.0.1:${port}/healthz`); } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  throw new Error('Portal ist nicht gestartet');
}

test('DB_JOURNAL_MODE=DELETE startet das Portal und lässt WAL aus', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-journal-'));
  const port = 4122;
  const env = startEnv(dir, { PORT: String(port), DB_JOURNAL_MODE: 'DELETE' });
  const srv = spawn(process.execPath, ['src/server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => { srv.kill('SIGKILL'); fs.rmSync(dir, { recursive: true, force: true }); });
  assert.equal((await waitHealth(port)).status, 200);
  srv.kill('SIGTERM');
  await new Promise((r) => srv.once('exit', r));
  const db = new Database(env.DB_PATH, { readonly: true });
  assert.equal(String(db.pragma('journal_mode', { simple: true })).toLowerCase(), 'delete');
  db.close();
  assert.equal(fs.existsSync(`${env.DB_PATH}-wal`), false);
});

test('ohne DB_JOURNAL_MODE bleibt WAL', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-journal-wal-'));
  const port = 4123;
  const env = startEnv(dir, { PORT: String(port) });
  const srv = spawn(process.execPath, ['src/server.js'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  t.after(() => { srv.kill('SIGKILL'); fs.rmSync(dir, { recursive: true, force: true }); });
  assert.equal((await waitHealth(port)).status, 200);
  srv.kill('SIGTERM');
  await new Promise((r) => srv.once('exit', r));
  const db = new Database(env.DB_PATH, { readonly: true });
  assert.equal(String(db.pragma('journal_mode', { simple: true })).toLowerCase(), 'wal');
  db.close();
});

test('ungültiges DB_JOURNAL_MODE bricht den Start ab', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-journal-bad-'));
  const env = startEnv(dir, { PORT: '4124', DB_JOURNAL_MODE: 'WAL; DROP TABLE users' });
  const r = spawnSync(process.execPath, ['src/server.js'], { env, encoding: 'utf8', timeout: 10000 });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /DB_JOURNAL_MODE/);
});
