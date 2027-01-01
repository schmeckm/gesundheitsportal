// Neu starten, um vorbereitete Daten einzusetzen oder alles zu löschen. Beides geschieht in boot.js, bevor die Datenbank offen ist.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, KEY_FILE } from './keys.js';

const WIPE = path.join(DATA_DIR, 'alles-loeschen');
export const requestWipe = () => fs.writeFileSync(WIPE, '');

// Nur eigene Dateien, falls im selben Ordner noch anderes liegt. Ein Backup an einem anderen Ort bleibt.
export function wipeIfRequested() {
  if (!fs.existsSync(WIPE)) return false;
  const db = process.env.DB_PATH || './data/health.db';
  const own = [db, `${db}-wal`, `${db}-shm`, process.env.SCAN_DIR || './data/scans',
    ...fs.readdirSync(DATA_DIR).filter((n) => [KEY_FILE, 'first-start.txt', 'backup-status.json', 'vor-update', 'wiederherstellung', 'backup-download', 'backup-upload', 'import-tmp'].includes(n) || n.startsWith('vor-wiederherstellung-')).map((n) => path.join(DATA_DIR, n))];
  for (const f of own) fs.rmSync(f, { recursive: true, force: true });
  fs.rmSync(WIPE);
  return true;
}

// Im Container startet Docker oder der Anbieter neu. Dafür braucht es einen Fehlercode, bei 0 bleiben manche stehen.
// Ohne Container bleibt der Prozess aus, das Portal muss dann von Hand gestartet werden. Liefert, ob es von selbst wiederkommt.
let stop = null;
export const onRestart = (fn) => { stop = fn; };
export function restart() {
  setTimeout(() => stop?.(75), 300);
  return !!process.env.PORTAL_USER;
}
