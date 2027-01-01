// Automatischer Import je Gerät. Der Weg ist für alle Quellen gleich: Schlüssel prüfen, lesen, in einem Zug speichern, im Verlauf festhalten.
// Eine Quelle ist ein Eintrag in SOURCES. Sie macht aus ihrem Format { rows, workouts, ignored, skipped }, siehe parseLive.
// Eine eigene iPhone-App mit HealthKit bräuchte nur einen weiteren Eintrag.
import crypto from 'node:crypto';
import express from 'express';
import { db, asPerson } from './db.js';
import { AppleHealthError } from './apple-health.js';
import { parseLive } from './apple-auto.js';
import { attemptLimiter } from './protection.js';

export const SOURCES = {
  'health-auto-export': { read: (req) => parseLive(req.body, req.get('automation-period')) },
};
const LIMIT = '10mb';
const MAX_DEVICES = 10;
const KEEP_RUNS = 200;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const newToken = () => `gp_${crypto.randomBytes(32).toString('base64url')}`;

// Gleicher Tag und gleicher Wert zählt nicht noch einmal. Eine wiederholte Sendung ändert deshalb nichts.
const find = db.prepare("SELECT value, unit FROM main.measurements WHERE person_id = person() AND parameter = ? AND measured_on = ? AND source = 'apple'");
const upsert = db.prepare(`
  INSERT INTO main.measurements (measured_on, parameter, value, unit, source, device, raw_value, person_id)
  VALUES (@day, @parameter, @value, @unit, 'apple', @device, @raw, person())
  ON CONFLICT(person_id, parameter, measured_on) WHERE source = 'apple'
  DO UPDATE SET value = excluded.value, unit = excluded.unit, device = excluded.device, raw_value = excluded.raw_value
`);
const findWorkout = db.prepare('SELECT name, started_at, ended_at, minutes, energy_kcal, distance_km, avg_hr, max_hr FROM main.workouts WHERE person_id = person() AND external_id = ?');
const COLS = ['name', 'started_at', 'ended_at', 'minutes', 'energy_kcal', 'distance_km', 'avg_hr', 'max_hr'];
const upsertWorkout = db.prepare(`
  INSERT INTO main.workouts (external_id, ${COLS.join(', ')}, device, person_id) VALUES (@external_id, ${COLS.map((c) => `@${c}`).join(', ')}, @device, person())
  ON CONFLICT(person_id, external_id) DO UPDATE SET ${[...COLS, 'device'].map((c) => `${c} = excluded.${c}`).join(', ')}
`);

// Alles oder nichts, in der Akte der aktuellen Person
export const storeImport = db.transaction(({ rows, workouts = [] }) => {
  const n = { added: 0, changed: 0, same: 0 };
  const count = (old, equal) => { if (!old) n.added++; else if (equal) n.same++; else n.changed++; return !old || !equal; };
  for (const r of rows) {
    const old = find.get(r.parameter, r.day);
    if (count(old, old?.value === r.value && old?.unit === r.unit)) upsert.run({ device: null, raw: null, ...r });
  }
  for (const w of workouts) {
    const old = findWorkout.get(w.external_id);
    if (count(old, old && COLS.every((c) => old[c] === w[c]))) upsertWorkout.run(w);
  }
  if (rows.length || workouts.length) {
    db.prepare("INSERT INTO main.profile (key, value, person_id) VALUES ('apple_auto_last', ?, person()) ON CONFLICT(person_id, key) DO UPDATE SET value = excluded.value").run(new Date().toISOString());
    applyRetention();
  }
  return n;
});

// Auf Wunsch nur die letzten Jahre an Tageswerten behalten. Befunde und eigene Einträge betrifft das nie.
export const RETENTION = [1, 2, 5, 10];
export function applyRetention() {
  const years = Number(db.prepare("SELECT value FROM profile WHERE key = 'retention_years'").get()?.value);
  if (!RETENTION.includes(years)) return 0;
  const before = `-${years} years`;
  return db.prepare("DELETE FROM main.measurements WHERE person_id = person() AND source = 'apple' AND measured_on < date('now', ?)").run(before).changes
    + db.prepare("DELETE FROM main.workouts WHERE person_id = person() AND substr(started_at, 1, 10) < date('now', ?)").run(before).changes;
}

function logRun(device, run) {
  db.prepare(`INSERT INTO main.import_runs (device_id, at, ok, added, changed, same, failed, skipped, error, person_id)
    VALUES (@device, @at, @ok, @added, @changed, @same, @failed, @skipped, @error, person())`)
    .run({ device, at: Date.now(), ok: 1, added: 0, changed: 0, same: 0, failed: 0, skipped: null, error: null, ...run });
  db.prepare('DELETE FROM main.import_runs WHERE person_id = person() AND id NOT IN (SELECT id FROM main.import_runs WHERE person_id = person() ORDER BY id DESC LIMIT ?)').run(KEEP_RUNS);
}

// Vor der Prüfung der Sitzung einbinden: Die App kann sich nicht anmelden, es zählt nur der Schlüssel des Geräts.
// Er kann nur in die Akte schreiben, für die er erstellt wurde, und nichts lesen.
export function importRoute(app) {
  const wrong = attemptLimiter({ max: 20, windowMs: 15 * 60 * 1000 });
  app.post('/api/v1/import/:source', (req, res, next) => {
    const source = Object.hasOwn(SOURCES, req.params.source) ? SOURCES[req.params.source] : null;
    if (!source) return res.status(404).json({ error: 'Unbekannte Quelle' });
    if (wrong.full(req.ip)) return res.status(429).json({ error: 'Zu viele Versuche mit falschem Schlüssel. Bitte 15 Minuten warten.' });
    const token = /^Bearer +(\S+)$/i.exec(req.headers.authorization || '')?.[1] || req.get('x-api-key') || '';
    const device = token && db.prepare('SELECT id, person_id FROM main.import_devices WHERE token_hash = ?').get(sha256(token));
    if (!device) {
      wrong.take(req.ip);
      return res.status(401).json({ error: 'Der Schlüssel ist falsch oder wurde gesperrt.' });
    }
    req.device = device;
    req.source = source;
    const fail = (status, error) => {
      asPerson(device.person_id, () => logRun(device.id, { ok: 0, error }));
      res.status(status).json({ error });
    };
    req.fail = fail;
    // Eigene Fehlerantwort, denn die übliche Meldung enthielte Teile des Inhalts und landete im Log
    express.json({ limit: LIMIT })(req, res, (err) => {
      if (!err) return next();
      if (err.type === 'request.aborted') return fail(400, 'Die Übertragung wurde unterbrochen. Die App versucht es beim nächsten Mal wieder.');
      fail(err.status || 400, err.status === 413 ? 'Die Sendung ist zu gross (höchstens 10 MB). Bitte «Batch Requests» einschalten oder einen kürzeren Zeitraum wählen.' : 'Kein gültiges JSON');
    });
  }, (req, res) => {
    let data;
    try {
      data = req.source.read(req);
    } catch (err) {
      if (err instanceof AppleHealthError) return req.fail(400, err.message);
      console.error('Import: unerwarteter Aufbau', err.name); // ohne Meldung, sie könnte Werte enthalten
      return req.fail(400, 'Die Sendung hat einen unbekannten Aufbau.');
    }
    const result = asPerson(req.device.person_id, () => {
      db.prepare('UPDATE main.import_devices SET last_used_at = ? WHERE id = ?').run(Date.now(), req.device.id);
      const n = storeImport(data);
      // Der Verbindungstest schickt eine leere Sendung und soll den Verlauf nicht füllen
      if (data.rows.length || data.workouts.length || data.ignored || data.skipped.length) logRun(req.device.id, { ...n, failed: data.ignored, skipped: data.skipped.length ? data.skipped.join(', ').slice(0, 1000) : null });
      return n;
    });
    res.json({ ok: true, added: result.added, changed: result.changed, duplicates: result.same, failed: data.ignored, skipped: data.skipped });
  });
}

const view = () => ({
  devices: db.prepare('SELECT id, name, created_at, rotated_at, last_used_at FROM import_devices ORDER BY id').all(),
  runs: db.prepare('SELECT r.id, d.name AS device, r.at, r.ok, r.added, r.changed, r.same, r.failed, r.skipped, r.error FROM import_runs r LEFT JOIN import_devices d ON d.id = r.device_id ORDER BY r.id DESC LIMIT 30').all().map((r) => ({ ...r, ok: !!r.ok })),
  totals: db.prepare('SELECT COALESCE(SUM(added), 0) AS added, COALESCE(SUM(changed), 0) AS changed, COALESCE(SUM(same), 0) AS same, COALESCE(SUM(failed), 0) AS failed, COALESCE(SUM(1 - ok), 0) AS errors FROM import_runs').get(),
  last_ok: db.prepare('SELECT MAX(at) AS at FROM import_runs WHERE ok = 1').get().at,
  values: db.prepare("SELECT COUNT(*) AS n FROM measurements WHERE source = 'apple'").get().n,
  retention: db.prepare("SELECT value FROM profile WHERE key = 'retention_years'").get()?.value || '',
});

export function importDeviceRoutes(app, confirmPassword) {
  const json = express.json({ limit: '1kb' });
  const log = (field, name) => db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('import', ?, ?, 'manuell', person())").run(name, field);
  const device = (req, res) => {
    const d = db.prepare('SELECT id, name FROM import_devices WHERE id = ?').get(req.params.id);
    if (!d) res.status(404).json({ error: 'Gerät nicht gefunden' });
    return d;
  };
  app.get('/api/import/devices', (req, res) => res.json(view()));
  app.post('/api/import/devices', json, (req, res) => {
    const name = String(req.body?.name || '').replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, 60) || 'iPhone';
    if (db.prepare('SELECT COUNT(*) AS n FROM import_devices').get().n >= MAX_DEVICES) return res.status(409).json({ error: `Höchstens ${MAX_DEVICES} Geräte. Entferne zuerst eines, das du nicht mehr brauchst.` });
    const token = newToken();
    const id = db.prepare('INSERT INTO main.import_devices (name, token_hash, created_at, person_id) VALUES (?, ?, ?, person())').run(name, sha256(token), Date.now()).lastInsertRowid;
    log('Gerät verbunden', name);
    res.json({ id: Number(id), name, token, ...view() });
  });
  app.post('/api/import/devices/:id/rotate', json, (req, res) => {
    const d = device(req, res);
    if (!d) return;
    const token = newToken();
    db.prepare('UPDATE main.import_devices SET token_hash = ?, rotated_at = ? WHERE id = ? AND person_id = person()').run(sha256(token), Date.now(), d.id);
    log('Schlüssel erneuert', d.name);
    res.json({ id: d.id, name: d.name, token, ...view() });
  });
  app.post('/api/import/devices/:id/delete', json, (req, res) => {
    const d = device(req, res);
    if (!d) return;
    db.prepare('DELETE FROM main.import_devices WHERE id = ? AND person_id = person()').run(d.id);
    log('Gerät gesperrt', d.name);
    res.json(view());
  });
  // Verkürzen löscht sofort, deshalb mit Passwort
  app.put('/api/import/retention', json, (req, res) => {
    const years = Number(req.body?.years) || 0;
    if (years && !RETENTION.includes(years)) return res.status(400).json({ error: 'Ungültige Anfrage' });
    if (years && !confirmPassword(req, res)) return;
    let deleted = 0;
    db.transaction(() => {
      if (years) db.prepare("INSERT INTO main.profile (key, value, person_id) VALUES ('retention_years', ?, person()) ON CONFLICT(person_id, key) DO UPDATE SET value = excluded.value").run(String(years));
      else db.prepare("DELETE FROM main.profile WHERE key = 'retention_years' AND person_id = person()").run();
      deleted = applyRetention();
      log(years ? `Aufbewahrung: ${years} ${years === 1 ? 'Jahr' : 'Jahre'}` : 'Aufbewahrung: unbegrenzt', 'Tageswerte');
    })();
    res.json({ deleted, ...view() });
  });
  app.get('/api/workouts', (req, res) => res.json(db.prepare('SELECT id, name, started_at, minutes, energy_kcal, distance_km, avg_hr, max_hr, device FROM workouts ORDER BY started_at DESC LIMIT 100').all()));
}
