// Betriebsdaten ohne Akteninhalte, Dateipfade oder Zugangsdaten.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './backup-status.js';
import { isPlainSqlite } from './sqlite.js';
import { SCHEMA_VERSION } from './migrations.js';
import { version } from './version.js';

function probe(fn, fallback = null) {
  try { return fn(); } catch { return fallback; }
}

export function readiness(db, scans) {
  const readable = probe(() => db.prepare('SELECT COUNT(*) FROM users').get() !== undefined, false);
  const writable = probe(() => { fs.accessSync(scans, fs.constants.W_OK); return true; }, false);
  return { readable, writable, ready: readable && writable };
}

function storage(dir) {
  return probe(() => {
    const { bsize, bavail, blocks } = fs.statfsSync(dir);
    if (!blocks || !bsize) return null;
    return { available: bavail * bsize, total: blocks * bsize };
  });
}

export function operations(db) {
  const scans = process.env.SCAN_DIR || './data/scans';
  const file = process.env.DB_PATH || './data/health.db';
  const bytes = probe(() => fs.statSync(file).size);
  return {
    ...readiness(db, scans),
    version,
    checked: Date.now(),
    uptimeSeconds: Math.floor(process.uptime()),
    databaseBytes: bytes,
    schema: probe(() => db.pragma('user_version', { simple: true })),
    expectedSchema: SCHEMA_VERSION,
    journal: probe(() => db.pragma('journal_mode', { simple: true })),
    encrypted: bytes >= 16 ? probe(() => !isPlainSqlite(file)) : null,
    disk: storage(DATA_DIR),
    scanDisk: probe(() => fs.statSync(scans).dev !== fs.statSync(DATA_DIR).dev) ? storage(scans) : null,
    restorePending: fs.existsSync(path.join(DATA_DIR, 'restore-pending')),
  };
}
