import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './test-key.mjs';
import { openDatabase } from '../src/sqlite.js';

test('Betriebsstatus bei fehlendem Ordner, wartendem Restore und geschlossener DB', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'heimakte-ops-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  process.env.DB_PATH = path.join(dir, 'health.db');
  process.env.SCAN_DIR = path.join(dir, 'scans');
  const { operations } = await import('../src/operations.js');
  const db = openDatabase(process.env.DB_PATH);
  t.after(() => { if (db.open) db.close(); });
  db.exec('CREATE TABLE users(id INTEGER)');
  assert.equal(operations(db).ready, false);
  fs.mkdirSync(process.env.SCAN_DIR);
  const info = operations(db);
  assert.equal(info.ready, true);
  assert.equal(info.encrypted, true);
  assert.equal(info.schema, 0);
  assert.ok(info.expectedSchema > 0);
  fs.mkdirSync(path.join(dir, 'restore-pending'));
  assert.equal(operations(db).restorePending, true);
  db.close();
  assert.equal(operations(db).readable, false);
});