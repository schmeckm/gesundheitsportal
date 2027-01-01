// Schlüssel für Scans, Bilder und Zugangsdaten (32 Byte).
// Normalfall: APP_ENCRYPTION_KEY aus den Einstellungen. Zusätzlich kann portal-key.json im Datenverzeichnis liegen:
// - nach der Einrichtung ohne APP_ENCRYPTION_KEY (dort erzeugt, im Klartext, geschützt nur durch die Rechte der Datei)
// - nach dem Zurückholen eines Backups aus einer anderen Installation (dann mit APP_ENCRYPTION_KEY verschlossen)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.dirname(process.env.DB_PATH || './data/health.db');
export const KEY_FILE = 'portal-key.json';
const FILE = path.join(DATA_DIR, KEY_FILE);

export const envKey = () => {
  const k = Buffer.from(process.env.APP_ENCRYPTION_KEY || '', 'base64');
  return k.length === 32 ? k : null;
};

// Format: IV (12 Byte) | Auth-Tag (16 Byte) | Chiffrat
export function seal(key, buf) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]);
}
export function open(key, data) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(0, 12), { authTagLength: 16 });
  d.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([d.update(data.subarray(28)), d.final()]);
}

// Inhalt der Datei für einen Schlüssel, null wenn APP_ENCRYPTION_KEY allein genügt
export function keyFileFor(key) {
  const env = envKey();
  if (env?.equals(key)) return null;
  return JSON.stringify(env ? { v: 1, sealed: seal(env, key).toString('base64') } : { v: 1, key: key.toString('base64') });
}

// Schlüssel aus dem Text einer Schlüsseldatei. Wirft, wenn er sich nicht öffnen lässt.
export function keyFromFile(text) {
  const d = JSON.parse(text);
  const key = d.key ? Buffer.from(d.key, 'base64') : open(envKey(), Buffer.from(d.sealed, 'base64'));
  if (key.length !== 32) throw new Error('Schlüssel ungültig');
  return key;
}

let cached = null;
// Der Backup-Dienst läuft dauernd, während das Portal die Datei anlegt oder ersetzt. Deshalb bei jedem Zugriff nachsehen.
export function currentKey() {
  let mtime = 0;
  try { mtime = fs.statSync(FILE).mtimeMs; } catch { /* keine Datei */ }
  if (cached?.mtime === mtime) return cached.key;
  let key = null;
  try { key = mtime ? keyFromFile(fs.readFileSync(FILE, 'utf8')) : envKey(); } catch { /* keyProblem nennt den Grund */ }
  cached = { mtime, key };
  return key;
}

export function writeKeyFile(text, file = FILE) {
  fs.writeFileSync(`${file}.neu`, text, { mode: 0o600 });
  fs.renameSync(`${file}.neu`, file);
}

// fresh: noch kein Konto, also auch nichts Verschlüsseltes. Nur dann darf ein neuer Schlüssel entstehen.
export function keyProblem(fresh) {
  const given = (process.env.APP_ENCRYPTION_KEY || '').trim();
  if (given && !envKey()) return 'APP_ENCRYPTION_KEY ist ungültig. Neu erzeugen mit: openssl rand -base64 32';
  if (fs.existsSync(FILE)) {
    const key = currentKey();
    if (!key) return 'APP_ENCRYPTION_KEY fehlt oder ist nicht der, mit dem dieses Portal zuletzt lief.';
    // Wurde APP_ENCRYPTION_KEY nachträglich gesetzt, die Datei damit verschliessen
    if (envKey() && JSON.parse(fs.readFileSync(FILE, 'utf8')).key) {
      const text = keyFileFor(key);
      if (text) writeKeyFile(text); else fs.rmSync(FILE);
    }
    return null;
  }
  if (given) return null;
  if (!fresh) return 'APP_ENCRYPTION_KEY fehlt. Ohne den bisherigen Schlüssel sind die Scans nicht lesbar.';
  writeKeyFile(keyFileFor(crypto.randomBytes(32)));
  return null;
}
