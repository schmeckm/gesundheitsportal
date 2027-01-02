// Zuschaltbare Funktionen für eine Akte. Alle sind aus und müssen von der Person selbst eingeschaltet werden.
// Pflegende dürfen sie nicht ändern, sonst bestimmt jemand anderes, wie die Akte aussieht.
import express from 'express';
import { db } from './db.js';
import { listMedications } from './reports.js';

export const FEATURES = {
  einfach: 'Einfache Startseite: vier grosse Kacheln und grössere Schrift',
  medikamente: 'Medikamente heute: aktuelle Präparate abhaken, wenn eingenommen',
  health_auto: 'Telefon-Daten automatisch abgleichen, wenn du die App öffnest (nur iPhone und Android-App)',
};

const on = () => new Set(db.prepare('SELECT feature FROM feature_switches WHERE on_off = 1').all().map((r) => r.feature));
const view = () => ({ features: Object.fromEntries(Object.keys(FEATURES).map((k) => [k, on().has(k)])), labels: FEATURES });

export const featuresRouter = express.Router();
const json = express.json({ limit: '2kb' });

featuresRouter.get('/features', (req, res) => res.json(view()));

// Heute: aktuelle Präparate und was heute schon eingetragen ist. Der Tag ist der lokale Kalendertag.
featuresRouter.get('/features/medikamente', (req, res) => {
  const day = new Date().toLocaleDateString('sv-SE');
  const meds = listMedications().filter((m) => m.status === 'aktuell').map((m) => ({ name: m.name, dose: m.dose || '' }));
  const taken = db.prepare('SELECT medication, taken_at FROM intakes WHERE substr(taken_at, 1, 10) = ? ORDER BY taken_at').all(day);
  res.json({ meds, taken });
});

featuresRouter.put('/features/:key', json, (req, res) => {
  if (req.care) return res.status(403).json({ error: 'Die Funktionen bestimmt die Person selbst.' });
  if (!(req.params.key in FEATURES)) return res.status(404).json({ error: 'Unbekannte Funktion.' });
  if (typeof req.body?.on !== 'boolean') return res.status(400).json({ error: 'on fehlt.' });
  db.prepare(`
    INSERT INTO main.feature_switches (feature, on_off, person_id) VALUES (?, ?, person())
    ON CONFLICT(person_id, feature) DO UPDATE SET on_off = excluded.on_off
  `).run(req.params.key, req.body.on ? 1 : 0);
  res.json(view());
});
