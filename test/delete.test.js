import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const PORT = 3988;
const URL_ = `http://127.0.0.1:${PORT}`;

// Alle Werte sind erfunden
test('Befunde und Werte einzeln und gesammelt löschen', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-del-'));
  const scans = path.join(dir, 'scans');
  const env = { PATH: process.env.PATH, DB_PATH: path.join(dir, 't.db'), SCAN_DIR: scans, PORT: String(PORT), APP_USER: 'test', APP_PASSWORD: 'erstes-passwort', APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64') };
  const srv = spawn(process.execPath, ['--import', './test/agreed.mjs', 'src/server.js'], { env, stdio: 'ignore' });
  let db;
  t.after(() => { db?.close(); srv.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 300; i++) { try { await fetch(`${URL_}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }

  const call = (p, body, cookie) => fetch(URL_ + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
  const cookie = (await call('/api/login', { username: 'test', password: 'erstes-passwort' })).headers.get('set-cookie').split(';')[0];
  const del = async (what, ids) => (await call(`/api/${what}/delete`, { ids }, cookie)).json();

  db = new Database(env.DB_PATH);
  const count = (sql) => db.prepare(`SELECT COUNT(*) AS n FROM ${sql}`).get().n;
  const scan = (id) => path.join(scans, `${id}.enc`);
  for (let id = 1; id <= 4; id++) {
    fs.writeFileSync(scan(id), 'x');
    db.prepare("INSERT INTO documents (id, filename, mime, stored_path, doc_date, status, person_id) VALUES (?, 'test.pdf', 'application/pdf', ?, '2020-01-01', 'done', 1)").run(id, scan(id));
    for (const p of ['Testwert A', 'Testwert B']) db.prepare("INSERT INTO measurements (document_id, measured_on, parameter, value, person_id) VALUES (?, '2020-01-01', ?, 1, 1)").run(id, p);
  }
  const manual = db.prepare("INSERT INTO measurements (measured_on, parameter, value, source, person_id) VALUES ('2020-01-01', 'Testwert A', 1, 'manuell', 1)").run().lastInsertRowid;

  // Ohne Anmeldung und mit ungültiger Auswahl passiert nichts
  assert.equal((await call('/api/documents/delete', { ids: [1] })).status, 401);
  for (const ids of [undefined, [], ['1'], [1.5], 'alle']) assert.equal((await call('/api/documents/delete', { ids }, cookie)).status, 400);
  assert.equal(count('documents'), 4);

  // Einzelner Wert: Befund und Scan bleiben. Von Hand eingetragene Werte gehören zu keinem Befund.
  assert.deepEqual(await del('values', [1, Number(manual)]), { deleted: 1 });
  assert.equal(count('measurements WHERE document_id = 1'), 1);
  assert.ok(fs.existsSync(scan(1)));

  // Einzelner Befund, danach mehrere (doppelte und unbekannte IDs stören nicht)
  assert.deepEqual(await del('documents', [1]), { deleted: 1, values: 1, failed: 0 });
  assert.ok(!fs.existsSync(scan(1)));
  assert.deepEqual(await del('documents', [2, 2, 3, 999]), { deleted: 2, values: 4, failed: 0 });
  assert.deepEqual((await (await call('/api/documents', undefined, cookie)).json()).map((d) => [d.id, d.value_count]), [[4, 2]]);
  assert.equal(count('measurements'), 3);
  assert.equal(count("audit_log WHERE field = 'gelöscht'"), 4);

  // Lässt sich der Scan nicht entfernen, bleibt der Befund vollständig erhalten
  fs.rmSync(scan(4));
  fs.mkdirSync(scan(4));
  assert.deepEqual(await del('documents', [4]), { deleted: 0, values: 0, failed: 1 });
  assert.equal(count('measurements WHERE document_id = 4'), 2);
});
