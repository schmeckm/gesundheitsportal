import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { SCHEMA_VERSION } from '../src/migrations.js';

const PORT = 4111;
const URL_ = `http://127.0.0.1:${PORT}`;

// Alle Werte sind erfunden
test('Betrieb: bereit, sauber anhalten, Kopie vor dem Umbau, keine neuere Datenbank', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-betrieb-'));
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 'health.db'), SCAN_DIR: path.join(dir, 'scans'), PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), LOG_FORMAT: 'json' };
  let srv;
  let out = '';
  t.after(() => { srv?.kill('SIGKILL'); fs.rmSync(dir, { recursive: true, force: true }); });
  const up = async () => {
    srv = spawn(process.execPath, ['src/server.js'], { env });
    for (const s of [srv.stdout, srv.stderr]) s.on('data', (d) => { out += d; });
    for (let i = 0; i < 50; i++) { try { await fetch(`${URL_}/healthz`); return; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  };
  const down = () => new Promise((r) => { srv.once('exit', (code) => r(code)); srv.kill('SIGTERM'); });

  await up();
  assert.equal((await fetch(`${URL_}/readyz`)).status, 200);
  for (const line of out.trim().split('\n')) assert.ok(JSON.parse(line).message);
  const started = Date.now();
  assert.equal(await down(), 0);
  assert.ok(Date.now() - started < 5000);
  assert.ok(!fs.existsSync(`${env.DB_PATH}-wal`), 'Datenbank sauber geschlossen');
  assert.ok(!fs.existsSync(path.join(dir, 'vor-update')), 'neue Datenbank braucht keine Kopie');

  // Datenbank aus der Zeit vor den Nummern: Kopie, dann Umbau. Höchstens zwei Kopien bleiben.
  const db = new Database(env.DB_PATH);
  assert.equal(db.pragma('user_version', { simple: true }), SCHEMA_VERSION);
  db.prepare("INSERT INTO measurements (measured_on, parameter, value, person_id) VALUES ('2020-01-01', 'Testwert', 7, 1)").run();
  db.exec(`DROP TABLE import_runs; DROP TABLE import_devices; DROP TABLE workouts;
    ALTER TABLE measurements DROP COLUMN device; ALTER TABLE measurements DROP COLUMN raw_value; ALTER TABLE setup DROP COLUMN step; ALTER TABLE setup DROP COLUMN reset_hash; ALTER TABLE portal_settings DROP COLUMN backup_at;
    ALTER TABLE sessions DROP COLUMN created_at; ALTER TABLE sessions DROP COLUMN seen_at; ALTER TABLE sessions DROP COLUMN label`);
  db.pragma('user_version = 0');
  db.close();
  fs.mkdirSync(path.join(dir, 'vor-update'));
  for (const n of ['20200101T000000', '20200102T000000']) fs.writeFileSync(path.join(dir, 'vor-update', `health-0-${n}.db`), '');
  await up();
  await down();
  const copies = fs.readdirSync(path.join(dir, 'vor-update')).sort();
  assert.equal(copies.length, 2);
  assert.ok(!copies.includes('health-0-20200101T000000.db'));
  const copy = new Database(path.join(dir, 'vor-update', copies.at(-1)), { readonly: true });
  assert.equal(copy.prepare("SELECT value FROM measurements WHERE parameter = 'Testwert'").get().value, 7);
  copy.close();

  // Zurück auf ein älteres Portal: klare Meldung, nichts wird angefasst
  const newer = new Database(env.DB_PATH);
  newer.pragma(`user_version = ${SCHEMA_VERSION + 1}`);
  newer.close();
  const r = spawnSync(process.execPath, ['src/server.js'], { env, encoding: 'utf8', timeout: 10000 });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /neueren Version/);
});
