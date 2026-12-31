import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

const dbPath = process.env.DB_PATH || './data/health.db';
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL,
  stored_path TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL,
  doc_date TEXT,
  provider TEXT,
  doc_type TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS measurements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
  measured_on TEXT NOT NULL,
  parameter TEXT NOT NULL,
  value REAL,
  value_text TEXT,
  unit TEXT,
  ref_low REAL,
  ref_high REAL,
  lab TEXT,
  source TEXT NOT NULL DEFAULT 'lab'
);

CREATE INDEX IF NOT EXISTS idx_meas_param ON measurements(parameter, measured_on);

CREATE UNIQUE INDEX IF NOT EXISTS idx_apple_unique
  ON measurements(parameter, measured_on) WHERE source = 'apple';

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  entity TEXT NOT NULL,
  entity_id INTEGER,
  parameter TEXT,
  field TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  source TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS checkins (
  day TEXT PRIMARY KEY,
  energie INTEGER,
  stimmung INTEGER,
  schlaf INTEGER,
  konzentration INTEGER,
  regionen TEXT,
  notiz TEXT
);

CREATE TABLE IF NOT EXISTS users (
  username TEXT PRIMARY KEY,
  pass_hash TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS profile (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS favorites (
  parameter TEXT PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS intakes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  medication TEXT NOT NULL,
  dose TEXT,
  taken_at TEXT NOT NULL,
  slot TEXT NOT NULL DEFAULT 'sonstig',
  with_food INTEGER NOT NULL DEFAULT 0,
  tolerance INTEGER,
  note TEXT
);

-- Schnelles Erfassen: kind = mahlzeit, vital oder symptom. value2 = unterer Blutdruckwert.
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  at TEXT NOT NULL,
  value REAL,
  value2 REAL,
  unit TEXT,
  context TEXT,
  note TEXT
);

CREATE INDEX IF NOT EXISTS idx_entries_at ON entries(at);
`);

// Nachrüsten: Notiz und Auffälligkeiten pro Dokument (für Chronologie und Export)
const docCols = db.prepare('PRAGMA table_info(documents)').all().map((c) => c.name);
if (!docCols.includes('notes')) db.exec('ALTER TABLE documents ADD COLUMN notes TEXT');
if (!docCols.includes('findings')) db.exec('ALTER TABLE documents ADD COLUMN findings TEXT');

// Nachrüsten: Prüfansicht. extraction = Antwort der Erkennung, draft = Stand mit Korrekturen, beides nur bis zur Bestätigung.
// fingerprint erkennt dieselbe Datei wieder, bevor ein zweiter Aufruf Guthaben kostet.
for (const col of ['extraction', 'draft', 'fingerprint']) {
  if (!docCols.includes(col)) db.exec(`ALTER TABLE documents ADD COLUMN ${col} TEXT`);
}

// Gmail-Import: data = verschlüsselte Zugangsdaten. gmail_imports merkt sich, welcher Anhang schon im Portal ist.
db.exec(`
CREATE TABLE IF NOT EXISTS gmail_account (
  username TEXT PRIMARY KEY,
  data BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS gmail_imports (
  message_id TEXT NOT NULL,
  part_id TEXT NOT NULL,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  PRIMARY KEY (message_id, part_id)
);
`);

// Nachrüsten: verschlüsseltes Vorschaubild und Labor pro Dokument. Das Labor stand bisher nur bei den Werten.
if (!docCols.includes('thumb')) db.exec('ALTER TABLE documents ADD COLUMN thumb BLOB');
if (!docCols.includes('lab')) {
  db.exec('ALTER TABLE documents ADD COLUMN lab TEXT');
  db.exec('UPDATE documents SET lab = (SELECT lab FROM measurements m WHERE m.document_id = documents.id AND lab IS NOT NULL LIMIT 1)');
}

// Nachrüsten: Sammel-Export. origin = 'ornament', page = Seite des Befunds in der gemeinsamen Datei.
if (!docCols.includes('origin')) db.exec('ALTER TABLE documents ADD COLUMN origin TEXT');
if (!docCols.includes('page')) db.exec('ALTER TABLE documents ADD COLUMN page INTEGER');
// Woher der Referenzbereich stammt, wenn er nicht vom Labor kommt
if (!db.prepare('PRAGMA table_info(measurements)').all().some((c) => c.name === 'ref_source')) {
  db.exec('ALTER TABLE measurements ADD COLUMN ref_source TEXT');
}
