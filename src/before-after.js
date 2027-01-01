// «Vorher und nachher»: Schlaf, Gewicht und Laborwerte vor und nach einem gewählten Tag.
// Reine Funktion ohne Datenbank. Sie beschreibt nur Unterschiede, ob etwas die Ursache ist oder gut, sagt sie nicht.
import { buildSeries, isDay } from './trends.js';

export const SPANS = [30, 90, 180, 365];
const DAY_MS = 86400000;
const shift = (day, n) => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;

// min = Tage mit Daten, die jede Seite mindestens braucht. Gewogen wird seltener als geschlafen.
export const DAILY = [
  { parameter: 'Schlaf', unit: 'Std.', digits: 1, min: 7, factors: { h: 1, min: 1 / 60 } },
  { parameter: 'Gewicht', unit: 'kg', digits: 1, min: 3, factors: { kg: 1, lb: 0.45359237, lbs: 0.45359237 } },
];
const count = (n) => `${n} ${n === 1 ? 'Tag' : 'Tage'} mit Daten`;
const within = (day, [from, to]) => day >= from && day <= to;

function compareDaily({ parameter, unit, digits, min, factors }, rows, ranges) {
  const days = new Map(); // mehrere Werte am selben Tag zählen als ein Tag
  for (const r of rows) {
    if (r.parameter !== parameter || r.value == null || !factors[r.unit]) continue;
    days.set(r.day, [...(days.get(r.day) || []), r.value * factors[r.unit]]);
  }
  const round = (x) => Number(x.toFixed(digits));
  const sides = ranges.map((range) => [...days].filter(([day]) => within(day, range)).map(([, v]) => mean(v)));
  const [before, after] = sides.map((v) => ({ days: v.length, mean: v.length >= min ? round(mean(v)) : null }));
  const missing = [['Davor', before], ['Danach', after]].filter(([, s]) => s.mean == null).map(([name, s]) => `${name} ${count(s.days)}, nötig sind ${min}.`);
  const out = { parameter, unit, before, after, diff: null, spread: null, missing };
  if (missing.length) return out;
  // Aus den gerundeten Werten, damit die angezeigte Rechnung aufgeht
  out.diff = round(after.mean - before.mean);
  // Übliche Abweichung einzelner Tage, um den jeweiligen Durchschnitt der Seite gerechnet
  const squares = sides.reduce((sum, v) => { const m = mean(v); return sum + v.reduce((a, x) => a + (x - m) ** 2, 0); }, 0);
  out.spread = round(Math.sqrt(squares / (sides[0].length + sides[1].length - 2)));
  return out;
}

const decimals = (x) => (String(x).split('.')[1] || '').length;

// Verglichen wird die letzte Messung davor mit der letzten danach, die übrigen stehen in more
function compareLab({ parameter, unit, points }, ranges) {
  const sides = ranges.map((range) => {
    const own = points.filter((p) => within(p.day, range));
    const day = own.at(-1)?.day;
    const same = (list) => [...new Map(list.map((p) => [`${p.day}|${p.sign || ''}${p.value ?? p.text}`, p])).values()]; // doppelt erfasst
    return { used: same(own.filter((p) => p.day === day)), more: same(own.filter((p) => p.day !== day)) };
  });
  const [before, after] = sides;
  const out = { parameter, unit, before, after, diff: null, missing: null };
  if (!before.used.length || !after.used.length) {
    out.missing = before.used.length ? 'Danach fehlt eine Messung.' : 'Davor fehlt eine Messung.';
  } else if (before.used.length > 1 || after.used.length > 1) {
    out.missing = 'Mehrere verschiedene Ergebnisse am selben Tag, deshalb kein Unterschied.';
  } else {
    const [a, b] = [before.used[0], after.used[0]];
    if (a.value == null || b.value == null || a.sign || b.sign) out.missing = 'Kein genauer Zahlenwert, deshalb kein Unterschied.';
    // Umgerechnete Werte haben mehr Stellen, als das Labor gemessen hat
    else if (a.original || b.original) out.diff = Number((b.value - a.value).toPrecision(3));
    else out.diff = Number((b.value - a.value).toFixed(Math.max(decimals(a.value), decimals(b.value))));
  }
  return out;
}

// daily: { day, parameter, value, unit } aus Apple Health und von Hand, labs: Zeilen aus measurements ohne Apple Health
export function beforeAfter({ daily, labs }, { day, span, today }) {
  const passed = Math.round((Date.parse(today) - Date.parse(day)) / DAY_MS);
  // Tageswerte: Ist der Zeitraum danach noch nicht vorbei, wird auch der davor kürzer. Sonst stünden 90 Tage gegen 20.
  // Der gewählte Tag selbst zählt nicht, er liegt auf der Grenze.
  const length = Math.min(span, passed);
  const dailyRanges = [[shift(day, -length), shift(day, -1)], [shift(day, 1), shift(day, length)]];
  // Labor: eine Blutentnahme am gewählten Tag gilt als Ausgangswert
  const labRanges = [[shift(day, 1 - span), day], [shift(day, 1), shift(day, span)]];

  const { series, textual } = buildSeries(labs);
  for (const t of textual) {
    if (!t.day) continue;
    let s = series.find((x) => x.parameter === t.parameter);
    if (!s) series.push(s = { parameter: t.parameter, unit: '', points: [] });
    s.points.push({ day: t.day, value: null, text: t.text });
    s.points.sort((a, b) => a.day.localeCompare(b.day));
  }
  const compared = series.map((s) => compareLab(s, labRanges)).sort((a, b) => a.parameter.localeCompare(b.parameter, 'de'));
  const any = compared.filter((l) => l.before.used.length || l.after.used.length);
  const both = (l) => l.before.used.length > 0 && l.after.used.length > 0;
  return {
    day,
    span,
    daily: { days: length, before: dailyRanges[0], after: dailyRanges[1], values: DAILY.map((d) => compareDaily(d, daily, dailyRanges)) },
    labs: {
      days: span, before: labRanges[0], after: labRanges[1], running: passed < span,
      values: any.filter(both), one_sided: any.filter((l) => !both(l)), outside: compared.length - any.length,
    },
  };
}

// Prüft die Auswahl aus der Adresse: { day, span } oder { error }
export function readChoice(query, today) {
  const day = String(query.day || '');
  const span = Number(query.days);
  if (!isDay(day) || day < '1900') return { error: 'Bitte ein gültiges Datum wählen.' };
  if (day >= today) return { error: 'Bitte einen Tag in der Vergangenheit wählen, sonst gibt es noch kein Danach.' };
  if (!SPANS.includes(span)) return { error: 'Bitte einen Zeitraum wählen.' };
  return { day, span };
}
