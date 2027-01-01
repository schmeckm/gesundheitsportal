// Backup zum Herunterladen und Zurückholen im Browser. Eine Datei mit allem: Datenbank, Scans und Schlüssel, verschlüsselt mit einem eigenen Passwort.
// Aufbau: Kennung | Salz (16) | Vorsatz (7) | Blöcke. Jeder Block ist AES-256-GCM über höchstens 1 MB, Nonce = Vorsatz | Nummer (4) | letzter (1).
// So lässt sich auch eine grosse Datei mit wenig Arbeitsspeicher verarbeiten, und Kürzen, Vertauschen oder Ändern fällt auf.
// Inhalt (gzip): je Teil Länge (4) | JSON { name, size } | Daten. Der erste Teil ist manifest.json.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import Database from 'better-sqlite3';
import { snapshot } from './backup.js';
import { currentKey, DATA_DIR, keyFileFor, open } from './keys.js';
import { markReady, STAGE } from './restore-swap.js';
import { SCHEMA_VERSION } from './migrations.js';

const MAGIC = Buffer.from('GESUNDHEITSPORTAL-BACKUP 1\n');
const BLOCK = 1024 * 1024;
const TAG = 16;
export const MIN_PASSPHRASE = 12;
export class PortalBackupError extends Error {}

const TMP = path.join(DATA_DIR, 'backup-download');
export const UPLOAD = path.join(DATA_DIR, 'backup-upload');
const scanDir = () => process.env.SCAN_DIR || './data/scans';

// Rund 64 MB Arbeitsspeicher und spürbar Zeit je Versuch, das bremst Raten
const scrypt = promisify(crypto.scrypt);
const deriveKey = (passphrase, salt) => scrypt(passphrase.normalize('NFC'), salt, 32, { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
function nonce(prefix, n, last) {
  const b = Buffer.alloc(12);
  prefix.copy(b);
  b.writeUInt32BE(n, 7);
  b[11] = last ? 1 : 0;
  return b;
}

// Sammelt zu festen Blöcken. Der letzte Block trägt ein Kennzeichen, erst am Ende ist klar, welcher es ist.
function blocks(size, handle) {
  let list = [];
  let have = 0;
  let n = 0;
  return new Transform({
    transform(chunk, enc, cb) {
      try {
        list.push(chunk);
        have += chunk.length;
        if (have > size) {
          let all = Buffer.concat(list);
          while (all.length > size) { this.push(handle(all.subarray(0, size), n++, false)); all = all.subarray(size); }
          list = [all];
          have = all.length;
        }
        cb();
      } catch (err) { cb(err); }
    },
    flush(cb) {
      try { this.push(handle(Buffer.concat(list), n, true)); cb(); } catch (err) { cb(err); }
    },
  });
}

async function* parts(dir, manifest) {
  const head = (name, size) => {
    const json = Buffer.from(JSON.stringify({ name, size }));
    const len = Buffer.alloc(4);
    len.writeUInt32BE(json.length);
    return Buffer.concat([len, json]);
  };
  const text = Buffer.from(JSON.stringify(manifest));
  yield Buffer.concat([head('manifest.json', text.length), text]);
  for (const name of ['health.db', ...fs.readdirSync(path.join(dir, 'scans')).map((f) => `scans/${f}`)]) {
    const file = path.join(dir, name);
    yield head(name, fs.statSync(file).size);
    yield* fs.createReadStream(file, { highWaterMark: 256 * 1024 });
  }
}

let busy = false;
// Es läuft immer nur ein Vorgang, sonst kämen sich die Ordner und der Arbeitsspeicher in die Quere
export async function alone(fn) {
  if (busy) throw new PortalBackupError('Es läuft bereits ein Backup oder eine Wiederherstellung. Bitte kurz warten.');
  busy = true;
  try { return await fn(); } finally { busy = false; }
}

// Schreibt das Backup nach out. onReady: kurz bevor die ersten Daten kommen, bis dahin ist noch eine Fehlermeldung möglich.
export async function writeBackup(out, passphrase, version, onReady) {
  fs.rmSync(TMP, { recursive: true, force: true });
  try {
    try {
      await snapshot(TMP);
    } catch (err) {
      console.error('Backup:', err.code || err.message);
      throw new PortalBackupError(err.code === 'ENOSPC' ? 'Für das Backup ist zu wenig Speicherplatz frei.' : 'Das Backup konnte nicht erstellt werden.');
    }
    const salt = crypto.randomBytes(16);
    const prefix = crypto.randomBytes(7);
    const key = await deriveKey(passphrase, salt);
    const manifest = { portal: version, schema: SCHEMA_VERSION, created: new Date().toISOString(), key: currentKey().toString('base64') };
    onReady?.();
    out.write(Buffer.concat([MAGIC, salt, prefix]));
    await pipeline(Readable.from(parts(TMP, manifest)), zlib.createGzip({ level: 6 }), blocks(BLOCK, (buf, n, last) => {
      const c = crypto.createCipheriv('aes-256-gcm', key, nonce(prefix, n, last));
      return Buffer.concat([c.update(buf), c.final(), c.getAuthTag()]);
    }), out);
  } finally {
    fs.rmSync(TMP, { recursive: true, force: true });
  }
}

const free = () => { const d = fs.statfsSync(DATA_DIR); return d.bavail * d.bsize; };
const NO_SPACE = 'Zu wenig Speicherplatz, um das Backup zurückzuholen. Es wurde nichts verändert.';

// Liest Teil für Teil aus dem entschlüsselten Strom in den Ordner STAGE
async function unpack(stream) {
  let buf = Buffer.alloc(0);
  let out = null; // { fd, left } oder { text, left }
  let manifest = null;
  const seen = new Set();
  const close = () => { if (out?.fd != null) fs.closeSync(out.fd); out = null; };
  try {
    for await (const chunk of stream) {
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      for (;;) {
        if (out) {
          const take = buf.subarray(0, out.left);
          if (out.fd != null) fs.writeSync(out.fd, take); else out.text.push(Buffer.from(take));
          out.left -= take.length;
          buf = buf.subarray(take.length);
          if (out.left) break;
          if (out.text) {
            manifest = JSON.parse(Buffer.concat(out.text));
            if (manifest.schema > SCHEMA_VERSION) throw new PortalBackupError('Dieses Backup stammt von einer neueren Version des Portals. Bitte zuerst das Portal aktualisieren.');
          }
          close();
        }
        if (buf.length < 4) break;
        const len = buf.readUInt32BE(0);
        if (len > 1000) throw new Error('Kopf');
        if (buf.length < 4 + len) break;
        const { name, size } = JSON.parse(buf.subarray(4, 4 + len));
        buf = buf.subarray(4 + len);
        const first = !seen.size;
        if (seen.has(name) || !Number.isSafeInteger(size) || size < 0 || first !== (name === 'manifest.json') || !/^(manifest\.json|health\.db|scans\/[\w-]+\.enc)$/.test(name)) throw new Error('Teil');
        seen.add(name);
        if (first) {
          if (size > 10000) throw new Error('Manifest');
          out = { text: [], left: size };
        } else {
          if (free() < size + 20 * 1024 * 1024) throw new PortalBackupError(NO_SPACE);
          out = { fd: fs.openSync(path.join(STAGE, name), 'wx', 0o600), left: size };
        }
      }
    }
    if (out || buf.length || !seen.has('health.db')) throw new Error('unvollständig');
    return manifest;
  } finally {
    close();
  }
}

// Prüft ein Backup vollständig und legt es bereit. Eingesetzt wird es beim nächsten Start (restore-swap.js).
export async function stageBackup(file, passphrase) {
  const fd = await fs.promises.open(file);
  const head = Buffer.alloc(MAGIC.length + 23);
  const { bytesRead } = await fd.read(head, 0, head.length, 0);
  await fd.close();
  if (bytesRead < head.length || !head.subarray(0, MAGIC.length).equals(MAGIC)) throw new PortalBackupError('Das ist kein Backup dieses Portals.');
  const key = await deriveKey(passphrase, head.subarray(MAGIC.length, MAGIC.length + 16));
  const prefix = head.subarray(MAGIC.length + 16);

  fs.rmSync(STAGE, { recursive: true, force: true });
  fs.mkdirSync(path.join(STAGE, 'scans'), { recursive: true, mode: 0o700 });
  let ok = false;
  try {
    if (fs.existsSync(scanDir()) && fs.statSync(scanDir()).dev !== fs.statSync(STAGE).dev) throw new PortalBackupError('Scans und Datenbank liegen auf verschiedenen Laufwerken. So lässt sich das Backup nicht im Browser zurückholen.');
    let good = 0;
    let manifest;
    try {
      const plain = zlib.createGunzip();
      const reading = unpack(plain);
      const feeding = pipeline(fs.createReadStream(file, { start: head.length, highWaterMark: 256 * 1024 }), blocks(BLOCK + TAG, (buf, n, last) => {
        if (buf.length < TAG) throw new Error('gekürzt');
        const d = crypto.createDecipheriv('aes-256-gcm', key, nonce(prefix, n, last), { authTagLength: TAG });
        d.setAuthTag(buf.subarray(buf.length - TAG));
        const out = Buffer.concat([d.update(buf.subarray(0, buf.length - TAG)), d.final()]);
        good++;
        return out;
      }), plain);
      const [read, fed] = await Promise.allSettled([reading, feeding]);
      // Der Grund, der zuerst da war: Ein voller Datenträger bricht auch das Entschlüsseln ab
      if (read.reason instanceof PortalBackupError) throw read.reason;
      if (fed.status === 'rejected') throw fed.reason;
      if (read.status === 'rejected') throw read.reason;
      manifest = read.value;
    } catch (err) {
      if (err instanceof PortalBackupError) throw err;
      if (err.code === 'ENOSPC') throw new PortalBackupError(NO_SPACE);
      throw new PortalBackupError(good ? 'Das Backup ist beschädigt oder unvollständig. Bitte eine andere Datei nehmen.' : 'Das Passwort für dieses Backup stimmt nicht, oder die Datei ist beschädigt.');
    }
    const info = checkStage(Buffer.from(manifest.key, 'base64'), Date.parse(manifest.created));
    markReady(keyFileFor(Buffer.from(manifest.key, 'base64')));
    ok = true;
    return { created: manifest.created, portal: manifest.portal, ...info };
  } finally {
    if (!ok) fs.rmSync(STAGE, { recursive: true, force: true });
  }
}

function checkStage(key, created) {
  const db = new Database(path.join(STAGE, 'health.db'), { fileMustExist: true });
  try {
    if (db.pragma('integrity_check', { simple: true }) !== 'ok' || !db.prepare('SELECT 1 FROM users LIMIT 1').get()) throw new Error('Datenbank');
    let lost = 0;
    // Der Ordner kann in der neuen Installation anders heissen
    const move = db.prepare('UPDATE documents SET stored_path = ? WHERE id = ?');
    const docs = db.prepare("SELECT id, stored_path FROM documents WHERE stored_path != ''").all();
    db.transaction(() => {
      for (const d of docs) {
        const name = d.stored_path.split(/[\\/]/).at(-1);
        try { open(key, fs.readFileSync(path.join(STAGE, 'scans', name))); } catch { lost++; }
        move.run(path.join(scanDir(), name), d.id);
      }
      db.prepare('DELETE FROM sessions').run(); // alte Anmeldungen gelten nicht weiter
      // Diese Datei ist das letzte Backup, das weiss der Stand darin noch nicht. Ältere Stände haben die Spalte noch nicht.
      if (db.prepare("SELECT 1 FROM pragma_table_info('portal_settings') WHERE name = 'backup_at'").get()) db.prepare('UPDATE portal_settings SET backup_at = ? WHERE id = 1').run(created || null);
    })();
    return { scans: docs.length, lost };
  } catch {
    throw new PortalBackupError('Die Datenbank in diesem Backup ist nicht lesbar.');
  } finally {
    db.close();
  }
}
