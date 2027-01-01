// Stand des automatischen Backups. Der Backup-Dienst schreibt ihn, das Portal liest ihn für die Erinnerungen.
import fs from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.dirname(process.env.DB_PATH || './data/health.db');
const FILE = path.join(DATA_DIR, 'backup-status.json');
const DAY = 24 * 60 * 60 * 1000;
const WARN_DAYS = 3;

export function readStatus() {
  try {
    return JSON.parse(fs.readFileSync(FILE, 'utf8')) || {};
  } catch {
    return {};
  }
}

export function writeStatus(status) {
  fs.writeFileSync(`${FILE}.neu`, JSON.stringify(status));
  fs.renameSync(`${FILE}.neu`, FILE);
}

// Text für die Erinnerungen im Portal, null wenn alles in Ordnung ist
// downloaded: Zeitpunkt des letzten Backups, das jemand im Portal heruntergeladen hat
const DOWNLOAD_DAYS = 30;
export function backupReminder(status = readStatus(), now = Date.now(), downloaded = null) {
  if (status.error) return `Backup fehlgeschlagen: ${status.error}`;
  if (!status.lastSuccess && downloaded) {
    const age = Math.floor((now - downloaded) / DAY);
    return age >= DOWNLOAD_DAYS ? `Dein letztes Backup ist ${age} Tage alt. Lade unter «System und Backup» ein neues herunter.` : null;
  }
  if (!status.lastSuccess) return 'Das automatische Backup ist noch nicht eingerichtet oder noch nie gelaufen.';
  const days = Math.floor((now - status.lastSuccess) / DAY);
  return days >= WARN_DAYS ? `Letztes Backup vor ${days} Tagen. Läuft der Backup-Dienst?` : null;
}
