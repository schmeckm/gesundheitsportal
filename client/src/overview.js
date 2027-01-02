// Rechenregeln der Übersicht, ohne Oberfläche, damit sie sich testen lassen.
export const DAY_MS = 86400000;
// Tag oder Zeitpunkt (JJJJ-MM-TTThh:mm, Ortszeit wie eingegeben)
export const toMs = (at) => Date.parse(at.length > 10 ? `${at}:00Z` : `${at}T00:00:00Z`);

export const RANGES = [
  { id: '1m', label: 'Im letzten Monat', days: 31 },
  { id: '3m', label: 'In den letzten 3 Monaten', days: 92 },
  { id: '1y', label: 'Im letzten Jahr', days: 366 },
  { id: '5y', label: 'In den letzten 5 Jahren', days: 1827 },
  { id: 'all', label: 'Gesamter Zeitraum', days: null },
];

const VITAL = /^(blutdruck|blutzucker|puls|ruhepuls|herzfrequenz|hrv|blutsauerstoff|sauerstoffsättigung|körpertemperatur|gewicht|grösse|größe|bmi|schritte|schlaf|aktive energie)\b/i;
export const isVital = (s) => Boolean(s.daily || s.derived || VITAL.test(s.parameter));

export const seriesKey = (s) => JSON.stringify([s.parameter, s.unit]);

function average(points, keyOf) {
  const groups = new Map();
  for (const p of points) {
    const key = keyOf(p.day);
    const g = groups.get(key) || { sum: 0, n: 0, ref_low: p.ref_low ?? null, ref_high: p.ref_high ?? null, same: true };
    g.sum += p.value;
    g.n += 1;
    if ((p.ref_low ?? null) !== g.ref_low || (p.ref_high ?? null) !== g.ref_high) g.same = false;
    groups.set(key, g);
  }
  return [...groups].map(([day, g]) => {
    const value = g.sum / g.n;
    if (!g.same || (g.ref_low == null && g.ref_high == null)) return { day, value };
    const out = (g.ref_low != null && value < g.ref_low) || (g.ref_high != null && value > g.ref_high);
    return { day, value, ref_low: g.ref_low, ref_high: g.ref_high, out };
  });
}
const monthStart = (day) => `${day.slice(0, 7)}-01`;
export function weekStart(day) {
  const ms = toMs(day);
  return new Date(ms - ((new Date(ms).getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10);
}

// Punkte im Zeitraum. Viele Tageswerte werden zu Wochen- oder Monatsmitteln, einzelne Messungen bleiben einzeln.
export function visiblePoints(s, fromMs) {
  const within = (pts) => pts.filter((p) => toMs(p.day) >= fromMs);
  const raw = within(s.points);
  if (!s.daily || raw.length <= 92) return { points: raw, step: 'day' };
  const step = raw.length <= 400 ? 'week' : 'month';
  // Erst mitteln, dann schneiden: So steht am linken Rand kein Mittel aus einer angebrochenen Woche
  return { points: within(average(s.points, step === 'week' ? weekStart : monthStart)), step };
}

// Wert rechts in der Zeile: die letzte Messung, bei Tageswerten das Mittel des letzten Monats mit Daten
export function headline(s) {
  if (!s.daily) return s.points[s.points.length - 1];
  return { ...average(s.points, monthStart).at(-1), mean: true };
}

// Dieselbe Zahl als Summe und Anzahl Tage, für die Hilfe mit Formel
export function lastMonth(s) {
  const day = monthStart(s.points.at(-1).day);
  const values = s.points.filter((p) => monthStart(p.day) === day).map((p) => p.value);
  return { day, sum: values.reduce((a, b) => a + b, 0), n: values.length };
}

const hasRef = (p) => p.ref_low != null || p.ref_high != null;
export const status = (p) => (hasRef(p) ? (p.out ? 'out' : 'in') : null);

// Gemeinsamer Wertebereich für Mini-Verlauf und grosse Grafik, Referenzbereich eingeschlossen
export function yRange(points) {
  const ys = points.flatMap((p) => [p.value, p.value2, p.ref_low, p.ref_high]).filter((v) => v != null);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.12;
  return { min: lo >= 0 ? Math.max(0, lo - pad) : lo - pad, max: hi + pad };
}

// Bandstücke je Befund: jedes gilt bis zur Mitte zum nächsten Messpunkt. Ohne Referenzbereich bleibt die Stelle leer.
export function bands(points, x, y, box) {
  return points.flatMap((p, i) => {
    if (!hasRef(p)) return [];
    const px = x(toMs(p.day));
    return [{
      left: i ? (x(toMs(points[i - 1].day)) + px) / 2 : box.left,
      right: i < points.length - 1 ? (x(toMs(points[i + 1].day)) + px) / 2 : box.right,
      top: p.ref_high != null ? y(p.ref_high) : box.top,
      bottom: p.ref_low != null ? y(p.ref_low) : box.bottom,
      edgeTop: p.ref_high != null,
      edgeBottom: p.ref_low != null,
    }];
  });
}

const isFood = (s) => s.parameter.endsWith('(Ernährung)');

// Dieselbe Reihenfolge wie die Organsysteme. Unbekannte Laborwerte stehen unter Weitere Biomarker.
export const LAB_GROUPS = [
  'Kopf und Nerven', 'Hormone', 'Immunsystem', 'Atmung', 'Herz und Gefäße', 'Leber', 'Verdauung',
  'Blut', 'Stoffwechsel', 'Niere und Harnwege', 'Vitamine und Mineralstoffe', 'Knochen und Gelenke', 'Weitere Biomarker',
];
const labTitle = (s) => s.gruppe || 'Weitere Biomarker';
const labRank = (title) => {
  const i = LAB_GROUPS.indexOf(title);
  return i < 0 ? LAB_GROUPS.length - 1 : i;
};

// Auswahl über der Liste. Favoriten bleiben auch bei «Vitalwerte» und «Laborwerte» enthalten.
export const FILTERS = [
  ['alle', 'Alle', () => true],
  ['favoriten', 'Favoriten', (s, fav) => fav],
  ['vital', 'Vitalwerte', (s) => isVital(s) && !isFood(s)],
  ['labor', 'Laborwerte', (s) => !isVital(s)],
  ['ernaehrung', 'Ernährung', isFood],
];

export function groupSeries(series, favorites, search = '', filter = 'alle') {
  const keep = FILTERS.find(([id]) => id === filter)[2];
  const q = search.trim().toLocaleLowerCase('de');
  const hit = series.filter((s) => s.parameter.toLocaleLowerCase('de').includes(q) && keep(s, favorites.includes(s.parameter)));
  const fav = (s) => favorites.includes(s.parameter);
  const labs = hit.filter((s) => !fav(s) && !isVital(s));
  const titles = [...new Set(labs.map(labTitle))].sort((a, b) => labRank(a) - labRank(b) || a.localeCompare(b, 'de'));
  return [
    { title: 'Favoriten', items: hit.filter(fav) },
    { title: 'Vitalzeichen und Aktivität', items: hit.filter((s) => !fav(s) && isVital(s) && !isFood(s)) },
    { title: 'Ernährung', items: hit.filter((s) => !fav(s) && isFood(s)) },
    ...titles.map((title) => ({ title, items: labs.filter((s) => labTitle(s) === title) })),
  ].filter((g) => g.items.length);
}
