import fs from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import path from 'node:path';
import { migrate, prepare } from './migrations.js';
import { openDatabase, openForStartup, encryptPlainDatabase, isPlainSqlite } from './sqlite.js';
import { applyPendingRestore } from './backup-http.js';

const dbPath = process.env.DB_PATH || './data/health.db';
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
applyPendingRestore();

// Lokal bleibt WAL. Auf manchen Volumes, etwa bei Railway, hängt WAL; dann DB_JOURNAL_MODE=DELETE setzen.
const JOURNAL_MODES = new Set(['DELETE', 'TRUNCATE', 'PERSIST', 'MEMORY', 'WAL', 'OFF']);
const journalMode = String(process.env.DB_JOURNAL_MODE || 'WAL').trim().toUpperCase();
if (!JOURNAL_MODES.has(journalMode)) {
  throw new Error('DB_JOURNAL_MODE muss DELETE, TRUNCATE, PERSIST, MEMORY, WAL oder OFF sein.');
}
const applyJournal = (handle) => handle.pragma(`journal_mode = ${journalMode}`);

export let db = openForStartup(dbPath);
applyJournal(db);
const schema = prepare(db, dbPath);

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
  notiz TEXT,
  dauer TEXT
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
  note TEXT,
  duration TEXT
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

// Nachrüsten: früherer Sammel-Export. origin = 'sammel', page = Seite des Befunds in der gemeinsamen Datei.
if (!docCols.includes('origin')) db.exec('ALTER TABLE documents ADD COLUMN origin TEXT');
if (!docCols.includes('page')) db.exec('ALTER TABLE documents ADD COLUMN page INTEGER');
// Woher der Referenzbereich stammt, wenn er nicht vom Labor kommt
if (!db.prepare('PRAGMA table_info(measurements)').all().some((c) => c.name === 'ref_source')) {
  db.exec('ALTER TABLE measurements ADD COLUMN ref_source TEXT');
}

// ---- Überblick (diagnoses.js), Arztberichte (reports.js), Fragen (questions.js) ----
db.exec(`
CREATE TABLE IF NOT EXISTS diagnoses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  status TEXT NOT NULL,
  since_year INTEGER
);
-- Nur die letzte Fassung (id = 1)
CREATE TABLE IF NOT EXISTS recommendations (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  created_at TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  items TEXT NOT NULL
);
`);

// Nachrüsten: Verweis auf den Arztbericht, aus dem die Diagnose übernommen wurde
const historyCols = db.prepare('PRAGMA table_info(diagnoses)').all().map((c) => c.name);
for (const [col, type] of [['document_id', 'INTEGER REFERENCES documents(id) ON DELETE SET NULL'], ['source_label', 'TEXT'], ['source_day', 'TEXT'], ['quote', 'TEXT']]) {
  if (!historyCols.includes(col)) db.exec(`ALTER TABLE diagnoses ADD COLUMN ${col} ${type}`);
}

// Nachrüsten: Krankheitshistorie. kind = diagnose, eingriff oder ereignis, nur Diagnosen haben einen Status (sonst leer).
// begin_on und end_on siehe partial-date.js. begin_on ersetzt since_year, die alte Spalte wird nicht mehr gelesen.
if (!historyCols.includes('begin_on')) {
  db.transaction(() => db.exec(`
    ALTER TABLE diagnoses ADD COLUMN kind TEXT NOT NULL DEFAULT 'diagnose';
    ALTER TABLE diagnoses ADD COLUMN end_on TEXT;
    ALTER TABLE diagnoses ADD COLUMN note TEXT;
    ALTER TABLE diagnoses ADD COLUMN begin_on TEXT;
    UPDATE diagnoses SET begin_on = CAST(since_year AS TEXT) WHERE since_year IS NOT NULL;
  `))();
}

db.exec(`
CREATE TABLE IF NOT EXISTS medications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  dose TEXT,
  status TEXT NOT NULL,
  document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
  source_label TEXT,
  source_day TEXT,
  quote TEXT
);
CREATE TABLE IF NOT EXISTS checkups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  due_on TEXT,
  done_on TEXT,
  document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
  source_label TEXT,
  source_day TEXT,
  quote TEXT
);
`);

// Nachrüsten: fester Termin mit Uhrzeit und Notiz. reminded_for = Termin, für den der Telegram-Hinweis schon raus ist.
const checkupCols = db.prepare('PRAGMA table_info(checkups)').all().map((c) => c.name);
for (const col of ['due_time', 'note', 'reminded_for']) {
  if (!checkupCols.includes(col)) db.exec(`ALTER TABLE checkups ADD COLUMN ${col} TEXT`);
}

db.exec(`
CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0
);
`);

// ---- Personen-Kennung ----
// Jede Zeile mit persönlichen Daten gehört einer Person (Spalte person_id).
// LESEN:     Eine Sicht mit demselben Namen verdeckt jede Tabelle und zeigt nur die Zeilen der Person aus asPerson().
//            «FROM measurements» liefert also nie fremde Daten. Ohne gesetzte Person bricht die Abfrage ab.
// SCHREIBEN: Sichten sind nicht beschreibbar. Deshalb main.<tabelle> nennen, person_id = person() eintragen und danach filtern.
// Neue Tabellen mit persönlichen Daten gehören in PERSONAL, sonst schlägt test/persons.test.js fehl.
export const OWNER = 1; // die erste Person, ihr gehört alles aus der Zeit vor der Umstellung
const FROM_START = ['documents', 'measurements', 'audit_log', 'checkins', 'profile', 'favorites', 'intakes', 'entries',
  'gmail_account', 'gmail_imports', 'diagnoses', 'recommendations', 'medications', 'checkups', 'questions']; // die gab es schon vor der Umstellung
export const PERSONAL = [...FROM_START, 'shares', 'passkeys', 'practices', 'photos', 'goals', 'emergency_card', 'feature_switches', 'vaccinations', 'prevention', 'ai_consents', 'import_devices', 'import_runs', 'workouts', 'care_meds', 'care_doses', 'care_visits', 'periods', 'nutrition_bands', 'lose_tips'];

const scope = new AsyncLocalStorage();
export const asPerson = (id, fn) => scope.run(id, fn);
// Telegram steht in der .env, der Import-Schlüssel in der .env oder in den Einstellungen. Beides gehört zur Akte der ersten Person
export const isOwner = () => scope.getStore() === OWNER;

// Wer angemeldet ist: { id, username, admin }. Die offene Akte (asPerson) kann die einer anderen Person sein, siehe family.js.
// In Hintergrundarbeit gibt es kein Konto, account() ist dann null.
const actor = new AsyncLocalStorage();
export const asAccount = (user, fn) => actor.run(user, fn);
export const account = () => actor.getStore() ?? null;
// Hinweise zum Betrieb, zum Beispiel zum Backup: für Admins in ihrer eigenen Akte und für die Hinweise im Hintergrund
export const showsOperations = () => (account() ? account().admin && account().id === scope.getStore() : isOwner());
db.function('person', { deterministic: true }, () => {
  const id = scope.getStore();
  if (!Number.isInteger(id)) throw new Error('Datenzugriff ohne angemeldete Person');
  return id;
});

const columnsOf = (table) => db.prepare(`PRAGMA main.table_info(${table})`).all().map((c) => c.name);

// Diese Tabellen brauchen einen neuen Schlüssel, zum Beispiel ein Check-in pro Tag und Person
const PERSON = 'person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE';
const REBUILD = {
  checkins: `day TEXT NOT NULL, energie INTEGER, stimmung INTEGER, schlaf INTEGER, konzentration INTEGER, regionen TEXT, notiz TEXT, dauer TEXT, ${PERSON}, PRIMARY KEY (person_id, day)`,
  profile: `key TEXT NOT NULL, value TEXT, ${PERSON}, PRIMARY KEY (person_id, key)`,
  favorites: `parameter TEXT NOT NULL, ${PERSON}, PRIMARY KEY (person_id, parameter)`,
  gmail_account: `data BLOB NOT NULL, ${PERSON}, PRIMARY KEY (person_id)`,
  gmail_imports: `message_id TEXT NOT NULL, part_id TEXT NOT NULL, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, ${PERSON}, PRIMARY KEY (person_id, message_id, part_id)`,
  recommendations: `created_at TEXT NOT NULL, fingerprint TEXT NOT NULL, items TEXT NOT NULL, ${PERSON}, PRIMARY KEY (person_id)`,
};

// Einmalige Umstellung in einer Transaktion: Geht etwas schief oder fehlt danach eine Zeile, bleibt die Datenbank, wie sie war.
function addPersons() {
  db.exec(`
    CREATE TABLE persons (id INTEGER PRIMARY KEY AUTOINCREMENT);
    INSERT INTO persons (id) VALUES (${OWNER});
    ALTER TABLE users ADD COLUMN person_id INTEGER REFERENCES persons(id) ON DELETE CASCADE;
  `);
  // Bisher gab es nur einen Benutzer. Weitere, von Hand angelegte, bekämen eine eigene leere Akte.
  db.prepare('SELECT username FROM users ORDER BY rowid').all().forEach(({ username }, i) => {
    const id = i === 0 ? OWNER : db.prepare('INSERT INTO persons DEFAULT VALUES').run().lastInsertRowid;
    db.prepare('UPDATE users SET person_id = ? WHERE username = ?').run(id, username);
  });
  db.exec('CREATE UNIQUE INDEX idx_users_person ON users(person_id)');

  for (const table of FROM_START) {
    const count = () => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
    const before = count();
    if (REBUILD[table]) {
      db.exec(`CREATE TABLE ${table}_neu (${REBUILD[table]})`);
      const old = columnsOf(table);
      const keep = columnsOf(`${table}_neu`).filter((c) => old.includes(c)).join(', ');
      if (table === 'gmail_account') db.exec('INSERT INTO gmail_account_neu (data, person_id) SELECT data, person_id FROM gmail_account JOIN users USING (username)');
      else db.exec(`INSERT INTO ${table}_neu (${keep}, person_id) SELECT ${keep}, ${OWNER} FROM ${table}`);
      db.exec(`DROP TABLE ${table}; ALTER TABLE ${table}_neu RENAME TO ${table}`);
    } else {
      db.exec(`
        ALTER TABLE ${table} ADD COLUMN person_id INTEGER REFERENCES persons(id) ON DELETE CASCADE;
        UPDATE ${table} SET person_id = ${OWNER};
        CREATE TRIGGER ${table}_person BEFORE INSERT ON ${table} WHEN NEW.person_id IS NULL
          BEGIN SELECT RAISE(ABORT, 'person_id fehlt'); END;
      `);
    }
    if (count() < before && table !== 'gmail_account') throw new Error(`Umstellung abgebrochen, in ${table} fehlen Einträge.`);
  }
  db.exec(`
    DROP INDEX IF EXISTS idx_meas_param;
    CREATE INDEX idx_meas_person ON measurements(person_id, parameter, measured_on);
    DROP INDEX idx_apple_unique;
    CREATE UNIQUE INDEX idx_apple_unique ON measurements(person_id, parameter, measured_on) WHERE source = 'apple';
  `);
}
if (!columnsOf('users').includes('person_id')) db.transaction(addPersons).immediate();
// must_change: Startpasswort, beim nächsten Anmelden muss ein eigenes gesetzt werden
if (!columnsOf('users').includes('must_change')) db.exec('ALTER TABLE users ADD COLUMN must_change INTEGER NOT NULL DEFAULT 0');

// ---- Familie und Verwaltung (family.js, accounts.js) ----
// admin: darf Konten verwalten. Die erste Person darf es immer, auch ohne Eintrag.
if (!columnsOf('users').includes('admin')) db.exec('ALTER TABLE users ADD COLUMN admin INTEGER NOT NULL DEFAULT 0');
if (!columnsOf('users').includes('last_login_at')) db.exec('ALTER TABLE users ADD COLUMN last_login_at INTEGER');
// Name einer Akte ohne eigenes Konto, zum Beispiel für ein Kind. Mit Konto gilt der Benutzername.
if (!columnsOf('persons').includes('name')) db.exec('ALTER TABLE persons ADD COLUMN name TEXT');
// Die Akte, die in dieser Sitzung offen ist. Leer = die eigene
if (!columnsOf('sessions').includes('open_person')) db.exec('ALTER TABLE sessions ADD COLUMN open_person INTEGER');
db.exec(`
-- carer_id führt die Akte person_id mit. granted_at leer = nur angefragt, noch kein Zugriff
CREATE TABLE IF NOT EXISTS family (
  person_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
  carer_id INTEGER NOT NULL REFERENCES persons(id) ON DELETE CASCADE,
  granted_at INTEGER,
  PRIMARY KEY (person_id, carer_id),
  CHECK (person_id != carer_id)
);
CREATE INDEX IF NOT EXISTS idx_family_carer ON family(carer_id);
-- Wer eine Änderung in einer fremden Akte gemacht hat. Ohne Eintrag war es die Person selbst.
CREATE TABLE IF NOT EXISTS audit_by (
  audit_id INTEGER PRIMARY KEY REFERENCES audit_log(id) ON DELETE CASCADE,
  username TEXT NOT NULL
);
`);

// Befundliste, Arzt-Zusammenfassung und Löschen suchen die Werte eines Befunds
db.exec('CREATE INDEX IF NOT EXISTS idx_meas_document ON measurements(document_id)');

// Freigaben für Ärztinnen und Ärzte (shares.js), Zeiten in Millisekunden
db.exec(`
CREATE TABLE IF NOT EXISTS shares (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  label TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  sections TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  revoked_at INTEGER,
  last_used_at INTEGER,
  uses INTEGER NOT NULL DEFAULT 0,
  ${PERSON}
);
-- Anmeldung per Passkey (passkeys.js), hier liegt nur der öffentliche Schlüssel. rp_id = Adresse, für die er gilt.
CREATE TABLE IF NOT EXISTS passkeys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  credential_id TEXT NOT NULL UNIQUE,
  public_key BLOB NOT NULL,
  counter INTEGER NOT NULL,
  transports TEXT NOT NULL,
  rp_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER,
  ${PERSON}
);
-- Praxen, an die Berichte gehen (practices.js)
CREATE TABLE IF NOT EXISTS practices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  ${PERSON}
);
`);

// Profilbild (profile.js), verschlüsselt. Eigene Tabelle, weil «profile» als Ganzes an die Oberfläche geht.
db.exec(`CREATE TABLE IF NOT EXISTS photos (image BLOB NOT NULL, ${PERSON}, PRIMARY KEY (person_id))`);

// Impfpass (vaccinations.js) und eingetragene Vorsorge-Untersuchungen (prevention.js). Daten wie in partial-date.js, diseases = JSON-Liste aus vaccines.js
db.exec(`
CREATE TABLE IF NOT EXISTS vaccinations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  diseases TEXT NOT NULL,
  given_on TEXT NOT NULL,
  lot TEXT,
  place TEXT,
  document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL,
  source_label TEXT,
  source_day TEXT,
  quote TEXT,
  ${PERSON}
);
CREATE TABLE IF NOT EXISTS prevention (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item TEXT NOT NULL,
  way TEXT,
  done_on TEXT NOT NULL,
  ${PERSON}
);
`);
// Persönliche Ziele (goals.js), eines je Messgrösse. start_value nur beim Gewicht.
db.exec(`CREATE TABLE IF NOT EXISTS goals (metric TEXT NOT NULL, target REAL NOT NULL, start_value REAL, start_day TEXT NOT NULL, ${PERSON}, PRIMARY KEY (person_id, metric))`);
// Notfallblatt (emergency.js) als JSON. data = eigene Angaben, picks = was von den Vorgaben abweichend an- oder abgewählt ist
db.exec(`CREATE TABLE IF NOT EXISTS emergency_card (data TEXT NOT NULL, picks TEXT NOT NULL, ${PERSON}, PRIMARY KEY (person_id))`);
db.exec(`CREATE TABLE IF NOT EXISTS feature_switches (feature TEXT NOT NULL, on_off INTEGER NOT NULL DEFAULT 0, ${PERSON}, PRIMARY KEY (person_id, feature))`);

// KI-Kosten (ai-costs.js). Gehören zum Portal: ohne Inhalte, nur mit dem Konto, das den Aufruf ausgelöst hat.
db.exec(`
CREATE TABLE IF NOT EXISTS ai_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  month TEXT NOT NULL,
  purpose TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cache_write_tokens INTEGER NOT NULL,
  cache_read_tokens INTEGER NOT NULL,
  cost_usd REAL NOT NULL,
  known_price INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_month ON ai_usage(month);
-- Genau eine Zeile. limit_usd leer = keine Grenze, since = Beginn der Zählung
CREATE TABLE IF NOT EXISTS ai_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  limit_usd REAL,
  since TEXT NOT NULL
);
INSERT OR IGNORE INTO ai_settings (id, since) VALUES (1, date('now'));
`);
// Gewähltes KI-Modell, leer = Eintrag aus der .env
if (!columnsOf('ai_settings').includes('model')) db.exec('ALTER TABLE ai_settings ADD COLUMN model TEXT');

// KI-Anbieter und Modell für Akte fragen, leer = Claude
for (const c of ['chat_provider', 'chat_model']) if (!columnsOf('ai_settings').includes(c)) db.exec(`ALTER TABLE ai_settings ADD COLUMN ${c} TEXT`);

// Bestätigter Nutzungshinweis (notice.js): Fassung und Zeitpunkt
if (!columnsOf('users').includes('notice_version')) db.exec('ALTER TABLE users ADD COLUMN notice_version TEXT; ALTER TABLE users ADD COLUMN notice_at INTEGER');
// Entscheidungen zur KI (consent.js), je Anbieter gilt die neueste. decided_by = Konto, das entschieden hat
db.exec(`
CREATE TABLE IF NOT EXISTS ai_consents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  version TEXT NOT NULL,
  agreed INTEGER NOT NULL,
  at INTEGER NOT NULL,
  decided_by INTEGER REFERENCES persons(id) ON DELETE SET NULL,
  ${PERSON}
);
CREATE INDEX IF NOT EXISTS idx_ai_consents_person ON ai_consents(person_id, provider);
-- Genau eine Zeile: wer das Portal betreibt, für den Datenschutzhinweis (privacy.js)
CREATE TABLE IF NOT EXISTS portal_settings (id INTEGER PRIMARY KEY CHECK (id = 1), operator_name TEXT, operator_contact TEXT);
INSERT OR IGNORE INTO portal_settings (id) VALUES (1);
`);
// Tageslimit je Konto: Berichte und Fragen. Leer = kein Limit
if (!columnsOf('ai_settings').includes('daily_reports')) db.exec('ALTER TABLE ai_settings ADD COLUMN daily_reports INTEGER DEFAULT 20');
if (!columnsOf('ai_settings').includes('daily_questions')) db.exec('ALTER TABLE ai_settings ADD COLUMN daily_questions INTEGER DEFAULT 50');

// Leer bei Aufrufen aus der Zeit davor und bei gelöschten Konten
if (!columnsOf('ai_usage').includes('account_id')) db.exec('ALTER TABLE ai_usage ADD COLUMN account_id INTEGER REFERENCES persons(id) ON DELETE SET NULL');
db.exec('CREATE INDEX IF NOT EXISTS idx_ai_usage_account ON ai_usage(account_id, at)');

// Einrichtung und Verbindungscodes gehören zum Betrieb, nicht zu einer einzelnen Akte.
db.exec('CREATE TABLE IF NOT EXISTS setup (id INTEGER PRIMARY KEY CHECK (id = 1), completed_at INTEGER)');

migrate(db, schema);

if (isPlainSqlite(dbPath)) {
  db.close();
  encryptPlainDatabase(dbPath);
  db = openDatabase(dbPath);
  applyJournal(db);
  db.function('person', { deterministic: true }, () => {
    const id = scope.getStore();
    if (!Number.isInteger(id)) throw new Error('Datenzugriff ohne angemeldete Person');
    return id;
  });
}

db.pragma('temp_store = MEMORY');
for (const table of PERSONAL) {
  const cols = columnsOf(table).filter((c) => c !== 'person_id').join(', ');
  db.exec(`CREATE TEMP VIEW ${table} AS SELECT ${cols} FROM main.${table} WHERE person_id = person()`);
}

// Jede Änderung in einer fremden Akte bekommt den Namen dazu, egal welcher Code sie protokolliert
db.function('acting_for_other', () => {
  const user = account();
  return user && user.id !== scope.getStore() ? user.username : null;
});
db.exec(`
  CREATE TEMP TRIGGER audit_by_other AFTER INSERT ON main.audit_log WHEN acting_for_other() IS NOT NULL
  BEGIN INSERT INTO audit_by (audit_id, username) VALUES (NEW.id, acting_for_other()); END
`);
