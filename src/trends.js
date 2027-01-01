// Verläufe aller Laborwerte: eine Reihe pro Wert und Einheit, dazu Ereignisse aus den Einnahmen.
// Reine Funktionen ohne Datenbank, damit sie sich mit erfundenen Werten testen lassen.
import { unify } from './units.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isDay(s) {
  if (!DAY.test(s || '')) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

const inRange = (r) => !((r.ref_low != null && r.value < r.ref_low) || (r.ref_high != null && r.value > r.ref_high));

// rows: { measured_on, parameter, value, value_text, unit, ref_low, ref_high, lab }
export function buildSeries(rows) {
  const byName = new Map();
  const series = new Map();
  const undated = []; // Wert vorhanden, aber kein gültiges Datum
  const textual = []; // keine Zahl, zum Beispiel "negativ"

  for (const r of rows) {
    const unit = (r.unit || '').trim();
    if (r.value == null) {
      textual.push({ parameter: r.parameter, text: r.value_text || '–', day: isDay(r.measured_on) ? r.measured_on : null });
      continue;
    }
    if (!isDay(r.measured_on)) {
      undated.push({ parameter: r.parameter, value: r.value, unit });
      continue;
    }
    if (!byName.has(r.parameter)) byName.set(r.parameter, []);
    byName.get(r.parameter).push({ ...r, unit, out: !inRange(r) });
  }

  // Verschiedene Einheiten nie in einer Grafik mischen: umrechnen, sonst eigene Reihe
  for (const [parameter, all] of byName) {
    for (let open = all; open.length;) {
      const rowsNow = unify(open, parameter);
      const { unit } = open.reduce((a, r) => (r.measured_on >= a.measured_on ? r : a));
      series.set(JSON.stringify([parameter, unit]), {
        parameter,
        unit,
        points: rowsNow.filter((r) => r.unit === unit).map((r) => ({
          day: r.measured_on,
          value: r.value,
          ref_low: r.ref_low ?? null,
          ref_high: r.ref_high ?? null,
          lab: r.lab || null,
          out: r.out,
          // «< 0,01» ist keine genaue Messung, das Zeichen gehört zum Wert
          ...(/^\s*[<>≤≥]/.test(r.value_text || '') && { sign: r.value_text.trim()[0] }),
          ...(r.ref_source && { ref_source: r.ref_source }),
          ...(r.original && { original: r.original }),
        })),
      });
      open = open.filter((_, i) => rowsNow[i].unit !== unit);
    }
  }

  const list = [...series.values()];
  for (const s of list) s.points.sort((a, b) => a.day.localeCompare(b.day));
  list.sort((a, b) => a.parameter.localeCompare(b.parameter, 'de') || a.unit.localeCompare(b.unit, 'de'));
  return { series: list, undated, textual };
}

// Reihen mit Tageswerten (Apple Health). Von Hand erfasste Werte mit gleichem Namen und gleicher Einheit
// gehören dazu, mehrere Werte am selben Tag werden gemittelt. Alle übrigen Zeilen bleiben Einzelwerte (rest).
export function splitDaily(rows) {
  const key = (r) => JSON.stringify([r.parameter, (r.unit || '').trim()]);
  const daily = new Map(rows.filter((r) => r.source === 'apple' && r.value != null).map((r) => [key(r), new Map()]));
  const rest = [];
  for (const r of rows) {
    const days = daily.get(key(r));
    if (!days || r.value == null || !isDay(r.measured_on)) { rest.push(r); continue; }
    const cur = days.get(r.measured_on) || { sum: 0, n: 0, ids: [] };
    if (r.source === 'apple' && Number.isInteger(r.id)) cur.ids.push(r.id);
    days.set(r.measured_on, { sum: cur.sum + r.value, n: cur.n + 1, ids: cur.ids });
  }
  const series = [...daily].filter(([, days]) => days.size).map(([k, days]) => {
    const [parameter, unit] = JSON.parse(k);
    const points = [...days].map(([day, p]) => ({ day, value: p.sum / p.n, ...(p.ids.length && { ids: p.ids }) })).sort((a, b) => a.day.localeCompare(b.day));
    return { parameter, unit, daily: true, points };
  });
  return { daily: series.sort((a, b) => a.parameter.localeCompare(b.parameter, 'de')), rest };
}

// Von Hand erfasste Vitalwerte (Tabelle entries) in die Reihen einfügen. Jeder bleibt einzeln, mit Uhrzeit.
// value2 ist der untere Blutdruckwert.
export function addVitals(series, entries) {
  const list = series.map((s) => ({ ...s }));
  const touched = new Set();
  for (const e of entries) {
    let s = list.find((x) => x.parameter === e.name && x.unit === e.unit);
    if (!s) list.push(s = { parameter: e.name, unit: e.unit, points: [] });
    if (!touched.has(s)) s.points = [...s.points]; // die übergebene Reihe bleibt unverändert
    touched.add(s);
    s.points.push({
      day: e.at,
      value: e.value,
      ...(e.value2 != null && { value2: e.value2 }),
      ref_low: null,
      ref_high: null,
      lab: e.context ? `Von Hand, ${e.context}` : 'Von Hand',
      out: false,
    });
  }
  for (const s of touched) s.points.sort((a, b) => a.day.localeCompare(b.day));
  return list;
}

// BMI aus dem Gewicht in kg und der Grösse im Profil. Ohne Grösse gibt es keinen BMI.
export function bmiSeries(series, heightCm) {
  const m = Number(heightCm) / 100;
  const weight = series.find((s) => s.parameter === 'Gewicht' && s.unit === 'kg');
  if (!(m > 0) || !weight || series.some((s) => s.parameter === 'BMI')) return null;
  return {
    parameter: 'BMI',
    unit: 'kg/m²',
    derived: true,
    ...(weight.daily && { daily: true }),
    // Für die Hilfe mit Formel: die Zahlen hinter dem letzten Punkt
    basis: { day: weight.points.at(-1).day, gewicht: weight.points.at(-1).value, groesse_cm: Number(heightCm) },
    points: weight.points.map((p) => ({ day: p.day, value: Math.round((p.value / (m * m)) * 10) / 10 })),
  };
}

// intakes: { medication, dose, taken_at, slot }. Meldet neue Präparate, neue Einnahmezeiten und Dosisänderungen.
export function buildEvents(intakes) {
  const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '').replace(',', '.');
  const seen = new Map(); // Präparat -> Map(Einnahmezeit -> letzte Dosis)
  const byDay = new Map();
  const add = (day, text) => {
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(text);
  };

  const sorted = intakes
    .filter((i) => isDay(String(i.taken_at).slice(0, 10)))
    .sort((a, b) => String(a.taken_at).localeCompare(String(b.taken_at)));

  for (const i of sorted) {
    const day = String(i.taken_at).slice(0, 10);
    const dose = String(i.dose || '').trim();
    const slots = seen.get(i.medication);
    if (!slots) {
      add(day, `${i.medication} neu${dose ? `, ${dose}` : ''}`);
      seen.set(i.medication, new Map([[i.slot, dose]]));
    } else if (!slots.has(i.slot)) {
      if (i.slot !== 'sonstig') add(day, `${i.medication} neu ${i.slot}${dose ? `, ${dose}` : ''}`);
      slots.set(i.slot, dose);
    } else if (dose && norm(dose) !== norm(slots.get(i.slot))) {
      const before = slots.get(i.slot);
      add(day, before ? `${i.medication}: ${before} auf ${dose}` : `${i.medication}: Dosis ${dose}`);
      slots.set(i.slot, dose);
    }
  }
  return [...byDay].map(([day, texts]) => ({ day, text: texts.join(' · ') })).sort((a, b) => a.day.localeCompare(b.day));
}
