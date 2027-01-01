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
export function backupReminder(status = readStatus(), now = Date.now()) {
  if (status.error) return `Backup fehlgeschlagen: ${status.error}`;
  if (!status.lastSuccess) return 'Das automatische Backup ist noch nicht eingerichtet oder noch nie gelaufen.';
  const days = Math.floor((now - status.lastSuccess) / DAY);
  return days >= WARN_DAYS ? `Letztes Backup vor ${days} Tagen. Läuft der Backup-Dienst?` : null;
}

// Stand für Verwaltung und Einstellungen. Keine Pfade und keine Schlüssel.
export function backupView(status = readStatus()) {
  return {
    last: status.lastSuccess || null,
    verified: status.lastVerified || null,
    problem: backupReminder(status),
  };
}
