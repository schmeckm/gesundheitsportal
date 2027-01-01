import express from 'express';
import { db } from './db.js';
import { localNow } from './calendar.js';
import { preventionTodo } from './prevention.js';
import { reviewWaiting } from './week-review.js';

// To-dos auf der Übersicht. Alles leitet sich aus vorhandenen Daten ab, gespeichert wird nur «Habe ich keine».
// none: Diesen Punkt kann man als «keine» abhaken, sonst würde das Profil ohne Diagnose nie vollständig.
const entered = (name, like = name) => `SELECT 1 FROM entries WHERE kind = 'vital' AND name = '${name}' UNION ALL SELECT 1 FROM measurements WHERE parameter LIKE '${like}'`;
const STEPS = [
  { key: 'groesse', sql: "SELECT 1 FROM profile WHERE key = 'height_cm'" },
  { key: 'gewicht', sql: entered('Gewicht') },
  { key: 'blutdruck', sql: entered('Blutdruck', 'Blutdruck%') },
  { key: 'befund', sql: "SELECT 1 FROM documents WHERE status = 'done' UNION ALL SELECT 1 FROM measurements WHERE source != 'apple'" },
  { key: 'historie', sql: 'SELECT 1 FROM diagnoses', none: true },
  { key: 'medikamente', sql: 'SELECT 1 FROM medications UNION ALL SELECT 1 FROM intakes', none: true },
];
const flag = (key) => `todo_keine_${key}`;
const exists = (sql, ...args) => !!db.prepare(`SELECT 1 FROM (${sql}) LIMIT 1`).get(...args);

export function todo(today = localNow().slice(0, 10)) {
  // Reihenfolge wie in der Prüfansicht
  const review = db.prepare("SELECT id, origin FROM documents WHERE status = 'review' ORDER BY doc_date DESC, id DESC").all();
  const single = review.filter((d) => d.origin !== 'ornament');
  return {
    review: { count: single.length, first: single[0]?.id ?? null, ornament: review.length - single.length },
    profile: STEPS.map(({ key, sql, none }) => {
      const filled = exists(sql);
      const marked = !filled && !!none && exists('SELECT 1 FROM profile WHERE key = ?', flag(key));
      return { key, done: filled || marked, none: marked, can_none: !!none };
    }),
    prevention: preventionTodo(today),
    week_review: reviewWaiting(today),
    planned: exists('SELECT 1 FROM checkups WHERE done_on IS NULL AND due_on >= ?', today),
  };
}

export const todoRouter = express.Router();
todoRouter.get('/todo', (req, res) => res.json(todo()));

// { "none": true } = «Habe ich keine», false nimmt es zurück
todoRouter.put('/todo/:key', express.json({ limit: '1kb' }), (req, res) => {
  const step = STEPS.find((s) => s.key === req.params.key);
  if (!step?.none || typeof req.body?.none !== 'boolean') return res.status(400).json({ error: 'Das lässt sich nicht abhaken.' });
  if (req.body.none) db.prepare("INSERT INTO main.profile (key, value, person_id) VALUES (?, '1', person()) ON CONFLICT(person_id, key) DO NOTHING").run(flag(step.key));
  else db.prepare('DELETE FROM main.profile WHERE person_id = person() AND key = ?').run(flag(step.key));
  res.json(todo());
});
