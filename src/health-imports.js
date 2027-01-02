import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { readExport, AppleHealthError } from './apple-health.js';
import { parseLive, validToken } from './apple-auto.js';
import { db, OWNER, asPerson, isOwner } from './db.js';
import { suggestProfile } from './profile.js';
import { currentImportToken } from './import-setup.js';

export function createHealthImports() {
  // ---- Apple Health ----
  const upsertApple = db.prepare(`
    INSERT INTO main.measurements (measured_on, parameter, value, unit, source, person_id)
    VALUES (?, ?, ?, ?, 'apple', person())
    ON CONFLICT(person_id, parameter, measured_on) WHERE source = 'apple'
    DO UPDATE SET value = excluded.value, unit = excluded.unit
  `);

  function registerTokenImport(app) {
    // ---- Automatischer Apple-Import (App Health Auto Export) ----
    // Die App kann sich nicht anmelden. Dieser eine Weg prüft deshalb statt der Sitzung den Import-Schlüssel,
    // und zwar bevor der Inhalt gelesen wird. Er kann nur Tageswerte der ersten Person schreiben, nichts lesen.
    app.post('/api/import/apple', (req, res, next) => {
      const token = currentImportToken();
      if (!token) return res.status(403).json({ error: 'Der automatische Import ist nicht eingerichtet.' });
      if (!validToken(req.headers.authorization, token)) return res.status(401).json({ error: 'Falscher Import-Schlüssel' });
      // Eigene Fehlerantwort, denn die übliche Meldung enthielte Teile des Inhalts und landete im Log
      express.json({ limit: '5mb' })(req, res, (err) => {
        if (!err) return next();
        res.status(err.status || 400).json({ error: err.status === 413 ? 'Die Sendung ist zu gross (höchstens 5 MB).' : 'Kein gültiges JSON' });
      });
    }, (req, res) => {
      let result;
      try {
        result = parseLive(req.body, req.get('automation-period'));
      } catch (err) {
        if (!(err instanceof AppleHealthError)) throw err;
        return res.status(400).json({ error: err.message });
      }
      asPerson(OWNER, db.transaction(() => {
        for (const r of result.rows) upsertApple.run(r.day, r.parameter, r.value, r.unit);
        if (result.rows.length) {
          db.prepare("INSERT INTO main.profile (key, value, person_id) VALUES ('apple_auto_last', ?, person()) ON CONFLICT(person_id, key) DO UPDATE SET value = excluded.value").run(new Date().toISOString());
        }
      }));
      res.json({ imported: result.rows.length, ignored: result.ignored, skipped: result.skipped });
    });
  }

  function registerSessionImports(app) {
    // Stand des automatischen Wegs, für die Karte «Apple Health importieren»
    app.get('/api/import/apple', (req, res) => {
      const last = db.prepare("SELECT value FROM profile WHERE key = 'apple_auto_last'").get()?.value;
      res.json({ active: !!currentImportToken() && isOwner(), last: last || null });
    });

    // Native App: HealthKit oder Health Connect liefern dasselbe Tagesformat wie Health Auto Export.
    // Anders als der Schlüsselweg gilt die Sitzung, und die Werte landen in der offenen Akte.
    app.get('/api/import/health', (req, res) => {
      const last = db.prepare("SELECT value FROM profile WHERE key = 'health_sync_last'").get()?.value;
      res.json({ last: last || null });
    });

    app.post('/api/import/health', express.json({ limit: '5mb' }), (req, res) => {
      let result;
      try {
        result = parseLive(req.body);
      } catch (err) {
        if (!(err instanceof AppleHealthError)) throw err;
        return res.status(400).json({ error: err.message });
      }
      db.transaction(() => {
        for (const r of result.rows) upsertApple.run(r.day, r.parameter, r.value, r.unit);
        if (result.rows.length) {
          db.prepare("INSERT INTO main.profile (key, value, person_id) VALUES ('health_sync_last', ?, person()) ON CONFLICT(person_id, key) DO UPDATE SET value = excluded.value").run(new Date().toISOString());
          db.prepare("INSERT INTO main.audit_log (entity, parameter, field, new_value, source, person_id) VALUES ('import', 'Telefon', 'Import', ?, 'apple', person())")
            .run(`${result.rows.length} Tageswerte`);
        }
      })();
      res.json({ imported: result.rows.length, ignored: result.ignored, skipped: result.skipped });
    });

    // ---- Apple-Health-Import als Datei (Zip oder XML aus "Alle Gesundheitsdaten exportieren") ----
    // Die Datei liegt nur während des Einlesens im Datenverzeichnis, denn /tmp ist im Container Arbeitsspeicher.
    const IMPORT_DIR = path.join(path.dirname(process.env.DB_PATH || './data/health.db'), 'import-tmp');
    const MAX_IMPORT_BYTES = 4 * 1024 ** 3;
    const clearImportDir = () => fs.rmSync(IMPORT_DIR, { recursive: true, force: true });
    clearImportDir(); // Rest eines abgebrochenen Imports
    let importing = false;

    const TOO_BIG = 'Die Datei ist zu gross (höchstens 4 GB).';

    // Nimmt die Datei entgegen und speichert die Tageswerte. Fehler kommen als AppleHealthError oder technischer Fehler zurück.
    async function importAppleFile(req) {
      fs.mkdirSync(IMPORT_DIR, { recursive: true, mode: 0o700 });
      const file = path.join(IMPORT_DIR, 'export');
      let size = 0;
      const limit = new Transform({
        transform(chunk, enc, cb) {
          size += chunk.length;
          cb(size > MAX_IMPORT_BYTES ? new AppleHealthError(TOO_BIG) : null, chunk);
        },
      });
      await pipeline(req, limit, fs.createWriteStream(file, { mode: 0o600 }));
      if (!size) throw new AppleHealthError('Keine Datei');

      const { rows, ignored, profile } = await readExport(file);
      if (!rows.length) throw new AppleHealthError('Der Export enthält keine passenden Werte (Schlaf, Ruhepuls, HRV, Schritte, Gewicht, aktive Energie, VO₂max, Trainingsminuten, Ernährung).');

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
        db.prepare("INSERT INTO main.audit_log (entity, parameter, field, new_value, source, person_id) VALUES ('import', 'Apple Health', 'Import', ?, 'apple', person())")
          .run(`${rows.length} Tageswerte`);
      })();
      return { imported: rows.length, ignored, parameters: [...summary.values()].sort((a, b) => a.parameter.localeCompare(b.parameter, 'de')), profile: suggestProfile(profile) };
    }

    app.post('/api/import/apple/file', async (req, res) => {
      const fail = (status, error) => res.status(status).set('Connection', 'close').json({ error });
      if (importing) return fail(409, 'Es läuft bereits ein Import. Bitte kurz warten.');
      if (Number(req.headers['content-length']) > MAX_IMPORT_BYTES) return fail(413, TOO_BIG);

      importing = true;
      let result;
      let error;
      try {
        result = await importAppleFile(req);
      } catch (err) {
        error = err;
      }
      // Erst aufräumen, dann antworten: Mit der Antwort ist die Datei weg und der nächste Import möglich.
      try {
        clearImportDir();
      } catch (err) {
        console.error('Apple-Health-Import: Export-Datei konnte nicht gelöscht werden:', err.code || err.message);
      }
      importing = false;

      if (res.destroyed) return; // Upload abgebrochen
      if (!error) return res.json(result);
      if (error instanceof AppleHealthError) {
        if (error.cause) console.error('Apple-Health-Import:', error.cause.message);
        return fail(400, error.message);
      }
      console.error('Apple-Health-Import fehlgeschlagen:', error.code || error.message);
      fail(500, error.code === 'ENOSPC' ? 'Zu wenig Speicherplatz für den Import.' : 'Der Import ist fehlgeschlagen.');
    });
  }

  return { registerTokenImport, registerSessionImports };
}
