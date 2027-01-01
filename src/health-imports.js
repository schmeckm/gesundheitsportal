import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { readExport, AppleHealthError } from './apple-health.js';
import { parseLive, validToken } from './apple-auto.js';
import { db, OWNER, asPerson, isOwner } from './db.js';
import { suggestProfile } from './profile.js';
import { deviceRoutes, destination, recordSync } from './health-devices.js';
import { currentImportToken } from './import-setup.js';

export function createHealthImports() {
  // ---- Apple Health ----
  const upsertApple = db.prepare(`
    INSERT INTO main.measurements (measured_on, parameter, value, unit, source, person_id, health_channel, health_device)
    VALUES (?, ?, ?, ?, 'apple', person(), ?, ?)
    ON CONFLICT(person_id, parameter, measured_on) WHERE source = 'apple'
    DO UPDATE SET value = excluded.value, unit = excluded.unit,
      health_channel = excluded.health_channel, health_device = excluded.health_device
    WHERE measurements.health_locked = 0 AND (
      measurements.health_device IS excluded.health_device OR NOT EXISTS (
        SELECT 1 FROM health_devices WHERE preferred=1 AND id=measurements.health_device
      )
    )
  `);

  function receive(req, res, channel, device = null) {
    let result;
    try {
      result = parseLive(req.body, req.get('automation-period'));
    } catch (err) {
      if (!(err instanceof AppleHealthError)) throw err;
      const issue = /since last sync/i.test(req.get('automation-period') || '') ? 'partial' : 'format';
      recordSync(channel, device, 0, 0, 0, issue);
      return res.status(400).json({ error: err.message });
    }
    const imported = db.transaction(() => {
      let n = 0;
      for (const r of result.rows) n += upsertApple.run(r.day, r.parameter, r.value, r.unit, channel, device).changes;
      const auto = channel === 'auto' || channel === 'legacy';
      if (n) {
        db.prepare("INSERT INTO main.profile (key, value, person_id) VALUES (?, ?, person()) ON CONFLICT(person_id, key) DO UPDATE SET value = excluded.value")
          .run(auto ? 'apple_auto_last' : 'health_sync_last', new Date().toISOString());
        if (!auto) db.prepare("INSERT INTO main.audit_log (entity, parameter, field, new_value, source, person_id) VALUES ('import', 'Telefon', 'Import', ?, 'apple', person())")
          .run(`${n} Tageswerte`);
      }
      recordSync(channel, device, n, result.ignored + result.skipped.length, result.rows.length - n, result.rows.length ? null : 'empty');
      return n;
    })();
    const kept = result.rows.length - imported;
    res.json({ imported, ignored: result.ignored, skipped: result.skipped, ...(kept ? { protected: kept } : {}) });
  }

  function registerTokenImport(app) {
    // Vor dem Lesen prüfen und nach dem Upload erneut auf Widerruf prüfen.
    app.post('/api/import/apple', (req, res) => {
      const header = req.headers.authorization;
      const device = destination(header);
      const token = device ? null : currentImportToken();
      if (!device && !token && !/^Bearer +ha_/i.test(header || '')) return res.status(403).json({ error: 'Der automatische Import ist nicht eingerichtet.' });
      const deny = () => res.status(401).json({ error: 'Falscher Import-Schlüssel' });
      if (!device && !validToken(header, token)) return deny();
      express.json({ limit: '5mb' })(req, res, (err) => {
        if (device ? destination(header)?.id !== device.id : !validToken(header, currentImportToken())) return deny();
        asPerson(device?.person_id ?? OWNER, () => {
          const channel = device ? 'auto' : 'legacy';
          if (!err) return receive(req, res, channel, device?.id ?? null);
          const large = err.status === 413;
          recordSync(channel, device?.id ?? null, 0, 0, 0, large ? 'size' : 'json');
          res.status(err.status || 400).json({ error: large ? 'Die Sendung ist zu gross (höchstens 5 MB).' : 'Kein gültiges JSON' });
        });
      });
    });
  }

  function registerSessionImports(app) {
    deviceRoutes(app);
    app.get('/api/import/apple', (req, res) => {
      const last = db.prepare("SELECT value FROM profile WHERE key = 'apple_auto_last'").get()?.value;
      const active = (isOwner() && !!currentImportToken()) || !!db.prepare('SELECT 1 FROM health_devices LIMIT 1').get();
      res.json({ active, last: last || null });
    });

    app.get('/api/import/health', (req, res) => {
      const last = db.prepare("SELECT value FROM profile WHERE key = 'health_sync_last'").get()?.value;
      res.json({ last: last || null });
    });

    app.post('/api/import/health', express.json({ limit: '5mb' }), (req, res) => {
      const channel = ['healthkit', 'connect'].includes(req.body?.channel) ? req.body.channel : 'phone';
      receive(req, res, channel);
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
      let imported = 0;
      db.transaction(() => {
        for (const r of rows) {
          if (!upsertApple.run(r.day, r.parameter, r.value, r.unit, 'file', null).changes) continue;
          imported++;
          const s = summary.get(r.parameter) || { parameter: r.parameter, days: 0, from: r.day, to: r.day };
          s.days++;
          if (r.day < s.from) s.from = r.day;
          if (r.day > s.to) s.to = r.day;
          summary.set(r.parameter, s);
        }
        db.prepare("INSERT INTO main.audit_log (entity, parameter, field, new_value, source, person_id) VALUES ('import', 'Apple Health', 'Import', ?, 'apple', person())")
          .run(`${imported} Tageswerte`);
        recordSync('file', null, imported, ignored, rows.length - imported);
      })();
      return { imported, ignored, ...(rows.length > imported ? { protected: rows.length - imported } : {}), parameters: [...summary.values()].sort((a, b) => a.parameter.localeCompare(b.parameter, 'de')), profile: suggestProfile(profile) };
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
      recordSync('file', null, 0, 0, 0, 'file');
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
