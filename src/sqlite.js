// SQLite mit SQLCipher. Der Schlüssel ist derselbe APP_ENCRYPTION_KEY wie für die Scans.
// Eine noch unverschlüsselte Datei wird beim Öffnen umgeschrieben. Vorher liegt eine Kopie daneben.
import Database from 'better-sqlite3-multiple-ciphers';
import fs from 'node:fs';

const PLAIN = 'SQLite format 3';

export function cipherKey(raw = process.env.APP_ENCRYPTION_KEY) {
  const buf = Buffer.from(raw || '', 'base64');
  if (buf.length !== 32) throw new Error('APP_ENCRYPTION_KEY fehlt oder ist kein 32-Byte-Base64-Wert');
  return buf.toString('hex');
}

export function applyKey(db, key = cipherKey()) {
  db.pragma("cipher='sqlcipher'");
  db.pragma(`key="x'${key}'"`);
  db.prepare('SELECT count(*) FROM sqlite_master').get();
  return db;
}

export function isPlainSqlite(file) {
  if (!file || file === ':memory:' || !fs.existsSync(file) || fs.statSync(file).size < 16) return false;
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(16);
  fs.readSync(fd, buf, 0, 16, 0);
  fs.closeSync(fd);
  return buf.toString('utf8').startsWith(PLAIN);
}

export function encryptPlainDatabase(file, key = cipherKey()) {
  if (!isPlainSqlite(file)) return false;
  const copy = `${file}.vor-schluessel`;
  fs.copyFileSync(file, copy);
  const db = new Database(file);
  try {
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.pragma('journal_mode = DELETE');
    db.pragma("cipher='sqlcipher'");
    db.pragma(`rekey="x'${key}'"`);
  } catch (err) {
    db.close();
    fs.copyFileSync(copy, file);
    throw err;
  }
  db.close();
  if (isPlainSqlite(file)) {
    fs.copyFileSync(copy, file);
    throw new Error('Die Datenbank liess sich nicht verschlüsseln. Die bisherige Datei bleibt unverändert.');
  }
  fs.rmSync(copy, { force: true });
  for (const extra of ['-wal', '-shm']) fs.rmSync(file + extra, { force: true });
  return true;
}

export function openDatabase(file, options = {}) {
  const { key, ...opts } = options;
  const secret = cipherKey(key);
  if (!opts.readonly && file !== ':memory:' && isPlainSqlite(file)) encryptPlainDatabase(file, secret);
  const db = new Database(file, opts);
  if (fs.existsSync(file) && !isPlainSqlite(file)) {
    try { return applyKey(db, secret); }
    catch (err) { db.close(); throw err; }
  }
  return db;
}

// Start: unverschlüsselt öffnen, damit Umbau und Abbruch die alte Datei lassen. Danach verschlüsseln.
export function openForStartup(file) {
  if (!fs.existsSync(file) || isPlainSqlite(file)) return new Database(file);
  return openDatabase(file);
}

export default openDatabase;
