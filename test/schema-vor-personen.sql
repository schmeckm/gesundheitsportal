-- Schema von vor der Personen-Kennung (31.12.2026), für den Umstellungstest
CREATE TABLE documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL,
  stored_path TEXT NOT NULL DEFAULT '',
  mime TEXT NOT NULL,
  doc_date TEXT,
  provider TEXT,
  doc_type TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT DEFAULT (datetime('now'))
, notes TEXT, findings TEXT, extraction TEXT, draft TEXT, fingerprint TEXT, thumb BLOB, lab TEXT, origin TEXT, page INTEGER);
CREATE TABLE measurements (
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
, ref_source TEXT);
CREATE INDEX idx_meas_param ON measurements(parameter, measured_on);
CREATE UNIQUE INDEX idx_apple_unique
  ON measurements(parameter, measured_on) WHERE source = 'apple';
CREATE TABLE audit_log (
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
CREATE TABLE checkins (
  day TEXT PRIMARY KEY,
  energie INTEGER,
  stimmung INTEGER,
  schlaf INTEGER,
  konzentration INTEGER,
  regionen TEXT,
  notiz TEXT
);
CREATE TABLE users (
  username TEXT PRIMARY KEY,
  pass_hash TEXT NOT NULL
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE profile (
  key TEXT PRIMARY KEY,
  value TEXT
);
CREATE TABLE favorites (
  parameter TEXT PRIMARY KEY
);
CREATE TABLE intakes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  medication TEXT NOT NULL,
  dose TEXT,
  taken_at TEXT NOT NULL,
  slot TEXT NOT NULL DEFAULT 'sonstig',
  with_food INTEGER NOT NULL DEFAULT 0,
  tolerance INTEGER,
  note TEXT
);
CREATE TABLE entries (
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
CREATE INDEX idx_entries_at ON entries(at);
CREATE TABLE gmail_account (
  username TEXT PRIMARY KEY,
  data BLOB NOT NULL
);
CREATE TABLE gmail_imports (
  message_id TEXT NOT NULL,
  part_id TEXT NOT NULL,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  PRIMARY KEY (message_id, part_id)
);
CREATE TABLE diagnoses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  since_year INTEGER
, document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL, source_label TEXT, source_day TEXT, quote TEXT, kind TEXT NOT NULL DEFAULT 'diagnose', end_on TEXT, note TEXT, begin_on TEXT);
CREATE TABLE recommendations (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  created_at TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  items TEXT NOT NULL
);
CREATE TABLE medications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  dose TEXT,
  status TEXT NOT NULL,
  document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
  source_label TEXT,
  source_day TEXT,
  quote TEXT
);
CREATE TABLE checkups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  due_on TEXT,
  done_on TEXT,
  document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
  source_label TEXT,
  source_day TEXT,
  quote TEXT
, due_time TEXT, note TEXT, reminded_for TEXT);
CREATE TABLE questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0
);
