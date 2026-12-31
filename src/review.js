// Prüfansicht: Erkannte Werte liegen als Entwurf beim Befund und kommen erst nach der Bestätigung
// in die Tabelle measurements. Reine Funktionen ohne Datenbank, damit sie sich leicht testen lassen.
import { isDay } from './trends.js';

const MAX_VALUES = 500;
const DOC_TYPES = ['Laborbefund', 'Attest', 'Arztbrief', 'Sonstiges'];
const text = (x, max) => (x == null ? '' : String(x).trim().slice(0, max));
const day = (x) => (isDay(text(x, 10)) ? text(x, 10) : '');
const list = (x) => (Array.isArray(x) ? x : []);

// "5,6" und "5.6" sind Zahlen, "< 0,5" oder "negativ" bleiben Text
export function parseNumber(x) {
  const s = text(x, 60);
  return /^[+-]?\d+([.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : null;
}

// Antwort der Erkennung in den Entwurf übersetzen, den die Prüfansicht zeigt
export function draftFromExtraction(ex) {
  const docDate = day(ex?.doc_date);
  const lab = text(ex?.lab, 200);
  return {
    doc_date: docDate,
    provider: text(ex?.provider, 200),
    lab,
    doc_type: DOC_TYPES.includes(ex?.doc_type) ? ex.doc_type : 'Sonstiges',
    notes: text(ex?.notes, 2000),
    findings: list(ex?.findings).map((f) => text(f, 1000)).filter(Boolean).slice(0, 50).map((f) => ({ text: f, removed: false })),
    values: list(ex?.values).filter((v) => v && typeof v === 'object').slice(0, MAX_VALUES).map((v, i) => ({
      orig: i,
      parameter: text(v.parameter, 100),
      value: text(v.value ?? v.value_text, 200),
      value_text: v.value == null ? '' : text(v.value_text, 200), // zum Beispiel "< 0,5" neben der Zahl 0.5
      unit: text(v.unit, 40),
      ref_low: text(v.ref_low, 40),
      ref_high: text(v.ref_high, 40),
      // Ein unlesbares Datum bleibt leer, statt still das Befunddatum zu übernehmen
      measured_on: v.measured_on ? day(v.measured_on) : docDate,
      removed: false,
    })),
  };
}

// Eingaben aus dem Browser auf die bekannten Felder und Längen begrenzen
export function cleanDraft(body) {
  return {
    doc_date: text(body?.doc_date, 10),
    provider: text(body?.provider, 200),
    lab: text(body?.lab, 200),
    doc_type: DOC_TYPES.includes(body?.doc_type) ? body.doc_type : 'Sonstiges',
    warning: text(body?.warning, 300),
    notes: text(body?.notes, 2000),
    findings: list(body?.findings).slice(0, 50).map((f) => ({ text: text(f?.text, 1000), removed: !!f?.removed })),
    values: list(body?.values).slice(0, MAX_VALUES).map((v) => ({
      orig: Number.isInteger(v?.orig) ? v.orig : null,
      parameter: text(v?.parameter, 100),
      value: text(v?.value, 200),
      value_text: text(v?.value_text, 200),
      unit: text(v?.unit, 40),
      ref_low: text(v?.ref_low, 40),
      ref_high: text(v?.ref_high, 40),
      measured_on: text(v?.measured_on, 10),
      removed: !!v?.removed,
      known: !!v?.known,
      keep: !!v?.keep, // doppelten Wert trotzdem übernehmen
      hint: text(v?.hint, 300),
    })),
  };
}

// Was vor dem Übernehmen noch fehlt: [{ row, field, text }], row = null für Angaben zum Befund
export function findProblems(draft, today) {
  const out = [];
  const checkDay = (row, field, d) => {
    if (!isDay(d)) out.push({ row, field, text: 'Datum fehlt oder ist ungültig' });
    else if (d > today) out.push({ row, field, text: 'Datum liegt in der Zukunft' });
  };
  if (draft.doc_date) checkDay(null, 'doc_date', draft.doc_date);
  draft.values.forEach((v, row) => {
    if (v.removed) return;
    if (!v.parameter) out.push({ row, field: 'parameter', text: 'Name fehlt' });
    if (!v.value) out.push({ row, field: 'value', text: 'Wert fehlt' });
    checkDay(row, 'measured_on', v.measured_on);
    const lo = parseNumber(v.ref_low);
    const hi = parseNumber(v.ref_high);
    if (v.ref_low && lo == null) out.push({ row, field: 'ref_low', text: 'Referenz «von» ist keine Zahl' });
    if (v.ref_high && hi == null) out.push({ row, field: 'ref_high', text: 'Referenz «bis» ist keine Zahl' });
    if (lo != null && hi != null && lo > hi) out.push({ row, field: 'ref_low', text: 'Referenz «von» ist grösser als «bis»' });
  });
  return out;
}

// Zeilen für measurements, dazu alle Abweichungen von der Erkennung für den Audit Trail
const FIELDS = ['parameter', 'value', 'unit', 'ref_low', 'ref_high', 'measured_on'];
export function toMeasurements(draft, original) {
  const rows = [];
  const removed = [];
  for (const v of draft.values) {
    const before = original.values.find((o) => o.orig === v.orig) || null;
    if (v.removed) {
      if (before) removed.push({ orig: v.orig, parameter: before.parameter || v.parameter, value: before.value });
      continue;
    }
    const value = parseNumber(v.value);
    const changes = before ? FIELDS.filter((f) => before[f] !== v[f]) : [];
    rows.push({
      parameter: v.parameter,
      measured_on: v.measured_on,
      value,
      value_text: value == null ? v.value : (before && before.value === v.value && before.value_text) || null,
      unit: v.unit || null,
      ref_low: parseNumber(v.ref_low),
      ref_high: parseNumber(v.ref_high),
      added: !before,
      refUnchanged: !!before && !changes.some((f) => f.startsWith('ref_')),
      changes: changes.map((f) => ({ field: f, from: before[f] || null, to: v[f] || null })),
    });
  }
  return { rows, removed };
}
