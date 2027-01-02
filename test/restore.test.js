import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './test-key.mjs';
import { zipStore } from '../src/zip.js';
import { openDatabase, isPlainSqlite } from '../src/sqlite.js';

test('Browser-Backup prüft Datenbank, ZIP und Scans vor dem Austausch', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heimakte-restore-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const live = process.env.DB_PATH = path.join(dir, 'health.db');
  const scans = process.env.SCAN_DIR = path.join(dir, 'scans');
  const { encrypt, decrypt } = await import('../src/crypto.js');
  const { stageBackup, applyPendingRestore } = await import('../src/backup-http.js');
  const { snapshot, installBackup } = await import('../src/backup.js');
  const db = openDatabase(live);
  db.exec("CREATE TABLE persons(id INTEGER); CREATE TABLE measurements(id INTEGER); CREATE TABLE documents(stored_path TEXT); INSERT INTO documents VALUES ('scans/1.enc')");
  fs.mkdirSync(scans);
  const scan = path.join(scans, '1.enc');
  fs.writeFileSync(scan, encrypt(Buffer.from('eins')));
  const target = path.join(dir, 'snapshot');
  await snapshot(target);
  db.exec('INSERT INTO measurements VALUES (2)');
  db.close();
  const saved = path.join(target, 'health.db');
  assert.equal(isPlainSqlite(saved), false);
  const data = { name: 'health.db', data: fs.readFileSync(saved) };
  const image = { name: 'scans/1.enc', data: fs.readFileSync(scan) };
  fs.renameSync(scan, path.join(scans, '2.enc'));
  const zip = zipStore([data, image]);
  const future = openDatabase(saved);
  future.pragma('user_version = 99999');
  future.close();
  const newer = zipStore([{ ...data, data: fs.readFileSync(saved) }, image]);
  assert.throws(() => stageBackup(newer), /neuere Version/);
  for (const bad of [zipStore([data]), zipStore([data, { ...image, data: 'defekt' }]), zipStore([data, image, image]), zip.subarray(0, -1)]) {
    assert.throws(() => stageBackup(bad));
    assert.equal(fs.existsSync(path.join(dir, 'restore-pending')), false);
  }
  // Ein Fehler beim letzten Umbenennen muss auch die bisherigen Scans zurückholen.
  const broken = path.join(dir, 'broken');
  fs.mkdirSync(path.join(broken, 'scans'), { recursive: true });
  assert.throws(() => installBackup(broken), /unverändert/);
  assert.ok(fs.existsSync(path.join(scans, '2.enc')));
  stageBackup(zip);
  assert.throws(() => stageBackup(zip), /wartet/);
  const pending = path.join(dir, 'restore-pending', 'scans', '1.enc');
  fs.writeFileSync(pending, 'kaputt');
  assert.throws(() => applyPendingRestore(), /entschlüsseln/);
  fs.writeFileSync(pending, image.data);
  applyPendingRestore();
  assert.equal(decrypt(fs.readFileSync(scan)).toString(), 'eins');
  const count = (file) => {
    const handle = openDatabase(file, { readonly: true });
    try { return handle.prepare('SELECT COUNT(*) FROM measurements').pluck().get(); }
    finally { handle.close(); }
  };
  assert.equal(count(live), 0);
  const old = fs.readdirSync(dir).find(n => n.startsWith('vor-wiederherstellung-') && fs.existsSync(path.join(dir, n, 'health.db')));
  assert.equal(count(path.join(dir, old, 'health.db')), 1);
  assert.ok(fs.existsSync(path.join(dir, old, 'scans', '2.enc')));
});