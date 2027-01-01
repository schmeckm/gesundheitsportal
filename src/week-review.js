// Wochenrückblick: Schlaf, Bewegung, Gewicht und Befinden einer Woche gegen die Woche davor.
// Eine Woche geht von Sonntag bis Samstag, damit am Sonntag alle sieben Tage vorbei sind. Nichts wird gespeichert:
// Kommen später Werte dazu, stimmt auch ein älterer Rückblick.
import express from 'express';
import { db } from './db.js';
import { addDays, localNow } from './calendar.js';
import { isDay } from './trends.js';
import { FEELINGS, loadDays, mean, round } from './day-values.js';

// min: Tage mit Werten, die jede Woche mindestens braucht. whole und sum wie in goals.js
export const ROWS = [
  { parameter: 'Schlaf', group: 'Schlaf', unit: 'Std.', digits: 1, min: 3 },
  { parameter: 'Schritte', group: 'Bewegung', unit: 'pro Tag', digits: 0, min: 3, whole: true },
  { parameter: 'Trainingsminuten', group: 'Bewegung', unit: 'min', digits: 0, min: 1, whole: true, sum: true },
  { parameter: 'Gewicht', group: 'Gewicht', unit: 'kg', digits: 1, min: 1 },
  ...Object.keys(FEELINGS).map((parameter) => ({ parameter, group: 'Befinden', unit: 'von 5', digits: 1, min: 3 })),
];

// Der letzte Samstag vor heute
export function latestEnd(today) {
  return addDays(today, -new Date(`${today}T00:00:00Z`).getUTCDay() - 1);
}

function side({ parameter, digits, min, whole, sum }, { days, first, last }, [from, to]) {
  const used = [...days[parameter]].filter(([d]) => d >= from && d <= to && !(whole && d >= last)).map(([, v]) => v);
  // Eine Summe stimmt nur, wenn die Apple-Daten die ganze Woche abdecken
  const covered = !sum || (first <= from && last > to);
  const value = used.length >= min && covered ? round(sum ? used.reduce((a, b) => a + b, 0) : mean(used), digits) : null;
  return { days: used.length, value, ...(used.length > 0 && !covered && { partial: true }) };
}

export function weekReview(data, end) {
  const week = [addDays(end, -6), end];
  const before = [addDays(end, -13), addDays(end, -7)];
  const rows = ROWS.map((r) => {
    const a = side(r, data, before);
    const b = side(r, data, week);
    // Aus den gerundeten Werten, damit die angezeigte Rechnung aufgeht
    return { parameter: r.parameter, group: r.group, unit: r.unit, min: r.min, sum: !!r.sum, before: a, now: b, diff: a.value == null || b.value == null ? null : round(b.value - a.value, r.digits) };
  });
  return { week, before, rows, any: rows.some((r) => r.now.value != null) };
}

// Bis heute laden: Erst ein Apple-Wert nach dem Samstag zeigt, dass der Samstag vollständig ist
const review = (end, today) => weekReview(loadDays(addDays(end, -13), today), end);

const SEEN = 'rueckblick_gesehen';
// Für die To-do-Liste: gibt es einen neuen Rückblick mit Werten, der noch nicht geöffnet wurde?
export function reviewWaiting(today) {
  const end = latestEnd(today);
  if (db.prepare('SELECT value FROM profile WHERE key = ?').get(SEEN)?.value >= end) return false;
  return review(end, today).any;
}

export const weekReviewRouter = express.Router();
const todayHere = () => localNow().slice(0, 10);

weekReviewRouter.get('/week-review', (req, res) => {
  const today = todayHere();
  const latest = latestEnd(today);
  const end = req.query.end === undefined ? latest : String(req.query.end);
  if (!isDay(end) || end < '1900' || end > latest || latestEnd(addDays(end, 1)) !== end) return res.status(400).json({ error: 'Diese Woche gibt es nicht.' });
  res.json({ ...review(end, today), latest });
});

weekReviewRouter.put('/week-review/seen', (req, res) => {
  db.prepare('INSERT INTO main.profile (key, value, person_id) VALUES (?, ?, person()) ON CONFLICT(person_id, key) DO UPDATE SET value = excluded.value').run(SEEN, latestEnd(todayHere()));
  res.json({ ok: true });
});
