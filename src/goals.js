// Persönliche Ziele mit Fortschritt. Die Zahlen wählt die Person selbst, das Portal empfiehlt keine.
import express from 'express';
import { db } from './db.js';
import { addDays, localNow } from './calendar.js';
import { appleSpan, loadDays, mean, round } from './day-values.js';
import { loseView } from './lose.js';

export const WINDOW = 7; // Tage
export const MIN_DAYS = 3;
// range fängt nur Tippfehler ab. mode: way = Weg vom Start zum Ziel, mean = Durchschnitt pro Tag, sum = Summe der 7 Tage.
// whole: Der letzte Tag mit Apple-Daten zählt nicht, er ist meist noch unvollständig.
export const GOALS = {
  gewicht: { parameter: 'Gewicht', unit: 'kg', digits: 1, range: [30, 300], mode: 'way' },
  schritte: { parameter: 'Schritte', unit: 'Schritte', digits: 0, range: [500, 60000], mode: 'mean', whole: true },
  schlaf: { parameter: 'Schlaf', unit: 'Std.', digits: 1, range: [3, 14], mode: 'mean' },
  training: { parameter: 'Trainingsminuten', unit: 'min', digits: 0, range: [10, 2000], mode: 'sum', whole: true },
};
const isNumber = (x) => typeof x === 'number' && Number.isFinite(x);

// Liefert { goal } oder { error }
export function cleanGoal(metric, body) {
  if (!Object.hasOwn(GOALS, metric)) return { error: 'Dieses Ziel gibt es nicht.' };
  const { range: [lo, hi], unit, digits, mode } = GOALS[metric];
  const ok = (x) => isNumber(x) && x >= lo && x <= hi;
  const { target, start } = body || {};
  if (!ok(target)) return { error: `Das Ziel muss eine Zahl zwischen ${lo} und ${hi} ${unit} sein.` };
  const goal = { metric, target: round(target, digits), start_value: null };
  if (mode !== 'way') return { goal };
  if (!ok(start)) return { error: `Das Startgewicht muss eine Zahl zwischen ${lo} und ${hi} ${unit} sein.` };
  goal.start_value = round(start, digits);
  if (goal.start_value === goal.target) return { error: 'Start und Ziel sind gleich.' };
  return { goal };
}

// Abgerundet, damit 100 % erst dasteht, wenn das Ziel erreicht ist
const percent = (x) => Math.max(0, Math.min(100, Math.floor(x * 100 + 1e-9)));

// data: { days, first, last } aus loadDays
export function goalView(goal, { days, first, last }, today) {
  const def = GOALS[goal.metric];
  const { parameter, unit, digits, mode } = def;
  const values = days[parameter];
  const out = { ...goal, parameter, unit, mode, now: null, percent: null, reached: false, from: null, to: null, days: 0, missing: null };

  if (mode === 'way') {
    const day = [...values.keys()].filter((d) => d <= today).sort().at(-1);
    if (!day) return { ...out, missing: 'Noch kein Gewicht erfasst.' };
    const now = round(values.get(day), digits);
    const way = (goal.start_value - now) / (goal.start_value - goal.target);
    return { ...out, now, to: day, days: 1, percent: percent(way), reached: way >= 1 };
  }

  if (!last) return { ...out, missing: `Noch keine Werte für ${parameter} aus Apple Health.` };
  out.to = def.whole ? addDays(last, -1) : last;
  out.from = addDays(out.to, 1 - WINDOW);
  const used = [...values].filter(([d]) => d >= out.from && d <= out.to).map(([, v]) => v);
  out.days = used.length;
  if (mode === 'sum' && first > out.from) return { ...out, missing: `Noch keine ${WINDOW} ganzen Tage mit Apple-Daten.` };
  if (used.length < (mode === 'sum' ? 1 : MIN_DAYS)) return { ...out, missing: mode === 'sum' ? 'Keine Trainingsminuten in diesen 7 Tagen.' : `Zu wenige Tage mit Werten, nötig sind ${MIN_DAYS}.` };
  out.now = round(mode === 'sum' ? used.reduce((a, b) => a + b, 0) : mean(used), digits);
  out.percent = percent(out.now / goal.target);
  out.reached = out.now >= goal.target;
  return out;
}

function listGoals() {
  const today = localNow().slice(0, 10);
  const goals = db.prepare('SELECT metric, target, start_value, start_day FROM goals').all();
  const { last } = appleSpan(today);
  // Ein Gewicht darf älter sein, die übrigen Ziele brauchen nur die letzten Tage vor dem letzten Import
  const data = loadDays(last ? addDays(last, -WINDOW) : today, today);
  const weight = latestWeight(today);
  if (weight) data.days.Gewicht = new Map([[weight.day, weight.value]]);
  const height = Number(db.prepare("SELECT value FROM profile WHERE key = 'height_cm'").get()?.value) || null;
  const order = Object.keys(GOALS);
  const lose = loseView();
  return {
    goals: goals.sort((a, b) => order.indexOf(a.metric) - order.indexOf(b.metric)).map((g) => goalView(g, data, today)),
    weight: weight && { day: weight.day, value: round(weight.value, 1) },
    height,
    lose: lose.lose ? { protein: lose.protein, status: lose.status, plate: lose.plate, last: lose.last } : null,
  };
}

function latestWeight(today) {
  const { day } = db.prepare(`
    SELECT MAX(day) AS day FROM (
      SELECT measured_on AS day FROM measurements WHERE source = 'apple' AND parameter = 'Gewicht' AND value IS NOT NULL
      UNION ALL SELECT substr(at, 1, 10) FROM entries WHERE kind = 'vital' AND name = 'Gewicht'
    ) WHERE day <= ?`).get(today);
  const value = day && loadDays(day, day).days.Gewicht.get(day);
  return value ? { day, value } : null;
}

export const goalsRouter = express.Router();
goalsRouter.get('/goals', (req, res) => res.json(listGoals()));

// Ein Ziel je Messgrösse: anlegen oder ändern
goalsRouter.put('/goals/:metric', express.json({ limit: '1kb' }), (req, res) => {
  const { goal, error } = cleanGoal(req.params.metric, req.body);
  if (error) return res.status(400).json({ error });
  const old = db.prepare('SELECT start_value, start_day FROM goals WHERE metric = ?').get(goal.metric);
  const start_day = old && old.start_value === goal.start_value ? old.start_day : localNow().slice(0, 10);
  db.prepare(`
    INSERT INTO main.goals (metric, target, start_value, start_day, person_id) VALUES (@metric, @target, @start_value, @start_day, person())
    ON CONFLICT(person_id, metric) DO UPDATE SET target = excluded.target, start_value = excluded.start_value, start_day = excluded.start_day
  `).run({ ...goal, start_day });
  res.json(listGoals());
});

goalsRouter.delete('/goals/:metric', (req, res) => {
  db.prepare('DELETE FROM main.goals WHERE person_id = person() AND metric = ?').run(req.params.metric);
  res.json(listGoals());
});
