import express from 'express';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { db } from './db.js';
import { encrypt } from './crypto.js';
import { checkConfig, exitOnErrors, LAB_REMINDER_DAYS, TSH_REMINDER_DAYS } from './config.js';
import { extractDocument, callClaude } from './extract.js';
import { buildSeries, buildEvents } from './trends.js';
import { notify } from './notify.js';
import { backupReminder } from './backup-status.js';
import { CATALOG, THYROXIN_SPACING_HOURS } from './catalog.js';
import { buildSummary, buildCorrelations } from './analysis.js';
import { bodyView } from './body.js';
import { findKnowledge } from './knowledge/index.js';
import { buildExplainData, EXPLAIN_TASK } from './explain.js';
import { readExport, AppleHealthError } from './apple-health.js';

const app = express();

// Start mit klarer Meldung abbrechen, wenn Pflichtwerte fehlen (statt später im Betrieb zu scheitern)
exitOnErrors(checkConfig(db.prepare('SELECT COUNT(*) AS n FROM users').get().n));

const SCAN_DIR = process.env.SCAN_DIR || './data/scans';
fs.mkdirSync(SCAN_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = ['application/pdf', 'image/jpeg', 'image/png'].includes(file.mimetype);
    cb(ok ? null : new Error('Nur PDF, JPG oder PNG'), ok);
  },
});

// ---- Anmeldung mit Sitzungs-Cookie (7 Tage, Passwort nur als bcrypt-Hash) ----
const COOKIE = 'gp_session';
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';
const DUMMY_HASH = bcrypt.hashSync('dummy-passwort', 12);

// Erster Benutzer kommt aus APP_USER/APP_PASSWORD, solange es noch keinen gibt
if (process.env.APP_USER && process.env.APP_PASSWORD) {
  const n = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (n === 0) {
    db.prepare('INSERT INTO users (username, pass_hash) VALUES (?, ?)')
      .run(process.env.APP_USER, bcrypt.hashSync(process.env.APP_PASSWORD, 12));
  }
}

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function cookieValue(req) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}

function currentUser(req) {
  const token = cookieValue(req);
  if (!token) return null;
  const row = db.prepare('SELECT username FROM sessions WHERE token_hash = ? AND expires_at > ?')
    .get(sha256(token), Date.now());
  return row ? row.username : null;
}

// Fehlversuche pro IP: 5 in 15 Minuten
const failures = new Map();
function tooManyFailures(ip) {
  const cutoff = Date.now() - 15 * 60 * 1000;
  const list = (failures.get(ip) || []).filter((t) => t > cutoff);
  failures.set(ip, list);
  return list.length >= 5;
}

app.get('/healthz', (req, res) => res.send('ok'));

app.get('/api/me', (req, res) => {
  const username = currentUser(req);
  if (!username) return res.status(401).json({ error: 'Nicht angemeldet' });
  res.json({ username });
});

app.post('/api/login', express.json({ limit: '1kb' }), (req, res) => {
  const ip = req.ip;
  if (tooManyFailures(ip)) {
    return res.status(429).json({ error: 'Zu viele Fehlversuche. Bitte 15 Minuten warten.' });
  }
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const user = username ? db.prepare('SELECT username, pass_hash FROM users WHERE username = ?').get(username) : null;
  const ok = bcrypt.compareSync(password, user ? user.pass_hash : DUMMY_HASH) && !!user;
  if (!ok) {
    failures.set(ip, [...(failures.get(ip) || []), Date.now()]);
    return res.status(401).json({ error: 'Benutzername oder Passwort falsch' });
  }

  const token = crypto.randomBytes(32).toString('base64url');
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
  db.prepare('INSERT INTO sessions (token_hash, username, expires_at) VALUES (?, ?, ?)')
    .run(sha256(token), user.username, Date.now() + SESSION_MS);
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_MS,
    secure: COOKIE_SECURE,
  });
  res.json({ username: user.username });
});

app.post('/api/logout', (req, res) => {
  const token = cookieValue(req);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
  res.clearCookie(COOKIE, { path: '/', sameSite: 'strict', secure: COOKIE_SECURE });
  res.json({ ok: true });
});

// Alle übrigen API-Wege verlangen eine gültige Sitzung
app.use('/api', (req, res, next) => {
  const username = currentUser(req);
  if (!username) return res.status(401).json({ error: 'Anmeldung erforderlich' });
  req.user = username;
  next();
});

// ---- Passwort ändern. Andere Geräte werden dabei abgemeldet. ----
const MIN_PASSWORD = 10;
app.post('/api/password', express.json({ limit: '1kb' }), (req, res) => {
  if (tooManyFailures(req.ip)) {
    return res.status(429).json({ error: 'Zu viele Fehlversuche. Bitte 15 Minuten warten.' });
  }
  const current = String(req.body?.current || '');
  const next = String(req.body?.next || '');
  if (next.length < MIN_PASSWORD) return res.status(400).json({ error: `Das neue Passwort braucht mindestens ${MIN_PASSWORD} Zeichen.` });
  // bcrypt wertet nur die ersten 72 Byte aus
  if (Buffer.byteLength(next) > 72) return res.status(400).json({ error: 'Das neue Passwort ist zu lang (höchstens 72 Byte).' });
  if (next === current) return res.status(400).json({ error: 'Das neue Passwort ist gleich wie das bisherige.' });

  const { pass_hash: hash } = db.prepare('SELECT pass_hash FROM users WHERE username = ?').get(req.user);
  if (!bcrypt.compareSync(current, hash)) {
    failures.set(req.ip, [...(failures.get(req.ip) || []), Date.now()]);
    // 403 statt 401, damit die Oberfläche die laufende Sitzung nicht beendet
    return res.status(403).json({ error: 'Das bisherige Passwort stimmt nicht.' });
  }
  const newHash = bcrypt.hashSync(next, 12);
  db.transaction(() => {
    db.prepare('UPDATE users SET pass_hash = ? WHERE username = ?').run(newHash, req.user);
    db.prepare('DELETE FROM sessions WHERE username = ? AND token_hash != ?').run(req.user, sha256(cookieValue(req)));
    db.prepare("INSERT INTO audit_log (entity, field, source) VALUES ('user', 'passwort', 'manuell')").run();
  })();
  res.json({ ok: true });
});

// ---- Dokumente hochladen und auslesen ----
app.post('/api/documents', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Keine Datei' });

  const docId = db
    .prepare('INSERT INTO documents (filename, mime) VALUES (?, ?)')
    .run(req.file.originalname, req.file.mimetype).lastInsertRowid;

  try {
    // Original verschlüsselt ablegen
    const storedPath = path.join(SCAN_DIR, `${docId}.enc`);
    fs.writeFileSync(storedPath, encrypt(req.file.buffer));
    db.prepare('UPDATE documents SET stored_path = ? WHERE id = ?').run(storedPath, docId);

    const ex = await extractDocument(req.file.buffer, req.file.mimetype);
    if (!db.prepare('SELECT 1 FROM documents WHERE id = ?').get(docId)) {
      return res.status(410).json({ error: 'Der Befund wurde während des Auslesens gelöscht.' });
    }
    const values = Array.isArray(ex.values) ? ex.values : [];

    const insert = db.prepare(`
      INSERT INTO measurements
        (document_id, measured_on, parameter, value, value_text, unit, ref_low, ref_high, lab)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    db.transaction(() => {
      for (const v of values) {
        insert.run(
          docId,
          v.measured_on || ex.doc_date || 'unbekannt',
          v.parameter,
          v.value ?? null,
          v.value_text ?? null,
          v.unit ?? null,
          v.ref_low ?? null,
          v.ref_high ?? null,
          ex.lab ?? null,
        );
      }
    })();

    const findings = Array.isArray(ex.findings) ? ex.findings.map(String).filter(Boolean).slice(0, 50) : [];
    db.prepare('UPDATE documents SET status = ?, doc_date = ?, provider = ?, doc_type = ?, notes = ?, findings = ? WHERE id = ?')
      .run('done', ex.doc_date ?? null, ex.provider ?? null, ex.doc_type ?? null, String(ex.notes ?? '').slice(0, 2000), JSON.stringify(findings), docId);

    // Auffällige Werte: Benachrichtigung ohne Details
    const outOfRange = values.filter(
      (v) =>
        v.value != null &&
        ((v.ref_low != null && v.value < v.ref_low) || (v.ref_high != null && v.value > v.ref_high)),
    );
    if (outOfRange.length) {
      await notify('Gesundheitsportal: Neue Werte außerhalb des Referenzbereichs. Bitte Portal öffnen.');
    }

    res.json({ id: docId, values: values.length, alerts: outOfRange.length });
  } catch (err) {
    db.prepare('UPDATE documents SET status = ? WHERE id = ?').run('error', docId);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/documents', (req, res) => {
  res.json(
    db.prepare(`
      SELECT id, filename, doc_date, provider, doc_type, status,
             (SELECT COUNT(*) FROM measurements m WHERE m.document_id = documents.id) AS value_count
      FROM documents ORDER BY doc_date DESC, id DESC
    `).all(),
  );
});

// ---- Löschen, einzeln oder mehrere auf einmal: { "ids": [1, 2] } ----
function idList(body) {
  const ids = body?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 1000) return null;
  return ids.every((n) => Number.isSafeInteger(n) && n > 0) ? [...new Set(ids)] : null;
}
const logDelete = db.prepare(`
  INSERT INTO audit_log (entity, entity_id, parameter, field, old_value, new_value, source)
  VALUES (?, ?, ?, 'gelöscht', ?, NULL, 'manuell')
`);

// Befund mit allen erkannten Werten und dem verschlüsselten Scan
const deleteDocument = db.transaction((doc) => {
  const values = db.prepare('DELETE FROM measurements WHERE document_id = ?').run(doc.id).changes;
  db.prepare('DELETE FROM documents WHERE id = ?').run(doc.id);
  logDelete.run('document', doc.id, `Befund ${doc.doc_date || 'ohne Datum'}`, `${values} Werte`);
  // Zuletzt die Datei: Schlägt das fehl, wird die Transaktion zurückgerollt und der Befund bleibt sichtbar
  fs.rmSync(doc.stored_path || path.join(SCAN_DIR, `${doc.id}.enc`), { force: true });
  return values;
});

app.post('/api/documents/delete', express.json({ limit: '20kb' }), (req, res) => {
  const ids = idList(req.body);
  if (!ids) return res.status(400).json({ error: 'Keine gültige Auswahl' });
  const out = { deleted: 0, values: 0, failed: 0 };
  for (const id of ids) {
    const doc = db.prepare('SELECT id, doc_date, stored_path FROM documents WHERE id = ?').get(id);
    if (!doc) continue;
    try {
      out.values += deleteDocument(doc);
      out.deleted++;
    } catch (err) {
      console.error(`Befund ${id} nicht gelöscht: ${err.code || err.message}`);
      out.failed++;
    }
  }
  res.json(out);
});

// Einzelne erkannte Werte eines Befunds, der Befund selbst bleibt
app.post('/api/values/delete', express.json({ limit: '20kb' }), (req, res) => {
  const ids = idList(req.body);
  if (!ids) return res.status(400).json({ error: 'Keine gültige Auswahl' });
  let deleted = 0;
  db.transaction(() => {
    for (const id of ids) {
      const row = db.prepare('SELECT id, parameter, value, value_text FROM measurements WHERE id = ? AND document_id IS NOT NULL').get(id);
      if (!row) continue;
      db.prepare('DELETE FROM measurements WHERE id = ?').run(id);
      logDelete.run('measurement', id, row.parameter, row.value == null ? row.value_text : String(row.value));
      deleted++;
    }
  })();
  res.json({ deleted });
});

// ---- Werte für Diagramme ----
app.get('/api/parameters', (req, res) => {
  res.json(db.prepare("SELECT parameter FROM measurements GROUP BY parameter ORDER BY MIN(source = 'apple'), parameter").all().map((r) => r.parameter));
});

app.get('/api/values', (req, res) => {
  res.json(
    db
      .prepare(`
        SELECT measured_on, value, value_text, unit, ref_low, ref_high
        FROM measurements
        WHERE parameter = ? AND value IS NOT NULL
        ORDER BY measured_on
      `)
      .all(req.query.parameter || ''),
  );
});

// Alle Laborwerte auf einmal, dazu Dosisänderungen und neue Präparate
app.get('/api/trends', (req, res) => {
  const rows = db
    .prepare("SELECT measured_on, parameter, value, value_text, unit, ref_low, ref_high, lab FROM measurements WHERE source != 'apple'")
    .all();
  const intakes = db.prepare('SELECT medication, dose, taken_at, slot FROM intakes').all();
  res.json({ ...buildSeries(rows), events: buildEvents(intakes) });
});

// ---- Dr. Assistant ----
const COACH_PROMPT = `Du bist Dr. Assistant, ein sachlicher Gesundheits-Coach für eine Einzelperson.
- Erkläre Werte und Trends verständlich, auf Deutsch.
- Gib allgemeine Hinweise zu Bewegung, Ernährung und Schlaf.
- Stelle keine Diagnosen und empfiehl keine Medikamentenänderungen.
- Korrelation ist keine Kausalität. Sag dazu, wie wenige Messpunkte vorliegen, wenn das so ist.
- Bei stark auffälligen Werten oder Beschwerden: klar auf ärztliche Abklärung hinweisen.`;

app.post('/api/chat', express.json({ limit: '10kb' }), async (req, res) => {
  const message = String(req.body?.message || '').slice(0, 2000);
  if (!message) return res.status(400).json({ error: 'Leere Nachricht' });

  const summary = buildSummary();

  try {
    const reply = await callClaude({
      system: COACH_PROMPT,
      content: [
        {
          type: 'text',
          text: `Vorberechnete Auswertung (JSON, vom Code berechnet):\n${JSON.stringify(summary)}\n\nFrage: ${message}`,
        },
      ],
      maxTokens: 1500,
    });
    res.json({ reply });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---- Erklärung zu einem ausgewählten Wert ----
// Fester Text ohne API-Aufruf. null, wenn es für den Wert noch keinen gibt.
app.get('/api/knowledge', (req, res) => {
  const k = findKnowledge(req.query.parameter);
  if (!k) return res.json(null);
  const { names, ...entry } = k;
  res.json(entry);
});

// Persönliche Erklärung, nur auf Klick, weil sie Messungen an die Anthropic-API schickt und Guthaben kostet
app.post('/api/explain', express.json({ limit: '2kb' }), async (req, res) => {
  const parameter = String(req.body?.parameter || '');
  const rows = db
    .prepare('SELECT measured_on, parameter, value, value_text, unit, ref_low, ref_high, source FROM measurements WHERE parameter = ?')
    .all(parameter);
  if (!rows.length) return res.status(404).json({ error: 'Zu diesem Wert gibt es keine Messungen.' });

  const k = findKnowledge(parameter);
  const basis = k ? `\n\nGrundlage (${k.source.name}):\n${[k.what, `Erhöht: ${k.high}`, `Erniedrigt: ${k.low}`, k.note].join('\n')}` : '';
  try {
    const reply = await callClaude({
      system: COACH_PROMPT,
      content: [{ type: 'text', text: `${EXPLAIN_TASK}\n\nMessungen (JSON):\n${JSON.stringify(buildExplainData(parameter, rows))}${basis}` }],
      maxTokens: 1500,
    });
    res.json({ reply });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---- Medikamenten-Tracker ----
app.get('/api/catalog', (req, res) => res.json(CATALOG));

// ---- Apple-Health-Import (Health Auto Export, JSON per HTTPS über Tailscale) ----
// Erwartet das Format { "data": { "metrics": [ { "name", "units", "data": [ { "date", "qty" } ] } ] } }
const APPLE_METRICS = {
  resting_heart_rate: 'Ruhepuls',
  heart_rate_variability: 'HRV',
  step_count: 'Schritte',
  body_mass: 'Gewicht',
  sleep_analysis: 'Schlaf',
  active_energy: 'Aktive Energie',
};

const upsertApple = db.prepare(`
  INSERT INTO measurements (measured_on, parameter, value, unit, source)
  VALUES (?, ?, ?, ?, 'apple')
  ON CONFLICT(parameter, measured_on) WHERE source = 'apple'
  DO UPDATE SET value = excluded.value, unit = excluded.unit
`);

app.post('/api/import/apple', express.json({ limit: '5mb' }), (req, res) => {
  const metrics = req.body?.data?.metrics;
  if (!Array.isArray(metrics)) return res.status(400).json({ error: 'Kein gültiges Health-Auto-Export-Format' });

  let imported = 0;
  const skipped = [];
  db.transaction(() => {
    for (const m of metrics) {
      const label = APPLE_METRICS[m.name];
      if (!label) {
        skipped.push(m.name);
        continue;
      }
      for (const p of m.data || []) {
        const value = Number(p.qty ?? p.totalSleep ?? p.avg);
        const day = String(p.date || '').slice(0, 10);
        if (!Number.isFinite(value) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        upsertApple.run(day, label, value, m.units || null);
        imported++;
      }
    }
  })();

  res.json({ imported, skipped: [...new Set(skipped)] });
});

// ---- Apple-Health-Import als Datei (Zip oder XML aus "Alle Gesundheitsdaten exportieren") ----
// Die Datei liegt nur während des Einlesens im Datenverzeichnis, denn /tmp ist im Container Arbeitsspeicher.
const IMPORT_DIR = path.join(path.dirname(process.env.DB_PATH || './data/health.db'), 'import-tmp');
const MAX_IMPORT_BYTES = 4 * 1024 ** 3;
const clearImportDir = () => fs.rmSync(IMPORT_DIR, { recursive: true, force: true });
clearImportDir(); // Rest eines abgebrochenen Imports
let importing = false;

app.post('/api/import/apple/file', async (req, res) => {
  const fail = (status, error) => res.status(status).set('Connection', 'close').json({ error });
  if (importing) return fail(409, 'Es läuft bereits ein Import. Bitte kurz warten.');
  const tooBig = 'Die Datei ist zu gross (höchstens 4 GB).';
  if (Number(req.headers['content-length']) > MAX_IMPORT_BYTES) return fail(413, tooBig);

  importing = true;
  try {
    fs.mkdirSync(IMPORT_DIR, { recursive: true, mode: 0o700 });
    const file = path.join(IMPORT_DIR, 'export');
    let size = 0;
    const limit = new Transform({
      transform(chunk, enc, cb) {
        size += chunk.length;
        cb(size > MAX_IMPORT_BYTES ? new AppleHealthError(tooBig) : null, chunk);
      },
    });
    await pipeline(req, limit, fs.createWriteStream(file, { mode: 0o600 }));
    if (!size) return fail(400, 'Keine Datei');

    const { rows, ignored } = await readExport(file);
    if (!rows.length) return fail(400, 'Der Export enthält keine passenden Werte (Schlaf, Ruhepuls, HRV, Schritte, Gewicht, aktive Energie).');

    const summary = new Map();
    db.transaction(() => {
      for (const r of rows) {
        upsertApple.run(r.day, r.parameter, r.value, r.unit);
        const s = summary.get(r.parameter) || { parameter: r.parameter, days: 0, from: r.day, to: r.day };
        s.days++;
        if (r.day < s.from) s.from = r.day;
        if (r.day > s.to) s.to = r.day;
        summary.set(r.parameter, s);
      }
      db.prepare("INSERT INTO audit_log (entity, parameter, field, new_value, source) VALUES ('import', 'Apple Health', 'Import', ?, 'apple')")
        .run(`${rows.length} Tageswerte`);
    })();
    res.json({ imported: rows.length, ignored, parameters: [...summary.values()].sort((a, b) => a.parameter.localeCompare(b.parameter, 'de')) });
  } catch (err) {
    if (res.destroyed) return; // Upload abgebrochen
    if (err instanceof AppleHealthError) {
      if (err.cause) console.error('Apple-Health-Import:', err.cause.message);
      return fail(400, err.message);
    }
    console.error('Apple-Health-Import fehlgeschlagen:', err.code || err.message);
    fail(500, err.code === 'ENOSPC' ? 'Zu wenig Speicherplatz für den Import.' : 'Der Import ist fehlgeschlagen.');
  } finally {
    clearImportDir();
    importing = false;
  }
});

// ---- Profil (Größe) ----
app.get('/api/profile', (req, res) => {
  const rows = db.prepare('SELECT key, value FROM profile').all();
  res.json(Object.fromEntries(rows.map((r) => [r.key, r.value])));
});

app.put('/api/profile', express.json({ limit: '2kb' }), (req, res) => {
  const cm = Number(req.body?.height_cm);
  if (!Number.isFinite(cm) || cm < 100 || cm > 230) {
    return res.status(400).json({ error: 'Größe bitte zwischen 100 und 230 cm angeben' });
  }
  db.prepare('INSERT INTO profile (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('height_cm', String(cm));
  res.json({ ok: true });
});

// Auswertung pro Präparat und Einnahmezeit (morgens, abends, sonstig)
app.get('/api/intake-summary', (req, res) => {
  res.json(
    db
      .prepare(`
        SELECT medication, slot,
               COUNT(*) AS count,
               ROUND(AVG(tolerance), 2) AS avg_tolerance,
               MIN(taken_at) AS first_taken,
               MAX(taken_at) AS last_taken
        FROM intakes
        GROUP BY medication, slot
        ORDER BY medication, slot
      `)
      .all(),
  );
});

app.get('/api/intakes', (req, res) => {
  res.json(
    db.prepare('SELECT id, medication, dose, taken_at, slot, with_food, tolerance, note FROM intakes ORDER BY taken_at DESC LIMIT 200').all(),
  );
});

app.post('/api/intakes', express.json({ limit: '10kb' }), (req, res) => {
  const b = req.body || {};
  const slot = ['morgens', 'abends', 'sonstig'].includes(b.slot) ? b.slot : 'sonstig';
  const tolerance = Number.isInteger(b.tolerance) && b.tolerance >= 1 && b.tolerance <= 5 ? b.tolerance : null;
  const takenAt = b.taken_at && !Number.isNaN(Date.parse(b.taken_at)) ? b.taken_at : new Date().toISOString();
  const medName = String(b.medication || 'L-Thyroxin').slice(0, 100);

  const info = db
    .prepare('INSERT INTO intakes (medication, dose, taken_at, slot, with_food, tolerance, note) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(
      String(b.medication || 'L-Thyroxin').slice(0, 100),
      String(b.dose || '').slice(0, 50),
      takenAt,
      slot,
      b.with_food ? 1 : 0,
      tolerance,
      String(b.note || '').slice(0, 500),
    );
  // Abstand-Warnung: Mineralstoffe in der Nähe einer L-Thyroxin-Einnahme
  let warning = null;
  const entry = CATALOG.find((c) => c.name === medName);
  if (entry?.spacing && medName !== 'L-Thyroxin') {
    const t = new Date(takenAt).getTime();
    const thyroxin = db
      .prepare("SELECT taken_at FROM intakes WHERE medication = 'L-Thyroxin' AND id != ?")
      .all(info.lastInsertRowid);
    const tooClose = thyroxin.some(
      (r) => Math.abs(new Date(r.taken_at).getTime() - t) < THYROXIN_SPACING_HOURS * 3600 * 1000,
    );
    if (tooClose) {
      warning = `Weniger als ${THYROXIN_SPACING_HOURS} Stunden Abstand zu L-Thyroxin. Das kann die Aufnahme verringern. Bitte mit Ärztin, Arzt oder Apotheke abklären.`;
    }
  }

  res.json({ id: info.lastInsertRowid, warning });
});

// ---- Werte korrigieren und Audit Trail ----
const EDITABLE = ['value', 'unit', 'ref_low', 'ref_high', 'measured_on'];

app.get('/api/documents/:id/values', (req, res) => {
  res.json(
    db
      .prepare('SELECT id, parameter, measured_on, value, value_text, unit, ref_low, ref_high FROM measurements WHERE document_id = ? ORDER BY parameter')
      .all(req.params.id),
  );
});

app.patch('/api/values/:id', express.json({ limit: '5kb' }), (req, res) => {
  const current = db.prepare('SELECT * FROM measurements WHERE id = ?').get(req.params.id);
  if (!current) return res.status(404).json({ error: 'Wert nicht gefunden' });

  const changes = {};
  for (const f of EDITABLE) {
    if (!(f in (req.body || {}))) continue;
    let v = req.body[f];
    if (v === '' || v === null) {
      v = null;
    } else if (f === 'unit' || f === 'measured_on') {
      v = String(v).slice(0, 40);
    } else {
      v = Number(String(v).replace(',', '.'));
      if (!Number.isFinite(v)) return res.status(400).json({ error: `${f} ist keine Zahl` });
    }
    if (f === 'measured_on' && v !== null && !/^\d{4}-\d{2}-\d{2}$/.test(v)) {
      return res.status(400).json({ error: 'Datum bitte als JJJJ-MM-TT' });
    }
    if (v !== current[f]) changes[f] = v;
  }

  if (!Object.keys(changes).length) return res.json({ changed: 0 });

  db.transaction(() => {
    for (const [field, v] of Object.entries(changes)) {
      // field stammt aus der festen Liste EDITABLE, daher sicher interpoliert
      db.prepare(`UPDATE measurements SET ${field} = ? WHERE id = ?`).run(v, current.id);
      db.prepare(`
        INSERT INTO audit_log (entity, entity_id, parameter, field, old_value, new_value, source)
        VALUES ('measurement', ?, ?, ?, ?, ?, 'manuell')
      `).run(
        current.id,
        current.parameter,
        field,
        current[field] == null ? null : String(current[field]),
        v == null ? null : String(v),
      );
    }
  })();

  res.json({ changed: Object.keys(changes).length });
});

app.get('/api/audit', (req, res) => {
  res.json(
    db.prepare('SELECT at, parameter, field, old_value, new_value, source FROM audit_log ORDER BY id DESC LIMIT 200').all(),
  );
});

// ---- Auswertung (vom Code berechnet) ----
app.get('/api/analysis', (req, res) => res.json(buildSummary()));
app.get('/api/correlations', (req, res) => res.json(buildCorrelations()));
app.get('/api/body', (req, res) => res.json(bodyView()));

// ---- Tages-Check-in: Gefühl (1 bis 5) und Körperstellen ----
const CHECK_REGIONS = ['kopf', 'hals', 'nacken', 'schulter', 'brust', 'bauch', 'rücken', 'kreuz', 'gesäß', 'arme', 'beine', 'knie'];
const scale = (x) => (Number.isInteger(x) && x >= 1 && x <= 5 ? x : null);

app.get('/api/checkins', (req, res) => {
  res.json(db.prepare('SELECT day, energie, stimmung, schlaf, konzentration, regionen, notiz FROM checkins ORDER BY day DESC LIMIT 120').all());
});

app.post('/api/checkins', express.json({ limit: '5kb' }), (req, res) => {
  const b = req.body || {};
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
  const day = /^\d{4}-\d{2}-\d{2}$/.test(b.day || '') ? b.day : today;
  const regionen = (Array.isArray(b.regionen) ? b.regionen : []).filter((r) => CHECK_REGIONS.includes(r)).join(',');

  db.prepare(`
    INSERT INTO checkins (day, energie, stimmung, schlaf, konzentration, regionen, notiz)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(day) DO UPDATE SET
      energie = excluded.energie, stimmung = excluded.stimmung, schlaf = excluded.schlaf,
      konzentration = excluded.konzentration, regionen = excluded.regionen, notiz = excluded.notiz
  `).run(
    day,
    scale(Number(b.energie)),
    scale(Number(b.stimmung)),
    scale(Number(b.schlaf)),
    scale(Number(b.konzentration)),
    regionen,
    String(b.notiz || '').slice(0, 500),
  );
  res.json({ day });
});

// ---- Wert manuell eintragen (ohne Befund, z. B. aus Praxis-Telefonat) ----
const toNum = (x) => (x === '' || x == null ? null : Number(String(x).replace(',', '.')));

app.post('/api/values', express.json({ limit: '5kb' }), (req, res) => {
  const b = req.body || {};
  const parameter = String(b.parameter || '').trim().slice(0, 60);
  const value = toNum(b.value);
  const day = String(b.measured_on || '').slice(0, 10);
  const lo = toNum(b.ref_low);
  const hi = toNum(b.ref_high);

  if (!parameter) return res.status(400).json({ error: 'Parameter fehlt' });
  if (!Number.isFinite(value)) return res.status(400).json({ error: 'Wert ist keine Zahl' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return res.status(400).json({ error: 'Datum als JJJJ-MM-TT' });
  if ((lo != null && !Number.isFinite(lo)) || (hi != null && !Number.isFinite(hi))) {
    return res.status(400).json({ error: 'Referenzbereich ist keine Zahl' });
  }

  const info = db
    .prepare('INSERT INTO measurements (measured_on, parameter, value, unit, ref_low, ref_high, source) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(day, parameter, value, String(b.unit || '').slice(0, 20) || null, lo, hi, 'manuell');
  db.prepare("INSERT INTO audit_log (entity, entity_id, parameter, field, old_value, new_value, source) VALUES ('measurement', ?, ?, 'neu', NULL, ?, 'manuell')")
    .run(info.lastInsertRowid, parameter, String(value));

  res.json({ id: info.lastInsertRowid });
});

// ---- Vorsorge-Erinnerungen (aus dem Laborverlauf abgeleitet) ----

function daysSince(day) {
  if (!day) return null;
  return db.prepare("SELECT CAST(julianday('now') - julianday(?) AS INTEGER) AS n").get(day).n;
}

function reminders() {
  const out = [];
  const lastLab = db.prepare("SELECT MAX(measured_on) AS d FROM measurements WHERE source != 'apple' AND measured_on GLOB '[0-9][0-9][0-9][0-9]-*'").get().d;
  const lastDays = daysSince(lastLab);
  if (lastDays == null) out.push('Noch keine Laborwerte erfasst.');
  else if (lastDays > LAB_REMINDER_DAYS) out.push(`Letzte Laborkontrolle vor ${lastDays} Tagen. Kontrolle prüfen.`);

  const hasThyroxin = db.prepare("SELECT 1 FROM intakes WHERE medication = 'L-Thyroxin' LIMIT 1").get();
  const lastTsh = db.prepare("SELECT MAX(measured_on) AS d FROM measurements WHERE parameter = 'TSH' AND source != 'apple'").get().d;
  if (hasThyroxin && !lastTsh) out.push('L-Thyroxin erfasst, aber noch kein TSH-Wert.');
  else if (hasThyroxin && daysSince(lastTsh) > TSH_REMINDER_DAYS) out.push(`TSH-Kontrolle seit ${daysSince(lastTsh)} Tagen fällig.`);

  const backup = backupReminder();
  if (backup) out.push(backup);

  return out;
}

app.get('/api/reminders', (req, res) => res.json(reminders()));

// ---- Zeitachse: Befunde, Einnahmen und Check-ins nach Datum ----
app.get('/api/timeline', (req, res) => {
  const befunde = db
    .prepare("SELECT COALESCE(doc_date, substr(created_at, 1, 10)) AS day, doc_type, provider FROM documents WHERE status = 'done' ORDER BY day DESC LIMIT 300")
    .all()
    .map((r) => ({ lane: 'befund', day: r.day, label: [r.doc_type || 'Befund', r.provider].filter(Boolean).join(' · ') }));
  const einnahmen = db
    .prepare('SELECT medication, substr(taken_at, 1, 10) AS day, slot, MAX(tolerance) AS tol FROM intakes GROUP BY medication, day, slot ORDER BY day DESC LIMIT 500')
    .all()
    .map((r) => ({ lane: 'einnahme', day: r.day, label: `${r.medication} · ${r.slot}${r.tol ? ' · Verträglichkeit ' + r.tol : ''}` }));
  const checkins = db
    .prepare('SELECT day, energie, stimmung FROM checkins ORDER BY day DESC LIMIT 500')
    .all()
    .map((r) => ({ lane: 'checkin', day: r.day, label: `Energie ${r.energie ?? '–'} · Stimmung ${r.stimmung ?? '–'}` }));
  res.json([...befunde, ...einnahmen, ...checkins].filter((i) => /^\d{4}-\d{2}-\d{2}$/.test(i.day)));
});

// ---- Chronologie für den Ausdruck: Zeitachse, Medikamente und Ausreißer ----
const outOfRange = (v) =>
  v.value != null && ((v.ref_low != null && v.value < v.ref_low) || (v.ref_high != null && v.value > v.ref_high));
const refText = (v) => {
  if (v.ref_low != null && v.ref_high != null) return `${v.ref_low}–${v.ref_high}`;
  if (v.ref_low != null) return `ab ${v.ref_low}`;
  if (v.ref_high != null) return `bis ${v.ref_high}`;
  return '–';
};
const parseList = (s) => {
  try {
    const v = JSON.parse(s || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};

app.get('/api/chronology', (req, res) => {
  const zeitachse = [];
  const ausreisser = [];

  const docs = db
    .prepare(`
      SELECT d.id, COALESCE(d.doc_date, substr(d.created_at, 1, 10)) AS day, d.doc_type, d.provider, d.notes, d.findings,
             (SELECT MIN(lab) FROM measurements m WHERE m.document_id = d.id) AS lab
      FROM documents d WHERE d.status = 'done' ORDER BY day
    `)
    .all();
  for (const d of docs) {
    const vals = db
      .prepare('SELECT parameter, value, unit, ref_low, ref_high FROM measurements WHERE document_id = ? AND value IS NOT NULL')
      .all(d.id);
    const out = vals.filter(outOfRange);
    const findings = parseList(d.findings);
    for (const v of out) {
      ausreisser.push({ day: d.day, typ: 'Labor', text: `${v.parameter} ${v.value}${v.unit ? ' ' + v.unit : ''} (Referenz ${refText(v)})` });
    }
    for (const f of findings) ausreisser.push({ day: d.day, typ: 'Untersuchung', text: f });
    zeitachse.push({
      day: d.day,
      typ: 'befund',
      titel: [d.doc_type || 'Befund', d.lab || d.provider].filter(Boolean).join(' · '),
      details: d.notes || '',
      ausreisser: out.length + findings.length > 0,
    });
  }

  // Laborwerte ohne Befund (manuell eingetragen)
  db.prepare("SELECT measured_on AS day, parameter, value, unit, ref_low, ref_high FROM measurements WHERE document_id IS NULL AND source != 'apple' AND value IS NOT NULL")
    .all()
    .filter(outOfRange)
    .forEach((v) => ausreisser.push({ day: v.day, typ: 'Labor', text: `${v.parameter} ${v.value}${v.unit ? ' ' + v.unit : ''} (Referenz ${refText(v)}), manuell` }));

  // Medikamente: Beginn und Umfang je Präparat
  const medikamente = db
    .prepare(`
      SELECT medication, MIN(substr(taken_at, 1, 10)) AS von, MAX(substr(taken_at, 1, 10)) AS bis,
             COUNT(*) AS anzahl, ROUND(AVG(tolerance), 1) AS vertraeglichkeit
      FROM intakes GROUP BY medication ORDER BY von
    `)
    .all();
  for (const m of medikamente) {
    zeitachse.push({
      day: m.von,
      typ: 'medikament',
      titel: `Medikament: ${m.medication}`,
      details: `${m.anzahl} Einnahmen bis ${m.bis}, Ø Verträglichkeit ${m.vertraeglichkeit ?? '–'}`,
      ausreisser: false,
    });
  }

  // Check-ins mit niedrigen Werten (1 oder 2) gelten als Auffälligkeit
  db.prepare('SELECT day, energie, stimmung, schlaf, notiz FROM checkins WHERE MIN(COALESCE(energie, 9), COALESCE(stimmung, 9), COALESCE(schlaf, 9)) <= 2')
    .all()
    .forEach((c) => {
      const text = `Energie ${c.energie ?? '–'}, Stimmung ${c.stimmung ?? '–'}, Schlaf ${c.schlaf ?? '–'}${c.notiz ? ' · ' + c.notiz : ''}`;
      ausreisser.push({ day: c.day, typ: 'Check-in', text });
      zeitachse.push({ day: c.day, typ: 'checkin', titel: 'Check-in mit niedrigen Werten', details: text, ausreisser: true });
    });

  const byDay = (a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
  res.json({
    erstellt: new Date().toLocaleString('de-CH', { timeZone: 'Europe/Zurich' }),
    zeitachse: zeitachse.sort(byDay),
    medikamente,
    ausreisser: ausreisser.sort(byDay),
  });
});

// ---- Wochenlauf: Montag ab 8 Uhr einmal Telegram-Hinweis, ohne Werte ----
function weeklyTick() {
  const now = new Date();
  if (now.getDay() !== 1 || now.getHours() < 8) return;
  const key = now.toISOString().slice(0, 10);
  const last = db.prepare("SELECT value FROM profile WHERE key = 'last_weekly'").get()?.value;
  if (last === key) return;
  db.prepare("INSERT INTO profile (key, value) VALUES ('last_weekly', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key);
  const open = reminders().length;
  const text = open
    ? 'Gesundheitsportal: Wochenauswertung ist bereit und es gibt offene Erinnerungen. Bitte Portal öffnen.'
    : 'Gesundheitsportal: Wochenauswertung ist bereit. Bitte Portal öffnen.';
  notify(text).catch(() => {});
}
setInterval(weeklyTick, 60 * 60 * 1000);

// ---- Statische Oberfläche: gebaute React-App (dist) und Druckseite (public) ----
app.use(express.static(path.resolve('dist')));
app.use(express.static(path.resolve('public')));

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, '0.0.0.0', () => console.log(`Gesundheitsportal läuft auf Port ${port}`));
// Ein grosser Apple-Health-Export braucht über eine langsame Verbindung länger als die üblichen 5 Minuten
server.requestTimeout = 60 * 60 * 1000;
