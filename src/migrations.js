// Versionierte Umbauten der Datenbank. Die Nummer steht in der Datenbank selbst (PRAGMA user_version).
// Neue Änderung: unten einen Eintrag mit der nächsten Nummer anhängen, bestehende nie ändern. Vorher legt db.js eine Kopie an.
// Version 1 ist der Stand, den db.js ohne Nummern aufbaut.
import fs from 'node:fs';
import path from 'node:path';

export const MIGRATIONS = [
  { version: 1, up: () => {} },
  // Wiederherstellung: E-Mail je Konto und einmalige Codes, falls das Passwort fehlt
  { version: 2, up: (db) => {
    const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
    if (!cols.includes('recovery_email')) db.exec('ALTER TABLE users ADD COLUMN recovery_email TEXT');
    db.exec(`CREATE TABLE IF NOT EXISTS password_resets (
      token_hash TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    )`);
  } },
  // Health Auto Export: Schlüssel aus den Einstellungen, verschlüsselt. Ohne Eintrag gilt weiter IMPORT_TOKEN aus der .env.
  { version: 3, up: (db) => {
    const cols = db.prepare('PRAGMA table_info(portal_settings)').all().map((c) => c.name);
    if (!cols.includes('import_token_enc')) db.exec('ALTER TABLE portal_settings ADD COLUMN import_token_enc BLOB');
    if (!cols.includes('import_disabled')) db.exec('ALTER TABLE portal_settings ADD COLUMN import_disabled INTEGER NOT NULL DEFAULT 0');
  } },
  // KI-Schlüssel aus den Einstellungen, verschlüsselt. Ohne Eintrag gilt weiter ANTHROPIC_API_KEY aus der .env.
  { version: 4, up: (db) => {
    const cols = db.prepare('PRAGMA table_info(portal_settings)').all().map((c) => c.name);
    if (!cols.includes('anthropic_key_enc')) db.exec('ALTER TABLE portal_settings ADD COLUMN anthropic_key_enc BLOB');
  } },
  // Pflege zu Hause: Land der Installation, Medikationsplan, Gaben, Besuche und enger Pflegezugang
  { version: 5, up: (db) => {
    const cols = db.prepare('PRAGMA table_info(portal_settings)').all().map((c) => c.name);
    if (!cols.includes('country')) db.exec('ALTER TABLE portal_settings ADD COLUMN country TEXT');
    db.exec(`
      CREATE TABLE IF NOT EXISTS care_meds (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        ingredient TEXT,
        strength TEXT,
        form TEXT,
        dose TEXT,
        times TEXT NOT NULL DEFAULT '',
        reason TEXT,
        note TEXT,
        status TEXT NOT NULL DEFAULT 'aktiv',
        code TEXT,
        person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS care_doses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        med_id INTEGER NOT NULL REFERENCES care_meds(id) ON DELETE CASCADE,
        slot TEXT NOT NULL,
        status TEXT NOT NULL,
        at TEXT NOT NULL,
        by_username TEXT NOT NULL,
        person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS care_visits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        arrived_at TEXT NOT NULL,
        observation TEXT,
        note TEXT,
        bp_sys REAL,
        bp_dia REAL,
        pulse REAL,
        weight REAL,
        by_username TEXT NOT NULL,
        person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS care_grants (
        person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
        carer_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
        granted_at INTEGER NOT NULL,
        PRIMARY KEY (person_id, carer_id),
        CHECK (person_id != carer_id)
      );
      CREATE INDEX IF NOT EXISTS idx_care_doses_day ON care_doses(person_id, at);
      CREATE INDEX IF NOT EXISTS idx_care_grants_carer ON care_grants(carer_id);
    `);
  } },
  // Sitzungen mit Kennung, Beginn und Gerät. Anmeldeverlauf ohne Gesundheitsdaten.
  { version: 6, up: (db) => {
    const cols = db.prepare('PRAGMA table_info(sessions)').all().map((c) => c.name);
    if (!cols.includes('sid')) db.exec('ALTER TABLE sessions ADD COLUMN sid TEXT');
    if (!cols.includes('created_at')) db.exec('ALTER TABLE sessions ADD COLUMN created_at INTEGER');
    if (!cols.includes('last_seen')) db.exec('ALTER TABLE sessions ADD COLUMN last_seen INTEGER');
    if (!cols.includes('user_agent')) db.exec('ALTER TABLE sessions ADD COLUMN user_agent TEXT');
    db.exec(`CREATE TABLE IF NOT EXISTS login_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL,
      at INTEGER NOT NULL,
      ok INTEGER NOT NULL,
      user_agent TEXT
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS idx_login_history_user ON login_history(username, at)');
  } },
  // Früherer Sammel-Import: Kennzeichnung und gespeicherte Texte ohne den bisherigen Namen. Die Werte bleiben.
  { version: 7, up: (db) => {
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));
    if (tables.has('measurements')) db.prepare("UPDATE measurements SET ref_source = NULL WHERE ref_source = 'Ornament'").run();
    if (!tables.has('documents')) return;
    db.prepare("UPDATE documents SET origin = 'sammel' WHERE origin = 'ornament'").run();
    const cols = new Set(db.prepare('PRAGMA table_info(documents)').all().map((c) => c.name));
    const swaps = [
      ['Aus Ornament importiert. Die Referenzbereiche stammen von Ornament, nicht vom Labor.', 'Aus einem Sammel-Export importiert. Die Referenzbereiche stammen nicht vom Labor.'],
      ['Einheit in Ornament:', 'Einheit im Export:'],
      ['Referenz in Ornament:', 'Referenz im Export:'],
      ['In Ornament als ausserhalb markiert', 'Im Export als ausserhalb markiert'],
      ['Ornament nennt', 'Der Export nennt'],
      ['Ornament', 'Export'],
    ];
    for (const col of ['notes', 'draft', 'extraction', 'findings']) {
      if (!cols.has(col)) continue;
      for (const [from, to] of swaps) db.prepare(`UPDATE documents SET ${col} = replace(${col}, ?, ?) WHERE ${col} LIKE ?`).run(from, to, `%${from}%`);
    }
  } },
  // Dauer beim Befinden und bei Symptomen, dazu der Beginn einer Periode
  { version: 8, up: (db) => {
    const has = (table, col) => db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'checkins'").get() && !has('checkins', 'dauer')) {
      db.exec('ALTER TABLE checkins ADD COLUMN dauer TEXT');
    }
    if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'entries'").get() && !has('entries', 'duration')) {
      db.exec('ALTER TABLE entries ADD COLUMN duration TEXT');
    }
    db.exec(`
      CREATE TABLE IF NOT EXISTS periods (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        start_day TEXT NOT NULL,
        end_day TEXT,
        note TEXT,
        person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_periods_person ON periods(person_id, start_day);
    `);
  } },
  // Länge der KI-Antwort, leer = bisherige 16000 Tokens
  { version: 9, up: (db) => {
    const cols = db.prepare('PRAGMA table_info(ai_settings)').all().map((c) => c.name);
    if (!cols.includes('max_tokens')) db.exec('ALTER TABLE ai_settings ADD COLUMN max_tokens INTEGER');
  } },
  // Abnehmen: eigene Bandbreite, Soll-Aufteilung und Coach-Tipps
  { version: 10, up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS nutrition_bands (
        parameter TEXT NOT NULL,
        low REAL,
        high REAL,
        share REAL,
        person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
        PRIMARY KEY (person_id, parameter)
      );
      CREATE TABLE IF NOT EXISTS lose_tips (
        created_at TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        items TEXT NOT NULL,
        person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
        PRIMARY KEY (person_id)
      );
    `);
  } },
  // Geräte sind an die eigene Akte gebunden. Kein Klartextschlüssel in der Datenbank.
  { version: 11, up: (db) => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS health_devices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
        name TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE,
        preferred INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL, last_success INTEGER,
        UNIQUE(person_id, name)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS one_preferred_device ON health_devices(person_id) WHERE preferred=1;
      CREATE TABLE IF NOT EXISTS health_syncs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
        channel TEXT NOT NULL, device_id INTEGER REFERENCES health_devices(id) ON DELETE SET NULL,
        at_ms INTEGER NOT NULL, imported INTEGER NOT NULL DEFAULT 0,
        ignored INTEGER NOT NULL DEFAULT 0, protected_count INTEGER NOT NULL DEFAULT 0,
        issue TEXT
      );
      CREATE INDEX IF NOT EXISTS syncs_by_person ON health_syncs(person_id, id);
    `);
    const cols = db.prepare('PRAGMA table_info(measurements)').all().map(c => c.name);
    if (!cols.includes('health_channel')) db.exec('ALTER TABLE measurements ADD COLUMN health_channel TEXT');
    if (!cols.includes('health_device')) db.exec('ALTER TABLE measurements ADD COLUMN health_device INTEGER REFERENCES health_devices(id) ON DELETE SET NULL');
    if (!cols.includes('health_locked')) db.exec(`
      ALTER TABLE measurements ADD COLUMN health_locked INTEGER NOT NULL DEFAULT 0;
      UPDATE measurements SET health_locked=1 WHERE source='apple' AND (person_id,id) IN (
        SELECT a.person_id,a.entity_id FROM audit_log a WHERE a.entity='measurement'
          AND a.source='manuell' AND a.field IN ('value','value_text','unit','measured_on')
      );
    `);
  } },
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
