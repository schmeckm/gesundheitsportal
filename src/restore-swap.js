// Tauscht die Daten gegen einen geprüften Stand aus einem Backup. Nach einem Abbruch mittendrin macht der nächste Aufruf weiter.
// Der neue Stand liegt in DATA_DIR/wiederherstellung: health.db, scans/, portal-key.json (wenn nötig) und zuletzt bereit.json.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, KEY_FILE } from './keys.js';

const DB_PATH = process.env.DB_PATH || './data/health.db';
const SCAN_DIR = process.env.SCAN_DIR || './data/scans';
export const STAGE = path.join(DATA_DIR, 'wiederherstellung');
const READY = path.join(STAGE, 'bereit.json');

const NO_KEY = 'ohne-schluessel'; // im Backup gilt APP_ENCRYPTION_KEY, eine bisherige Schlüsseldatei muss weg

// keyFile: Inhalt für portal-key.json oder null
export function markReady(keyFile) {
  fs.writeFileSync(path.join(STAGE, keyFile ? KEY_FILE : NO_KEY), keyFile || '', { mode: 0o600 });
  const old = `vor-wiederherstellung-${new Date().toISOString().slice(0, 19).replace(/:/g, '')}`;
  fs.writeFileSync(`${READY}.neu`, JSON.stringify({ old }));
  fs.renameSync(`${READY}.neu`, READY);
}

// Liefert den Namen des Ordners mit den bisherigen Daten, null wenn nichts anstand
export function swapIn() {
  if (!fs.existsSync(READY)) return null;
  const { old } = JSON.parse(fs.readFileSync(READY, 'utf8'));
  const keep = path.join(DATA_DIR, old);
  fs.mkdirSync(keep, { recursive: true, mode: 0o700 });
  // Bisherige Daten nicht löschen, sondern beiseitelegen
  const aside = (live, name) => {
    if (fs.existsSync(live) && !fs.existsSync(path.join(keep, name))) fs.renameSync(live, path.join(keep, name));
  };
  const take = (name, live) => {
    const from = path.join(STAGE, name);
    if (!fs.existsSync(from)) return; // schon ersetzt
    aside(live, name);
    fs.renameSync(from, live);
  };
  const key = path.join(DATA_DIR, KEY_FILE);
  take(KEY_FILE, key);
  if (fs.existsSync(path.join(STAGE, NO_KEY))) {
    aside(key, KEY_FILE);
    fs.rmSync(path.join(STAGE, NO_KEY));
  }
  take('scans', SCAN_DIR);
  if (fs.existsSync(path.join(STAGE, 'health.db'))) for (const s of ['-wal', '-shm']) aside(DB_PATH + s, `health.db${s}`);
  take('health.db', DB_PATH);
  fs.rmSync(STAGE, { recursive: true, force: true });
  return old;
}
