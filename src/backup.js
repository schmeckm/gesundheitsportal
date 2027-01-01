// Automatisches Backup mit restic. Läuft als eigener Dienst neben dem Portal, das Portal muss dafür nicht anhalten.
//   node src/backup.js                    läuft dauernd und sichert, sobald ein Backup fällig ist
//   node src/backup.js jetzt              sofort sichern und das Backup prüfen
//   node src/backup.js pruefen            letztes Backup probeweise wiederherstellen und prüfen
//   node src/backup.js liste              vorhandene Backups anzeigen
//   node src/backup.js wiederherstellen   Daten aus dem Backup zurückholen (optional mit Kennung aus der Liste)
import Database from 'better-sqlite3';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import { lookup } from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { envKey, keyFromFile, KEY_FILE, open } from './keys.js';
import { markReady, STAGE, swapIn } from './restore-swap.js';
import { notify } from './notify.js';
import { DATA_DIR, readStatus, writeStatus } from './backup-status.js';

const HOUR = 60 * 60 * 1000;
const VERIFY_EVERY = 7 * 24 * HOUR;
const RETRY_AFTER = HOUR;
const POLL = 10 * 60 * 1000;

const DB_PATH = process.env.DB_PATH || './data/health.db';
const SCAN_DIR = process.env.SCAN_DIR || './data/scans';
const TMP = path.resolve(DATA_DIR, 'backup-tmp');
const REPO = process.env.RESTIC_REPOSITORY || '/backup';
const HOST = 'gesundheitsportal';
// Erkennt, ob das Ziel gewechselt wurde. Als Hash, weil die Adresse Zugangsdaten enthalten kann.
const TARGET = crypto.createHash('sha256').update(`${REPO}|${process.env.BACKUP_DIR || ''}`).digest('hex').slice(0, 16);

// Fehler mit einer Meldung, die so im Portal stehen darf
class BackupError extends Error {}

const log = (text) => console.log(`${new Date().toLocaleString('de-CH')} ${text}`);

let child = null;
function restic(args, { cwd, quiet } = {}) {
  return new Promise((resolve, reject) => {
    child = spawn('restic', ['--no-cache', ...args], {
      cwd,
      env: { ...process.env, RESTIC_REPOSITORY: REPO },
      stdio: ['ignore', quiet ? 'ignore' : 'inherit', 'pipe'],
    });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-4000); });
    child.on('error', (err) => reject(new BackupError(err.code === 'ENOENT' ? 'Das Programm restic fehlt.' : 'restic lässt sich nicht starten.')));
    child.on('close', (code) => {
      child = null;
      resolve({ code, stderr: stderr.trim() });
    });
  });
}

// Exit-Codes: 10 = Repository fehlt, 11 = gesperrt, 12 = falsches Passwort
async function run(args, failure, opts) {
  const { code, stderr } = await restic(args, opts);
  if (code === 0) return;
  if (stderr) console.error(stderr);
  if (code === 10) throw new BackupError('Am Backup-Ziel liegt noch kein Backup.');
  if (code === 11) throw new BackupError('Das Backup-Ziel ist noch gesperrt. Der nächste Versuch folgt automatisch.');
  if (code === 12) throw new BackupError('RESTIC_PASSWORD passt nicht zum vorhandenen Backup.');
  throw new BackupError(failure);
}

function needPassword() {
  if (!process.env.RESTIC_PASSWORD) throw new BackupError('RESTIC_PASSWORD fehlt in der .env.');
}

// Es darf immer nur ein Lauf arbeiten, auch über Container hinweg. Die Sperre verschwindet mit dem Prozess.
async function exclusive(fn) {
  const lock = new Database(path.join(DATA_DIR, 'backup-lock.db'), { timeout: 0 });
  try {
    try {
      lock.exec('BEGIN EXCLUSIVE');
    } catch (err) {
      if (err.code === 'SQLITE_BUSY') throw new BackupError('Es läuft bereits ein Backup oder eine Wiederherstellung.');
      throw err;
    }
    fs.rmSync(TMP, { recursive: true, force: true });
    try {
      return await fn();
    } finally {
      fs.rmSync(TMP, { recursive: true, force: true });
    }
  } finally {
    lock.close();
  }
}

function linkScans(target) {
  if (!fs.existsSync(SCAN_DIR)) return;
  for (const name of fs.readdirSync(SCAN_DIR)) {
    if (!name.endsWith('.enc') || fs.existsSync(path.join(target, name))) continue;
    try {
      fs.linkSync(path.join(SCAN_DIR, name), path.join(target, name));
    } catch (err) {
      if (err.code !== 'ENOENT') throw err; // gerade gelöscht
    }
  }
}

// Zusammengehörender Stand von Datenbank und Scans, während das Portal weiterläuft.
// Scans vor und nach der Datenbank verlinken: So fehlt keiner, der dazwischen hochgeladen oder gelöscht wird.
export async function snapshot(dir) {
  if (!fs.existsSync(DB_PATH)) throw new BackupError('Es gibt noch keine Datenbank. Bitte zuerst das Portal starten.');
  const scans = path.join(dir, 'scans');
  fs.mkdirSync(scans, { recursive: true, mode: 0o700 });
  linkScans(scans);
  const db = new Database(DB_PATH, { readonly: true });
  try {
    await db.backup(path.join(dir, 'health.db'), { progress: () => 0x7fffffff }); // alles in einem Schritt
  } finally {
    db.close();
  }
  linkScans(scans);
  // Gibt es nur, wenn APP_ENCRYPTION_KEY allein nicht genügt (keys.js)
  const keyFile = path.join(DATA_DIR, KEY_FILE);
  if (fs.existsSync(keyFile)) fs.copyFileSync(keyFile, path.join(dir, KEY_FILE));
  checkDatabase(path.join(dir, 'health.db'));
}

export function checkDatabase(file) {
  let db;
  try {
    db = new Database(file, { fileMustExist: true });
    if (db.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('integrity_check');
    return db.prepare("SELECT stored_path FROM documents WHERE stored_path != ''").all().map((d) => path.basename(d.stored_path));
  } catch (err) {
    console.error(err.message);
    throw new BackupError('Die Datenbank im Backup ist beschädigt oder fehlt.');
  } finally {
    db?.close();
  }
}

// Holt ein Backup in den Ordner dir und prüft Datenbank und Scans
async function restoreAndCheck(dir, id = 'latest', ignoreScans = false) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const filter = id === 'latest' ? ['--host', HOST] : [];
  await run(['restore', id, ...filter, '--target', dir, '--verify'], 'Das Backup lässt sich nicht lesen.', { quiet: true });

  const names = checkDatabase(path.join(dir, 'health.db'));
  const keyFile = path.join(dir, KEY_FILE);
  let key = null;
  try { key = fs.existsSync(keyFile) ? keyFromFile(fs.readFileSync(keyFile, 'utf8')) : envKey(); } catch { /* dann sind alle Scans unlesbar */ }
  let missing = 0;
  let unreadable = 0;
  for (const name of names) {
    const file = path.join(dir, 'scans', name);
    if (!fs.existsSync(file)) { missing++; continue; }
    try { open(key, fs.readFileSync(file)); } catch { unreadable++; }
  }
  const problem = [
    missing && `${missing} von ${names.length} Scans fehlen im Backup.`,
    unreadable && `${unreadable} von ${names.length} Scans lassen sich nicht entschlüsseln. Stimmt APP_ENCRYPTION_KEY?`,
  ].filter(Boolean).join(' ');
  if (problem && !ignoreScans) throw new BackupError(problem);
  log(problem || `Geprüft: Datenbank in Ordnung, ${names.length} Scans lesbar.`);
}

async function backup({ manual = false } = {}) {
  let status = readStatus();
  const save = (changes) => writeStatus(status = { ...status, ...changes });
  if (status.target !== TARGET) status = { target: TARGET };
  try {
    needPassword();
    await exclusive(async () => {
      const probe = await restic(['cat', 'config'], { quiet: true });
      if (probe.code === 10) {
        // Lag hier schon ein Backup, ist wohl das Laufwerk nicht verbunden. Dann nicht unbemerkt neu anfangen.
        if (status.lastSuccess && !manual) throw new BackupError('Am Ziel fehlt das bisherige Backup. Ist das Laufwerk verbunden?');
        await run(['init'], 'Das Backup-Ziel lässt sich nicht beschreiben.');
      } else if (probe.code !== 0) {
        await run(['cat', 'config'], 'Das Backup-Ziel ist nicht erreichbar.', { quiet: true });
      }
      // Entfernt nur verwaiste Sperren, zum Beispiel nach dem Ausschalten des Rechners mitten im Backup
      await run(['unlock'], 'Das Backup-Ziel ist nicht erreichbar.', { quiet: true });

      const dir = path.join(TMP, 'stand');
      await snapshot(dir);
      await run(['backup', '--host', HOST, '--quiet', 'health.db', 'scans', ...(fs.existsSync(path.join(dir, KEY_FILE)) ? [KEY_FILE] : [])], 'Das Backup konnte nicht geschrieben werden.', { cwd: dir });
      save({ lastSuccess: Date.now() });
      await run(['forget', '--host', HOST, '--group-by', 'host', '--keep-daily', '14', '--keep-weekly', '8', '--prune', '--quiet'], 'Alte Backups konnten nicht aufgeräumt werden.');
      log('Backup erstellt.');
      if (manual || !(Date.now() - status.lastVerified < VERIFY_EVERY)) {
        await restoreAndCheck(path.join(TMP, 'pruefung'));
        save({ lastVerified: Date.now() });
      }
    });
    save({ error: null });
  } catch (err) {
    const text = err instanceof BackupError ? err.message : 'Unerwarteter Fehler, Details stehen im Log des Backup-Dienstes.';
    if (!(err instanceof BackupError)) console.error(err);
    const isNew = status.error !== text;
    save({ error: text });
    if (isNew) await notify('Gesundheitsportal: Das Backup ist fehlgeschlagen. Bitte Portal öffnen.').catch(() => {});
    throw new BackupError(text);
  }
}

// Fällig, wenn das letzte gelungene Backup zu alt ist. Nach einem Fehler folgt der nächste Versuch nach einer Stunde.
export function isDue(status, { target, interval, lastAttempt = 0, now }) {
  if (now - lastAttempt < RETRY_AFTER && now >= lastAttempt) return false;
  if (status.target !== target || status.error || !status.lastSuccess) return true;
  return now - status.lastSuccess >= interval || status.lastSuccess > now;
}

async function schedule() {
  const raw = (process.env.BACKUP_INTERVAL_HOURS || '').trim();
  const hours = raw ? Number(raw) : 24;
  if (!(hours >= 1)) throw new BackupError('BACKUP_INTERVAL_HOURS muss eine Zahl ab 1 sein.');
  log(`Backup-Dienst läuft, Abstand ${hours} Stunden.`);
  let lastAttempt = 0;
  for (;;) {
    if (isDue(readStatus(), { target: TARGET, interval: hours * HOUR, lastAttempt, now: Date.now() })) {
      // Beim allerersten Start kurz warten, bis das Portal die Datenbank angelegt hat
      for (let i = 0; i < 30 && !fs.existsSync(DB_PATH); i++) await new Promise((r) => setTimeout(r, 1000));
      lastAttempt = Date.now();
      await backup().catch((err) => log(`Fehler: ${err.message}`));
    }
    await new Promise((r) => setTimeout(r, POLL));
  }
}

async function portalRuns() {
  const url = process.env.PORTAL_URL || `http://127.0.0.1:${process.env.PORT || 3000}`;
  try {
    // Ist der Container angehalten, kennt Docker den Namen nicht mehr. Die Suche danach kann länger dauern als das Zeitlimit unten.
    await lookup(new URL(url).hostname);
  } catch {
    return false;
  }
  try {
    await fetch(`${url}/healthz`, { signal: AbortSignal.timeout(3000) });
    return true;
  } catch (err) {
    return err.name === 'TimeoutError';
  }
}

async function restore(args) {
  needPassword();
  const force = args.includes('--trotzdem');
  const id = args.find((a) => !a.startsWith('-')) || 'latest';
  if (await portalRuns()) throw new BackupError('Das Portal läuft noch. Bitte zuerst anhalten: docker compose stop');
  await exclusive(async () => {
    const dir = path.join(TMP, 'zurueck');
    await restoreAndCheck(dir, id, force);
    fs.mkdirSync(path.join(dir, 'scans'), { recursive: true });

    const keyFile = path.join(dir, KEY_FILE);
    const key = fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8') : null;
    let old;
    try {
      fs.rmSync(STAGE, { recursive: true, force: true });
      fs.renameSync(dir, STAGE);
      markReady(key);
      old = swapIn();
    } catch (err) {
      console.error(err.message);
      throw new BackupError('Die Daten konnten nicht vollständig ersetzt werden. Den Befehl bitte nicht wiederholen: Das Portal macht beim nächsten Start dort weiter.');
    }
    log(`Wiederhergestellt. Der bisherige Stand liegt im Datenverzeichnis unter ${old}.`);
  });
}

const COMMANDS = {
  jetzt: () => backup({ manual: true }),
  pruefen: async () => { needPassword(); await exclusive(() => restoreAndCheck(path.join(TMP, 'pruefung'))); },
  liste: async () => { needPassword(); await run(['snapshots', '--host', HOST], 'Die Backups lassen sich nicht lesen.'); },
  wiederherstellen: restore,
};

if (process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { child?.kill('SIGINT'); process.exit(1); });
  const [name, ...args] = process.argv.slice(2);
  const command = name ? COMMANDS[name] : schedule;
  try {
    if (!command) throw new BackupError(`Unbekannter Befehl. Möglich sind: ${Object.keys(COMMANDS).join(', ')}`);
    await command(args);
  } catch (err) {
    console.error(err instanceof BackupError ? `Fehler: ${err.message}` : err);
    process.exitCode = 1;
  }
}
