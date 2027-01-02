// Zustand des Portals mit Ampel und Suche nach einer neuen Version. Nur für Admins.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { db } from './db.js';
import { DATA_DIR, readStatus, backupReminder } from './backup-status.js';
import { version } from './version.js';

const DB_PATH = process.env.DB_PATH || './data/health.db';
const SCAN_DIR = process.env.SCAN_DIR || './data/scans';
const DAY = 24 * 60 * 60 * 1000;
const MB = 1024 * 1024;

function sizeOf(p) {
  try {
    const s = fs.statSync(p);
    return s.isDirectory() ? fs.readdirSync(p).reduce((n, f) => n + sizeOf(path.join(p, f)), 0) : s.size;
  } catch { return 0; }
}
const mb = (n) => (n >= 1024 * MB ? `${(n / 1024 / MB).toFixed(1)} GB` : `${n >= 10 * MB ? Math.round(n / MB) : (n / MB).toFixed(1)} MB`);
const ago = (at) => { const d = Math.floor((Date.now() - at) / DAY); return d < 1 ? 'heute' : d === 1 ? 'gestern' : `vor ${d} Tagen`; };

// Bereiche mit Ampel: gruen = in Ordnung, gelb = bei Gelegenheit, rot = jetzt handeln. Keine Inhalte aus Akten.
export function systemView() {
  const disk = fs.statfsSync(DATA_DIR);
  const free = disk.bavail * disk.bsize;
  const total = disk.blocks * disk.bsize;
  const data = sizeOf(DB_PATH) + sizeOf(`${DB_PATH}-wal`);
  const scans = sizeOf(SCAN_DIR);
  const kept = fs.readdirSync(DATA_DIR).filter((n) => n === 'vor-update' || n.startsWith('vor-wiederherstellung-')).reduce((n, f) => n + sizeOf(path.join(DATA_DIR, f)), 0);
  const count = (sql, ...a) => db.prepare(sql).get(...a).n;
  const devices = count('SELECT COUNT(*) AS n FROM main.import_devices');
  const lastSync = count('SELECT MAX(at) AS n FROM main.import_runs WHERE ok = 1');
  const lastRun = db.prepare('SELECT at, ok, error FROM main.import_runs ORDER BY id DESC LIMIT 1').get();
  const status = readStatus();
  const lastBackup = status.lastSuccess || null;
  const problem = backupReminder(status);

  const parts = [];
  const add = (id, name, level, text, todo = null) => parts.push({ id, name, level, text, todo });
  add('version', 'Version', 'gruen', `Version ${version}${process.env.PORTAL_STAND ? `, Stand ${process.env.PORTAL_STAND}` : ''}`);
  // Ein Backup braucht kurz noch einmal so viel Platz wie Datenbank und Scans
  const need = data + 50 * MB;
  add('speicher', 'Speicherplatz', free < need ? 'rot' : free < Math.max(3 * need, total * 0.1) ? 'gelb' : 'gruen', `${mb(free)} von ${mb(total)} frei. Datenbank ${mb(data)}, Befunde ${mb(scans)}${kept ? `, ältere Kopien ${mb(kept)}` : ''}.`,
    free < need ? 'Der Platz reicht bald nicht mehr. Vergrössere den Speicher beim Anbieter oder räume auf dem Gerät auf.' : free < Math.max(3 * need, total * 0.1) ? 'Plane in nächster Zeit mehr Speicher ein.' : null);
  add('backup', 'Backup', !lastBackup || status.error ? 'rot' : problem ? 'gelb' : 'gruen', lastBackup ? `Letztes Backup ${ago(lastBackup)}.` : 'Es gibt noch kein Backup.',
    problem && (status.error ? problem : 'Richte den Backup-Dienst ein oder prüfe, ob er läuft. Bis dahin lädst du unter «Einstellungen» ein Backup als Datei herunter.'));
  if (!devices && !lastSync) add('apple', 'Apple Health', 'gruen', 'Noch kein Gerät verbunden. Das ist freiwillig.');
  else {
    const stale = !lastSync || Date.now() - lastSync > 3 * DAY;
    const failed = lastRun && !lastRun.ok;
    add('apple', 'Apple Health', failed || stale ? 'gelb' : 'gruen', `${devices} ${devices === 1 ? 'Gerät' : 'Geräte'} verbunden. ${lastSync ? `Letzte Übertragung ${ago(lastSync)}.` : 'Noch nichts übertragen.'}`,
      failed ? `Die letzte Sendung ist fehlgeschlagen: ${lastRun.error}` : stale ? 'Öffne Health Auto Export auf dem iPhone und starte die Übertragung einmal von Hand.' : null);
  }
  const waiting = count("SELECT COUNT(*) AS n FROM main.documents WHERE status = 'error'");
  add('befunde', 'Befunde einlesen', waiting ? 'gelb' : 'gruen', waiting ? `${waiting} ${waiting === 1 ? 'Befund liess' : 'Befunde liessen'} sich nicht einlesen.` : 'In Ordnung', waiting ? 'Betroffene sehen sie unter «Dokumente» und können es dort noch einmal versuchen.' : null);
  return {
    level: ['rot', 'gelb'].find((l) => parts.some((p) => p.level === l)) || 'gruen',
    parts,
    numbers: {
      measurements: count('SELECT COUNT(*) AS n FROM main.measurements'), documents: count('SELECT COUNT(*) AS n FROM main.documents'), workouts: count('SELECT COUNT(*) AS n FROM main.workouts'),
      memory_mb: Math.round(process.memoryUsage().rss / MB), cpu_seconds: Math.round(process.cpuUsage().user / 1e6 + process.cpuUsage().system / 1e6), uptime_hours: Math.round(process.uptime() / 360) / 10,
    },
    updates: !!UPDATE_REPO,
  };
}

// Nach einer neuen Version sucht das Portal nur auf Knopfdruck. Dabei geht nichts ausser der Anfrage selbst hinaus.
const UPDATE_REPO = /^[\w.-]+\/[\w.-]+$/.exec((process.env.UPDATE_REPO || '').trim())?.[0];
const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
async function checkUpdate() {
  if (!UPDATE_REPO) return { error: 'Für dieses Portal ist keine Adresse für neue Versionen eingetragen.' };
  try {
    const r = await fetch(`${process.env.UPDATE_API || 'https://api.github.com'}/repos/${UPDATE_REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'gesundheitsportal' }, signal: AbortSignal.timeout(10000) });
    if (r.status === 404) return { error: 'Es wurde noch keine Version veröffentlicht.' };
    if (!r.ok) throw new Error(String(r.status));
    const d = await r.json();
    const latest = /^v?(\d+(?:\.\d+){1,2})$/.exec(d.tag_name)?.[1];
    if (!latest) throw new Error('Version');
    return { current: version, latest, newer: newer(latest, version), notes: String(d.body || '').slice(0, 5000) };
  } catch {
    return { error: 'Die Suche nach einer neuen Version ist gerade nicht möglich. Bitte später noch einmal versuchen.' };
  }
}

export function operationsRoutes(app) {
  const json = express.json({ limit: '1kb' });
  // Prüfung auf Admin-Rechte für alles unter /api/admin: accountRoutes
  app.get('/api/admin/system', (req, res) => res.json(systemView()));
  app.post('/api/admin/update-check', json, async (req, res) => res.json(await checkUpdate()));
}
