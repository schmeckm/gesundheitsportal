// Versionierte Umbauten der Datenbank. Die Nummer steht in der Datenbank selbst (PRAGMA user_version).
// Neue Änderung: unten einen Eintrag mit der nächsten Nummer anhängen, bestehende nie ändern. Vorher legt db.js eine Kopie an.
// Version 1 ist der Stand, den db.js ohne Nummern aufbaut.
import fs from 'node:fs';
import path from 'node:path';

export const MIGRATIONS = [
  { version: 1, up: () => {} },
];
export const SCHEMA_VERSION = MIGRATIONS.at(-1).version;

const KEEP = 2;
const stop = (text) => {
  console.error(`Start abgebrochen. ${text}`);
  process.exit(1);
};

// Vor jeder Änderung: passt die Datenbank zu diesem Portal, und gibt es eine Kopie?
export function prepare(db, file) {
  const version = db.pragma('user_version', { simple: true });
  const isNew = !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' LIMIT 1").get();
  if (version > SCHEMA_VERSION) stop(`Die Daten stammen von einer neueren Version des Portals (Datenbank ${version}, dieses Portal kennt ${SCHEMA_VERSION}). Bitte das neuere Portal starten oder ein Backup von vorher zurückholen.`);
  if (isNew || version === SCHEMA_VERSION) return version;

  const dir = path.join(path.dirname(file), 'vor-update');
  const target = path.join(dir, `health-${version}-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}.db`);
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const size = db.pragma('page_count', { simple: true }) * db.pragma('page_size', { simple: true });
    const disk = fs.statfsSync(dir);
    if (disk.bavail * disk.bsize < size * 1.2) throw new Error('ENOSPC');
    db.prepare('VACUUM INTO ?').run(target);
    fs.chmodSync(target, 0o600);
  } catch (err) {
    fs.rmSync(target, { force: true });
    stop(`Vor dem Umbau der Datenbank liess sich keine Kopie anlegen (${err.code || err.message}). Es wurde nichts verändert. Ist genug Speicherplatz frei?`);
  }
  const old = fs.readdirSync(dir).filter((f) => /^health-\d+-\d{8}T\d{6}\.db$/.test(f)).sort((a, b) => a.slice(-18).localeCompare(b.slice(-18)));
  for (const f of old.slice(0, -KEEP)) fs.rmSync(path.join(dir, f), { force: true });
  console.log(`Datenbank wird von Stand ${version} auf ${SCHEMA_VERSION} gebracht. Kopie: vor-update/${path.basename(target)}`);
  return version;
}

export function migrate(db, from) {
  for (const m of MIGRATIONS) {
    if (m.version <= from) continue;
    db.transaction(() => {
      m.up(db);
      db.pragma(`user_version = ${m.version}`);
    })();
  }
}
