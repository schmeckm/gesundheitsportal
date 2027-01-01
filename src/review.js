// Prüfansicht: Erkannte Werte liegen als Entwurf beim Befund und kommen erst nach der Bestätigung
// in die Tabelle measurements. Reine Funktionen ohne Datenbank, damit sie sich leicht testen lassen.
import { isDay } from './trends.js';
import { parsePartial, formatPartial, isBefore, rangeProblems } from './partial-date.js';
import { cleanDiseases, diseasesOf, diseaseText } from './vaccines.js';

const MAX_VALUES = 500;
const DOC_TYPES = ['Laborbefund', 'Attest', 'Arztbrief', 'Impfausweis', 'Sonstiges'];
const text = (x, max) => (x == null ? '' : String(x).trim().slice(0, max));
const day = (x) => (isDay(text(x, 10)) ? text(x, 10) : '');
const list = (x) => (Array.isArray(x) ? x : []);

// "5,6" und "5.6" sind Zahlen, "< 0,5" oder "negativ" bleiben Text
export function parseNumber(x) {
  const s = text(x, 60);
  return /^[+-]?\d+([.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : null;
}

// Vorschläge aus Arztberichten. take: null = noch nicht entschieden, true = übernehmen, false = weglassen.
// due: null = aus der Frist berechnen (macht die Prüfansicht), '' = ohne Termin
const MAX_SUGGESTIONS = 100;
const HISTORY = ['diagnose', 'eingriff', 'ereignis'];
const KINDS = [...HISTORY, 'medikament', 'kontrolle', 'impfung'];
const STATUS_OF = { diagnose: ['bestaetigt', 'verdacht', 'frueher'], medikament: ['aktuell', 'abgesetzt'], eingriff: [], ereignis: [], kontrolle: [], impfung: [] };
const UNITS = ['tage', 'wochen', 'monate', 'jahre'];

function cleanSuggestion(kind, s) {
  const n = Number(s.after?.n);
  return {
    kind,
    name: text(s.name, 120).replace(/\s+/g, ' '),
    quote: text(s.quote, 400),
    status: STATUS_OF[kind].includes(s.status) ? s.status : '',
    // Beginn und Ende stehen so da, wie man sie eintippt. since_year stammt aus Entwürfen von vor dem Update.
    // Bei Impfungen ist begin das Datum der Impfung
    begin: HISTORY.includes(kind) || kind === 'impfung' ? text(s.begin ?? s.since_year, 20) : '',
    end: HISTORY.includes(kind) ? text(s.end, 20) : '',
    dose: kind === 'medikament' ? text(s.dose, 200) : '',
    after: kind === 'kontrolle' && Number.isInteger(n) && n > 0 && n <= 1000 && UNITS.includes(s.after.unit) ? { n, unit: s.after.unit } : null,
    due: kind === 'kontrolle' && s.due != null ? text(s.due, 10) : null,
    diseases: kind === 'impfung' ? cleanDiseases(s.diseases) : [],
    lot: kind === 'impfung' ? text(s.lot, 60) : '',
    place: kind === 'impfung' ? text(s.place, 120) : '',
    take: typeof s.take === 'boolean' ? s.take : null,
  };
}

function suggestionsFromExtraction(ex) {
  const partial = (x) => formatPartial(parsePartial(x) || '');
  const of = (kind, xs) => list(xs).filter((x) => x && typeof x === 'object' && text(x.name, 120))
    .map((x) => cleanSuggestion(kind, { ...x, take: null, due: day(x.due) || null, begin: partial(x.begin), end: partial(x.end) }));
  const events = (kind) => of(kind, list(ex?.events).filter((x) => (x?.kind === 'eingriff' ? 'eingriff' : 'ereignis') === kind));
  const shots = list(ex?.vaccinations).filter((v) => v && typeof v === 'object').map((v) => {
    const diseases = diseasesOf(v.name, v.diseases);
    return { ...v, diseases, name: text(v.name, 120) || (diseases.length ? `Impfung gegen ${diseaseText(diseases)}` : ''), begin: v.date };
  });
  return [...of('impfung', shots), ...of('diagnose', ex?.diagnoses), ...events('eingriff'), ...events('ereignis'), ...of('medikament', ex?.medications), ...of('kontrolle', ex?.checkups)].slice(0, MAX_SUGGESTIONS);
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
    suggestions: suggestionsFromExtraction(ex),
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
    suggestions: list(body?.suggestions).filter((s) => KINDS.includes(s?.kind)).slice(0, MAX_SUGGESTIONS).map((s) => cleanSuggestion(s.kind, s)),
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

// Was vor dem Übernehmen noch fehlt: [{ row, field, text }], row = null für Angaben zum Befund.
// Bei Vorschlägen steht statt der Zeile die Nummer in item.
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
  const taken = new Set();
  (draft.suggestions || []).forEach((s, item) => {
    const bad = (field, message) => out.push({ row: null, item, field, text: message });
    if (s.take == null) bad('take', 'Bitte entscheiden');
    if (!s.take) return;
    if (!s.name) bad('name', 'Name fehlt');
    if (STATUS_OF[s.kind].length && !s.status) bad('status', 'Bitte einen Status wählen');
    if (HISTORY.includes(s.kind)) for (const p of rangeProblems(s.begin, s.end, today)) bad(p.field, p.text);
    if (s.kind === 'impfung') {
      const given = parsePartial(s.begin);
      if (!given) bad('begin', s.begin ? 'Datum ist ungültig, zum Beispiel 09.05.2018, 05.2018 oder 2018' : 'Datum fehlt');
      else if (isBefore(today, given)) bad('begin', 'Datum liegt in der Zukunft');
      if (!s.diseases.length) bad('diseases', 'Bitte ankreuzen, wogegen die Impfung schützt');
    }
    if (s.due && !isDay(s.due)) bad('due', 'Datum ist ungültig');
    const key = `${s.kind} ${s.name.toLowerCase()} ${s.due || ''}${s.kind === 'diagnose' ? '' : parsePartial(s.begin) || ''}`;
    if (s.name && taken.has(key)) bad('name', 'Ist oben schon zum Übernehmen gewählt');
    taken.add(key);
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
