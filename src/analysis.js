import { db } from './db.js';
import { unify } from './units.js';
import { NUTRITION_PARAMETERS } from './nutrition.js';
import { FITNESS } from './fitness.js';
import { BODY_PARAMETERS } from './body-values.js';
import { pearson, interval, dailyCorrelations, DAILY_PARAMETERS, WINDOW_DAYS } from './correlation.js';

// Der Code rechnet, Claude erklärt. Diese Datei liefert nur Zahlen.
const MIN_PAIRS = 5; // darunter keine Korrelation, nur Anzahl
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const round = (x) => (x == null ? null : Math.round(x * 100) / 100);

function mean(list) {
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
}

// Apple-Werte eines Parameters nach Tag. Einmal geladen, sonst bräuchte jedes Paar aus Labor- und Apple-Wert eigene Abfragen.
const appleByDay = (parameter) => new Map(db
  .prepare("SELECT measured_on, value FROM measurements WHERE parameter = ? AND source = 'apple' AND value IS NOT NULL")
  .all(parameter).map((r) => [r.measured_on, r.value]));

// Mittel der Apple-Werte in den 7 Tagen bis zu einem Labordatum
function weekBefore(byDay, day) {
  const end = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(end)) return null;
  const list = [];
  for (let n = 7; n >= 0; n--) {
    const v = byDay.get(new Date(end - n * 86400000).toISOString().slice(0, 10));
    if (v !== undefined) list.push(v);
  }
  return mean(list);
}

function refStatus(v, lo, hi) {
  if (v == null) return 'unbekannt';
  if (lo != null && v < lo) return 'unter Referenz';
  if (hi != null && v > hi) return 'über Referenz';
  if (lo == null && hi == null) return 'ohne Referenz';
  return 'im Referenzbereich';
}

// Punkte { d, v, unit } in der Einheit des neuesten. Nicht umrechenbare fallen weg.
function sameUnit(parameter, pts) {
  const rows = unify(pts.map((p) => ({ measured_on: p.d, value: p.v, unit: p.unit })), parameter);
  const unit = rows.reduce((a, r) => (!a || r.measured_on >= a.measured_on ? r : a), null)?.unit || '';
  return rows.filter((r) => (r.unit || '') === unit).map((r) => ({ d: r.measured_on, v: r.value }));
}

function labParameters() {
  return db.prepare(`SELECT DISTINCT parameter FROM measurements WHERE source != 'apple' ORDER BY parameter`).all().map((r) => r.parameter);
}

function appleParameters() {
  return db.prepare(`SELECT DISTINCT parameter FROM measurements WHERE source = 'apple' ORDER BY parameter`).all().map((r) => r.parameter);
}

// Diese Auswertung geht an die Anthropic-API. Ernährungswerte, VO₂max, Trainingsminuten und die Werte aus body-values.js bleiben deshalb draussen,
// ausser für Anzeigen im Portal (nutrition = true).
const LOCAL_ONLY = new Set([...NUTRITION_PARAMETERS, ...BODY_PARAMETERS, ...FITNESS.map((f) => f.q.parameter)]);
// correlations = false lässt den Vergleich von Labor- und Apple-Werten weg, wo ihn niemand braucht.
export function buildSummary({ nutrition = false, correlations = true } = {}) {
  const labs = labParameters().map((p) => {
    const pts = db
      .prepare(`SELECT measured_on AS d, value AS v, unit, ref_low, ref_high FROM measurements
                WHERE parameter = ? AND source != 'apple' AND value IS NOT NULL AND measured_on GLOB '[0-9][0-9][0-9][0-9]-*'
                ORDER BY measured_on`)
      .all(p);
    if (!pts.length) return null;
    const last = pts[pts.length - 1];
    // Veränderung nur zwischen Werten in derselben Einheit, notfalls umgerechnet
    const same = sameUnit(p, pts);
    return {
      parameter: p,
      unit: last.unit,
      messungen: pts.length,
      letzter_wert: last.v,
      letztes_datum: last.d,
      referenz: refStatus(last.v, last.ref_low, last.ref_high),
      verlauf: same.length >= 2
        ? { von: same[0].d, bis: last.d, erster: same[0].v, letzter: last.v,
            aenderung_prozent: same[0].v ? round(((last.v - same[0].v) / Math.abs(same[0].v)) * 100) : null }
        : null,
    };
  }).filter(Boolean);

  // Apple: Mittel der letzten 30 Tage gegen die 30 Tage davor
  const apple = appleParameters().filter((p) => nutrition || !LOCAL_ONLY.has(p)).map((p) => {
    const rows = db.prepare(`
      SELECT measured_on AS d, value AS v FROM measurements
      WHERE parameter = ? AND source = 'apple' AND value IS NOT NULL
        AND measured_on >= date('now', '-60 day')
      ORDER BY measured_on`).all(p);
    if (!rows.length) return null;
    const recent = rows.filter((r) => r.d >= db.prepare("SELECT date('now','-30 day') AS d").get().d).map((r) => r.v);
    const before = rows.filter((r) => r.d < db.prepare("SELECT date('now','-30 day') AS d").get().d).map((r) => r.v);
    const mr = mean(recent), mb = mean(before);
    return {
      parameter: p,
      tage_gesamt: rows.length,
      mittel_letzte_30_tage: round(mr),
      mittel_davor_30_tage: round(mb),
      veraenderung_prozent: mr != null && mb ? round(((mr - mb) / Math.abs(mb)) * 100) : null,
    };
  }).filter(Boolean);

  // Korrelation: Laborwert gegen Apple-Mittel der 7 Tage davor
  const korrelationen = [];
  const days = correlations ? new Map(apple.map((a) => [a.parameter, appleByDay(a.parameter)])) : null;
  for (const lab of correlations ? labs : []) {
    const labPts = sameUnit(lab.parameter, db
      .prepare(`SELECT measured_on AS d, value AS v, unit FROM measurements
                WHERE parameter = ? AND source != 'apple' AND value IS NOT NULL AND measured_on GLOB '[0-9][0-9][0-9][0-9]-*'`)
      .all(lab.parameter));
    for (const a of apple) {
      const xs = [], ys = [];
      for (const pt of labPts) {
        if (!DAY_RE.test(pt.d)) continue;
        const avg = weekBefore(days.get(a.parameter), pt.d);
        if (avg != null) { xs.push(avg); ys.push(pt.v); }
      }
      if (xs.length === 0) continue;
      const entry = { laborwert: lab.parameter, apple: a.parameter, paare: xs.length };
      if (xs.length >= MIN_PAIRS) {
        const r = pearson(xs, ys);
        entry.korrelation = round(r);
        entry.bereich_95 = r == null ? null : interval(r, 1 / Math.sqrt(xs.length - 3));
        entry.hinweis = 'Zusammenhang, keine Ursache. Bei so wenigen Messpunkten schwach belastbar.';
      } else {
        entry.hinweis = `Zu wenige Messpunkte (mind. ${MIN_PAIRS} nötig), keine Aussage möglich.`;
      }
      korrelationen.push(entry);
    }
  }

  return {
    erstellt: new Date().toISOString(),
    laborwerte: labs,
    apple_verlauf_60_tage: apple,
    korrelationen,
  };
}

// Für die Karte «Zusammenhänge»: Apple-Tageswerte untereinander und Laborwerte gegen Apple
export function buildCorrelations() {
  const marks = DAILY_PARAMETERS.map(() => '?').join(',');
  // Etwas mehr als der Zeitraum, damit auch die ersten Tage ein Mittel der Tage davor haben
  const rows = db.prepare(`
    SELECT measured_on AS day, parameter, value, unit FROM measurements
    WHERE source = 'apple' AND value IS NOT NULL AND parameter IN (${marks})
      AND measured_on >= date((SELECT MAX(measured_on) FROM measurements WHERE source = 'apple'), ?)
  `).all(...DAILY_PARAMETERS, `-${WINDOW_DAYS + 30} day`);
  return { taeglich: dailyCorrelations(rows), labor: buildSummary({ nutrition: true }).korrelationen, labor_min: MIN_PAIRS };
}
