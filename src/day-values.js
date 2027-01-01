// Tageswerte für Ziele und Wochenrückblick. Liest nur die Daten der angemeldeten Person und gibt nichts an die Anthropic-API.
import { db } from './db.js';

const METRICS = {
  Schlaf: { h: 1, min: 1 / 60 },
  Schritte: { Schritte: 1 },
  Trainingsminuten: { min: 1 },
  Gewicht: { kg: 1, lb: 0.45359237, lbs: 0.45359237 },
};
export const FEELINGS = { Energie: 'energie', Stimmung: 'stimmung', Konzentration: 'konzentration', Schlafgefühl: 'schlaf' };

export const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
export const round = (x, digits) => Number(x.toFixed(digits));

// rows: { day, parameter, value, unit }. Mehrere Werte am selben Tag zählen als ein Tag (Durchschnitt).
// Ergebnis: { Schlaf: Map(Tag -> Wert), … }
export function groupDays(rows) {
  const lists = Object.fromEntries([...Object.keys(METRICS), ...Object.keys(FEELINGS)].map((m) => [m, new Map()]));
  for (const { day, parameter, value, unit } of rows) {
    const factor = METRICS[parameter] ? METRICS[parameter][unit] : 1;
    if (!lists[parameter] || value == null || !factor) continue;
    lists[parameter].set(day, [...(lists[parameter].get(day) || []), value * factor]);
  }
  return Object.fromEntries(Object.entries(lists).map(([m, days]) => [m, new Map([...days].map(([d, v]) => [d, mean(v)]))]));
}

// first und last: erster und letzter Tag mit irgendeinem Apple-Wert. Der letzte ist meist der Tag des Imports,
// Schritte und Trainingsminuten sind dann noch unvollständig.
export function loadDays(from, to) {
  const names = Object.keys(METRICS);
  const rows = db.prepare(`
    SELECT measured_on AS day, parameter, value, unit FROM measurements
    WHERE source = 'apple' AND parameter IN (${names.map(() => '?').join(',')}) AND measured_on BETWEEN ? AND ?
    UNION ALL SELECT substr(at, 1, 10), name, value, unit FROM entries WHERE kind = 'vital' AND name = 'Gewicht' AND substr(at, 1, 10) BETWEEN ? AND ?
  `).all(...names, from, to, from, to);
  for (const c of db.prepare('SELECT * FROM checkins WHERE day BETWEEN ? AND ?').all(from, to)) {
    for (const [parameter, key] of Object.entries(FEELINGS)) rows.push({ day: c.day, parameter, value: c[key] });
  }
  return { days: groupDays(rows), ...appleSpan(to) };
}

export function appleSpan(to) {
  return db.prepare("SELECT MIN(measured_on) AS first, MAX(measured_on) AS last FROM measurements WHERE source = 'apple' AND measured_on <= ?").get(to);
}
