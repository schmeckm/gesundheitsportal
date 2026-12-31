// Zusammenhänge zwischen Apple-Tageswerten. Reine Funktionen ohne Datenbank, damit sie sich mit erfundenen Werten testen lassen.
//
// Verglichen wird nicht der rohe Wert, sondern die Abweichung vom eigenen Mittel der 29 Tage rundherum.
// Sonst würden zwei Werte, die sich beide langsam verändern (Jahreszeit, Fitness), immer zusammenhängen.
// Viele Vergleiche liefern leicht Zufallstreffer, deshalb wird die Schwelle nach Holm über alle Vergleiche einer Gruppe verschärft.

import { NUTRITION, NUTRITION_PARAMETERS } from './nutrition.js';

export const WINDOW_DAYS = 365;
export const MIN_DAYS = 30;
const HIGH_DAYS = 90;
const BASE_HALF = 14;
const BASE_MIN = 10;
const DAY_MS = 86400000;

// Reihenfolge: vorne eher Verhalten, hinten eher Reaktion des Körpers
const PARAMS = {
  Schlaf: { unit: 'Std.', digits: 1, more: 'mehr Schlaf', y: 'war dein Schlaf', up: 'länger', down: 'kürzer' },
  ...Object.fromEntries(NUTRITION.map(({ q, phrase }) => [q.parameter,
    { unit: q.unit, digits: 0, more: `höherer ${phrase}aufnahme`, y: `lag deine ${phrase}aufnahme`, up: 'höher', down: 'tiefer' }])),
  Schritte: { unit: 'Schritte', digits: 0, more: 'mehr Schritten', y: 'waren es', up: 'mehr', down: 'weniger' },
  'Aktive Energie': { unit: 'kcal', digits: 0, more: 'mehr aktiver Energie', y: 'lag deine aktive Energie', up: 'höher', down: 'tiefer' },
  Gewicht: { unit: 'kg', digits: 1, more: 'höherem Gewicht', y: 'lag dein Gewicht', up: 'höher', down: 'tiefer' },
  Ruhepuls: { unit: 'Schläge/min', digits: 1, more: 'höherem Ruhepuls', y: 'lag dein Ruhepuls', up: 'höher', down: 'tiefer' },
  HRV: { unit: 'ms', digits: 1, more: 'höherer HRV', y: 'lag deine HRV', up: 'höher', down: 'tiefer' },
};
const NAMES = Object.keys(PARAMS);
export const DAILY_PARAMETERS = NAMES;
// Health Auto Export kann andere Einheiten liefern als der Datei-Import
const FACTOR = { kJ: 1 / 4.184, lb: 0.45359237, min: 1 / 60 };
// Aktive Energie entsteht zum grossen Teil aus den Schritten, der Vergleich sagt nichts aus
const TRIVIAL = new Set(['Schritte|Aktive Energie']);
const isFood = (name) => NUTRITION_PARAMETERS.has(name);

const toDay = (s) => Date.parse(`${s}T00:00:00Z`) / DAY_MS;
const toIso = (d) => new Date(d * DAY_MS).toISOString().slice(0, 10);
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;

export function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = mean(xs), my = mean(ys);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return null;
  return sxy / Math.sqrt(sxx * syy);
}

// 95-Prozent-Bereich einer Korrelation (Fisher-Transformation), se = Standardfehler auf dieser Skala
export function interval(r, se) {
  const z = Math.atanh(Math.max(-0.999999, Math.min(0.999999, r)));
  return [z - 1.96 * se, z + 1.96 * se].map((v) => Math.round(Math.tanh(v) * 100) / 100);
}

// Ränge statt Werte (Spearman), damit einzelne Ausreisser das Ergebnis nicht bestimmen
function ranks(list) {
  const order = list.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(list.length);
  for (let i = 0; i < order.length;) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    for (let k = i; k <= j; k++) out[order[k][1]] = (i + j) / 2;
    i = j + 1;
  }
  return out;
}
const spearman = (xs, ys) => pearson(ranks(xs), ranks(ys));

// Zweiseitiger p-Wert der Normalverteilung (Näherung nach Abramowitz und Stegun 26.2.17)
function pNormal(z) {
  const a = Math.abs(z);
  const t = 1 / (1 + 0.2316419 * a);
  const poly = t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return Math.min(1, 2 * (Math.exp((-a * a) / 2) / Math.sqrt(2 * Math.PI)) * poly);
}

// Ähnlichkeit aufeinanderfolgender Tage. Ähneln sie sich stark, zählen sie nicht als unabhängige Messungen.
function autocorr(days, vals) {
  const at = new Map(days.map((d, i) => [d, vals[i]]));
  const a = [], b = [];
  for (const [d, v] of at) if (at.has(d + 1)) { a.push(v); b.push(at.get(d + 1)); }
  return pearson(a, b) ?? 0;
}

function deviations(byDay) {
  const out = new Map();
  for (const [d, v] of byDay) {
    const near = [];
    for (let k = d - BASE_HALF; k <= d + BASE_HALF; k++) if (byDay.has(k)) near.push(byDay.get(k));
    if (near.length >= BASE_MIN) out.set(d, v - mean(near));
  }
  return out;
}

// Welche Richtung am Folgetag sinnvoll ist. Schlaf zählt zum Tag des Aufwachens,
// "gleicher Tag" ist dort also schon die Nacht davor. Gewicht ist keine Ursache für den nächsten Tag.
const canLead = (name) => name !== 'Schlaf' && name !== 'Gewicht';

function compare(x, y, lag, dev) {
  const days = [], xs = [], ys = [];
  for (const [d, v] of dev.get(x)) {
    const w = dev.get(y).get(d + lag);
    if (w !== undefined) { days.push(d); xs.push(v); ys.push(w); }
  }
  const n = days.length;
  const t = { x, y, lag, n, r: null, p: 1 };
  if (n < MIN_DAYS) return t;
  t.r = spearman(xs, ys);
  if (t.r == null) return t;

  const c = Math.min(0.95, Math.max(0, autocorr(days, xs) * autocorr(days, ys)));
  const eff = (n * (1 - c)) / (1 + c);
  if (eff > 4) {
    const se = Math.sqrt(1.06 / (eff - 3));
    t.p = pNormal(Math.atanh(Math.max(-0.999999, Math.min(0.999999, t.r))) / se);
    t.range = interval(t.r, se);
  }

  // Gleiche Richtung in der ersten und in der zweiten Hälfte des Zeitraums?
  const half = Math.floor(n / 2);
  const order = days.map((d, i) => i).sort((a, b) => days[a] - days[b]);
  const part = (idx) => spearman(idx.map((i) => xs[i]), idx.map((i) => ys[i])) ?? 0;
  t.stable = [order.slice(0, half), order.slice(half)].every((idx) => part(idx) * t.r > 0);

  // Unterschied in echten Einheiten: Drittel mit den höchsten gegen Drittel mit den tiefsten Werten
  const byX = days.map((d, i) => i).sort((a, b) => xs[a] - xs[b]);
  const third = Math.floor(n / 3);
  t.diff = mean(byX.slice(-third).map((i) => ys[i])) - mean(byX.slice(0, third).map((i) => ys[i]));
  return t;
}

function sentence({ x, y, lag, r, diff }) {
  const X = PARAMS[x], Y = PARAMS[y];
  const start = lag
    ? `Nach Tagen mit ${X.more} ${y === 'Schlaf' ? Y.y + ' in der Nacht danach' : Y.y + ' am Folgetag'}`
    : `${x === 'Schlaf' ? 'Nach Nächten' : 'An Tagen'} mit ${X.more} ${Y.y}`;
  const amount = Math.abs(diff).toFixed(Y.digits);
  const word = r > 0 ? Y.up : Y.down;
  if (Number(amount) === 0 || diff * r < 0) return `${start} tendenziell ${word}.`;
  if (y === 'Schritte') return `${start} im Schnitt ${amount} Schritte ${word}.`;
  return `${start} im Schnitt ${amount} ${Y.unit} ${word}.`;
}

const strength = (r) => (Math.abs(r) >= 0.5 ? 'stark' : Math.abs(r) >= 0.3 ? 'mittel' : 'schwach');

// rows: { day, parameter, value, unit }
export function dailyCorrelations(rows) {
  const raw = new Map(NAMES.map((n) => [n, new Map()]));
  let last = -Infinity;
  for (const r of rows) {
    const d = toDay(r.day);
    if (!raw.has(r.parameter) || !Number.isFinite(d) || !Number.isFinite(r.value)) continue;
    raw.get(r.parameter).set(d, r.value * (FACTOR[r.unit] ?? 1));
    last = Math.max(last, d);
  }
  const empty = { from: null, to: null, tests: 0, min_days: MIN_DAYS, found: [], none: [], too_few: [] };
  if (last === -Infinity) return empty;

  // Der letzte Tag ist beim Export meist noch nicht zu Ende, Schritte und Energie wären zu tief
  const to = last - 1;
  const from = to - WINDOW_DAYS + 1;
  const dev = new Map();
  let first = Infinity;
  for (const [name, byDay] of raw) {
    byDay.delete(last);
    dev.set(name, new Map([...deviations(byDay)].filter(([d]) => d >= from)));
    for (const d of byDay.keys()) if (d >= from) first = Math.min(first, d);
  }
  if (first === Infinity) return empty;

  const pairs = [];
  for (let i = 0; i < NAMES.length; i++) {
    for (let j = i + 1; j < NAMES.length; j++) {
      const [a, b] = [NAMES[i], NAMES[j]];
      // Nährwerte untereinander hängen immer zusammen: Wer mehr isst, nimmt von allem mehr auf
      if (TRIVIAL.has(`${a}|${b}`) || (isFood(a) && isFood(b)) || !raw.get(a).size || !raw.get(b).size) continue;
      const tests = [compare(a, b, 0, dev)];
      if (canLead(a)) tests.push(compare(a, b, 1, dev));
      if (canLead(b) && !isFood(a)) tests.push(compare(b, a, 1, dev));
      pairs.push({ a, b, days: Math.max(...tests.map((t) => t.n)), tests: tests.filter((t) => t.r != null) });
    }
  }

  // Holm: der kleinste p-Wert mal Anzahl Vergleiche, der zweite mal Anzahl minus 1 und so weiter
  // Paare mit Ernährung bilden eine eigene Gruppe, sonst würden sie die Schwelle für die übrigen Werte verschärfen.
  for (const food of [false, true]) {
    const group = pairs.filter((p) => (isFood(p.a) || isFood(p.b)) === food).flatMap((p) => p.tests).sort((s, t) => s.p - t.p);
    let running = 0;
    group.forEach((t, i) => { t.adj = running = Math.max(running, Math.min(1, t.p * (group.length - i))); });
  }

  const out = { ...empty, from: toIso(first), to: toIso(to), tests: pairs.reduce((n, p) => n + p.tests.length, 0) };
  for (const { a, b, days, tests } of pairs) {
    if (!tests.length) {
      (days < MIN_DAYS ? out.too_few : out.none).push({ a, b, days });
      continue;
    }
    const best = tests.reduce((s, t) => (t.p < s.p ? t : s));
    if (best.adj >= 0.05) {
      out.none.push({ a, b, days });
      continue;
    }
    const high = best.adj < 0.01 && best.n >= HIGH_DAYS && best.stable;
    out.found.push({
      a, b, days: best.n, lag: best.lag,
      r: Math.round(best.r * 100) / 100,
      range: best.range,
      strength: strength(best.r),
      reliability: high ? 'hoch' : 'mittel',
      text: sentence(best),
      note: a === 'Ruhepuls' && b === 'HRV' ? 'Beide messen das Herz und hängen von Natur aus zusammen.' : null,
    });
  }
  out.found.sort((s, t) => (s.reliability === t.reliability ? Math.abs(t.r) - Math.abs(s.r) : s.reliability === 'hoch' ? -1 : 1));
  return out;
}
