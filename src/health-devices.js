import crypto from 'node:crypto';
import express from 'express';
import { db } from './db.js';

const hash = token => crypto.createHash('sha256').update(token).digest('hex');

// Einzige Abfrage ohne Sitzung. Liefert nur das Ziel für den Schreibzugriff.
export function destination(header) {
  const match = /^Bearer +(ha_[0-9a-f]{64})$/i.exec(header || '');
  if (!match) return null;
  return db.prepare('SELECT id, person_id FROM main.health_devices WHERE token_hash=?').get(hash(match[1]));
}

// Nur feste Fehlerkategorien und Zähler, keine Messwerte, Header oder Rohdaten.
export const recordSync = db.transaction((channel, device, imported, ignored, kept, issue = null) => {
  const now = Date.now();
  db.prepare(`INSERT INTO main.health_syncs
    (person_id, channel, device_id, at_ms, imported, ignored, protected_count, issue)
    VALUES (person(),?,?,?,?,?,?,?)`).run(channel, device, now, imported, ignored, kept, issue);
  db.prepare(`DELETE FROM main.health_syncs WHERE person_id=person() AND id IN
    (SELECT id FROM health_syncs ORDER BY id DESC LIMIT -1 OFFSET 30)`).run();
  if (device && imported) db.prepare('UPDATE main.health_devices SET last_success=? WHERE person_id=person() AND id=?').run(now, device);
});

const overdue = () => Date.now() - 48 * 3600000;

export function deviceReminder() {
  const late = db.prepare('SELECT 1 FROM health_devices WHERE coalesce(last_success, created_at) < ? LIMIT 1').get(overdue());
  return late ? 'Health Auto Export hat für mindestens ein Gerät seit über 48 Stunden keine Werte übernommen. Bitte unter «Konto und Daten» das Importprotokoll prüfen.' : null;
}

function overview() {
  return {
    devices: db.prepare('SELECT id,name,preferred,created_at,last_success,coalesce(last_success,created_at) < ? AS late FROM health_devices ORDER BY id').all(overdue()),
    history: db.prepare('SELECT * FROM health_syncs ORDER BY id DESC LIMIT 30').all(),
    path: '/api/import/apple',
  };
}

export function deviceRoutes(app) {
  const route = '/api/account/health-devices';
  app.use(route, (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.care || req.person !== req.account) return res.status(403).json({ error: 'Nur im eigenen Konto verfügbar.' });
    next();
  });
  app.get(route, (req, res) => res.json(overview()));
  app.post(route, express.json({ limit: '2kb' }), (req, res) => {
    const { action, id } = req.body || {};
    if (!['add', 'rotate', 'remove', 'prefer', 'normal'].includes(action)) return res.status(400).json({ error: 'Unbekannte Aktion.' });
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (action === 'add') {
      if (!name || name.length > 60) return res.status(400).json({ error: 'Bitte einen Gerätenamen mit 1 bis 60 Zeichen eingeben.' });
      if (db.prepare('SELECT 1 FROM health_devices WHERE name=?').get(name)) return res.status(409).json({ error: 'Gerätename bereits vergeben.' });
    } else if (!Number.isSafeInteger(id) || !db.prepare('SELECT 1 FROM health_devices WHERE id=?').get(id)) {
      return res.status(404).json({ error: 'Gerät nicht gefunden.' });
    }
    const token = ['add', 'rotate'].includes(action) ? 'ha_' + crypto.randomBytes(32).toString('hex') : undefined;
    db.transaction(() => {
      if (action === 'add') db.prepare('INSERT INTO main.health_devices(person_id,name,token_hash,created_at) VALUES(person(),?,?,?)').run(name, hash(token), Date.now());
      if (action === 'rotate') db.prepare('UPDATE main.health_devices SET token_hash=? WHERE person_id=person() AND id=?').run(hash(token), id);
      if (action === 'remove') db.prepare('DELETE FROM main.health_devices WHERE person_id=person() AND id=?').run(id);
      if (action === 'prefer') db.prepare('UPDATE main.health_devices SET preferred=0 WHERE person_id=person()').run();
      if (action === 'prefer' || action === 'normal') db.prepare('UPDATE main.health_devices SET preferred=? WHERE person_id=person() AND id=?').run(Number(action === 'prefer'), id);
      const field = { add: 'verbunden', rotate: 'Schlüssel erneuert', remove: 'entfernt', prefer: 'bevorzugt', normal: 'Priorität entfernt' }[action];
      db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('import','Gerät',?,'manuell',person())").run(field);
    })();
    res.json({ ...overview(), token });
  });
}
