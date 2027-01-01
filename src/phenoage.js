// Biologisches Alter nach PhenoAge aus neun Blutwerten und dem Alter am Tag der Blutentnahme.
// Reine Funktionen ohne Datenbank. Grober Schätzwert aus der Forschung, keine Diagnose.
//
// Quelle: Levine ME et al. An epigenetic biomarker of aging for lifespan and healthspan.
// Aging (Albany NY) 2018;10:573-591, Tabelle 1. doi:10.18632/aging.101414
// Die Tabelle nennt vier Nachkommastellen. Hier stehen die ungerundeten Zahlen aus dem R-Paket BioAge, gerundet ergeben sie die Tabelle.
// Teiler 0,090165: Die Korrektur zu Liu et al. 2018 (doi:10.1371/journal.pmed.1002760) druckt 0,09165. Das ist ein Druckfehler,
// BioAge hat ihn 2026 berichtigt. CRP geht wie in Tabelle 1 als ln(CRP) ein, nicht als ln(1 + CRP).
import { valueKey } from './names.js';
import { convert } from './units.js';
import { isDay } from './trends.js';

export const FORMULA = { intercept: -19.90667, age: 0.08035356, gamma: 0.007692696, rate: 1.51714, scale: 0.0055305, divisor: 0.090165, offset: 141.50225 };

// unit = Einheit der Formel. min und max sind grob gesetzt und fangen nur Lesefehler und falsche Einheiten ab, sie bewerten nichts.
export const MARKERS = [
  { key: 'albumin', name: 'Albumin', unit: 'g/l', weight: -0.03359355, min: 10, max: 70 },
  { key: 'kreatinin', name: 'Kreatinin', unit: 'µmol/l', weight: 0.009506491, min: 10, max: 2000 },
  { key: 'glukose', name: 'Glukose', unit: 'mmol/l', weight: 0.1953192, min: 1, max: 60 },
  { key: 'crp', name: 'CRP', unit: 'mg/dl', weight: 0.09536762, log: true, min: 0.0001, max: 60 },
  { key: 'lymphozyten', name: 'Lymphozyten', unit: '%', weight: -0.01199984, min: 0.1, max: 100 },
  { key: 'mcv', name: 'MCV', unit: 'fl', weight: 0.02676401, min: 40, max: 160 },
  { key: 'rdw', name: 'RDW', unit: '%', weight: 0.3306156, min: 5, max: 50 },
  { key: 'ap', name: 'Alkalische Phosphatase', unit: 'U/l', weight: 0.001868778, min: 1, max: 5000 },
  { key: 'leukozyten', name: 'Leukozyten', unit: 'G/l', weight: 0.05542406, min: 0.1, max: 500 },
];
export const MIN_AGE = 20; // die Formel stammt aus Daten von Erwachsenen

// inputs: { albumin, kreatinin, … } in den Einheiten oben, age in Jahren.
// Die Studie rechnet über eine Sterbewahrscheinlichkeit M und zurück in Jahre:
//   M = 1 − exp(−rate · exp(xb) / gamma), PhenoAge = offset + ln(−scale · ln(1 − M)) / divisor
// Zusammengefasst fällt M weg. Das Ergebnis ist dasselbe, ohne Rundungsfehler bei sehr hohen Werten.
export const weightedSum = (inputs, age) => MARKERS.reduce((sum, m) => sum + m.weight * (m.log ? Math.log(inputs[m.key]) : inputs[m.key]), FORMULA.intercept + FORMULA.age * age);
export function phenoAge(inputs, age) {
  const F = FORMULA;
  return F.offset + (Math.log((F.scale * F.rate) / F.gamma) + weightedSum(inputs, age)) / F.divisor;
}

// Zusätze wie «im Serum» ändern den Wert nicht, «im Urin» schon
const plainName = (s) => String(s || '').replace(/[\s,(]+(?:(?:im|i\.)\s*)?(?:serum|plasma|s\.|p\.|nüchtern|enzymatisch)\)?$/i, '');
const BY_NAME = new Map(MARKERS.map((m) => [m.name, m.key]));
const SENSITIVE = /^(?:hs-?crp|crp[\s,(-]*(?:hs|hochsensitiv|ultrasensitiv|sensitiv)\)?|(?:hochsensitives|ultrasensitives) crp)$/i;
const RELATIVE = /^lymphozyten[\s,(]*(?:relativ|rel\.?)\)?$/i;
const NUECHTERN = /^nüchtern-?(?:glukose|glucose|blutzucker)$/i;

export function markerKey(parameter) {
  const name = plainName(parameter).trim();
  if (SENSITIVE.test(name)) return 'crp';
  if (RELATIVE.test(name)) return 'lymphozyten';
  if (NUECHTERN.test(name)) return 'glukose';
  return BY_NAME.get(valueKey(name)) || null;
}

const unitOf = (u) => String(u || '').trim().replace(/^(?:fL|µm³|μm³|µm3|um3)$/i, 'fl');
// «< 0,6» steht zwar mit Zahl in der Datenbank, ist aber keine genaue Messung
const inexact = (r) => r.value == null || /^\s*[<>≤≥]/.test(r.value_text || '');

// Der eine verwendbare Wert des Tages oder der Grund, warum es keinen gibt
function pick(rows, m) {
  if (!rows.length) return { grund: 'nicht gemessen' };
  const withUnit = rows.filter((r) => unitOf(r.unit));
  if (!withUnit.length) return { grund: 'ohne Einheit' };
  const usable = withUnit.flatMap((r) => {
    const factor = convert(1, unitOf(r.unit), m.unit, m.name);
    if (factor == null) return [];
    const same = factor === 1;
    return [{ r, same, value: r.value == null ? null : same ? r.value : convert(r.value, unitOf(r.unit), m.unit, m.name) }];
  });
  if (!usable.length) return { grund: `liegt in ${withUnit[0].unit} vor, nötig ist ${m.unit}` };
  const vague = usable.find((u) => inexact(u.r));
  if (vague) return { grund: `«${vague.r.value_text || '–'}» ist kein genauer Zahlenwert` };
  // Doppelt erfasst zählt einmal. Nach einer Umrechnung ist 1 % Abstand erlaubt, weil Befunde runden.
  const best = usable.find((u) => u.same) || usable[0];
  const differs = (u) => u.value !== best.value && (u.r.unit === best.r.unit || Math.abs(u.value - best.value) > 0.01 * Math.abs(best.value));
  if (usable.some(differs)) return { grund: 'mehrere verschiedene Werte am selben Tag' };
  if (!(best.value >= m.min && best.value <= m.max)) return { grund: `${best.r.value} ${best.r.unit} ist unplausibel, bitte Wert und Einheit prüfen` };
  return { value: best.value, ...(!best.same && { original: `${best.r.value} ${best.r.unit}` }) };
}

function pickMarker(rows, m) {
  if (m.key !== 'crp') return pick(rows, m);
  // Das empfindlichere hs-CRP geht vor, weil das gewöhnliche CRP oft nur «< 5» liefert
  const hs = rows.filter((r) => SENSITIVE.test(plainName(r.parameter).trim()));
  const first = hs.length ? pick(hs, m) : null;
  if (first && !first.grund) return first;
  const rest = rows.filter((r) => !hs.includes(r));
  return first && !rest.length ? first : pick(rest, m);
}

const DAY_MS = 86400000;
export const ageOn = (birth, day) => (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${birth}T00:00:00Z`)) / DAY_MS / 365.25;
const round1 = (x) => Math.round(x * 10) / 10;

// rows: { measured_on, parameter, value, value_text, unit } ohne Apple-Werte. birth: JJJJ-MM-TT oder null.
// tage: jeder Tag mit mindestens einem der neun Werte, neuester zuerst. bio ist nur gesetzt, wenn alles da ist.
// luecke: Seit der letzten Berechnung der Tag, an dem am wenigsten fehlte. Davon leitet die Karte ab, was mitbestimmt werden soll.
export function buildPhenoAge(rows, birth) {
  const days = new Map();
  for (const r of rows) {
    const key = markerKey(r.parameter);
    if (!key || !isDay(r.measured_on) || (r.value == null && !r.value_text)) continue;
    if (!days.has(r.measured_on)) days.set(r.measured_on, {});
    (days.get(r.measured_on)[key] ||= []).push(r);
  }
  const tage = [...days].sort(([a], [b]) => b.localeCompare(a)).map(([day, d]) => {
    const werte = [];
    const fehlt = [];
    for (const m of MARKERS) {
      const p = pickMarker(d[m.key] || [], m);
      if (p.grund) fehlt.push({ key: m.key, name: m.name, grund: p.grund });
      else werte.push({ key: m.key, name: m.name, unit: m.unit, ...p });
    }
    const out = { day, werte, fehlt, alter: null, bio: null, abstand: null };
    if (!birth) return out;
    const age = ageOn(birth, day);
    out.alter = round1(age);
    if (age < MIN_AGE) out.zu_jung = true;
    else if (!fehlt.length) {
      const inputs = Object.fromEntries(werte.map((w) => [w.key, w.value]));
      const bio = phenoAge(inputs, age);
      // alter_genau und summe zeigt die Hilfe «Formel», damit sich die Rechnung nachvollziehen lässt
      Object.assign(out, { bio: round1(bio), abstand: round1(bio - age), alter_genau: Number(age.toFixed(3)), summe: Number(weightedSum(inputs, age).toFixed(4)) });
    }
    return out;
  });
  const last = tage.findIndex((t) => !t.fehlt.length);
  const open = last < 0 ? tage : tage.slice(0, last);
  const luecke = open.reduce((a, t) => (!a || t.fehlt.length < a.fehlt.length ? t : a), null);
  return { tage, luecke: luecke && { day: luecke.day, fehlt: luecke.fehlt } };
}
