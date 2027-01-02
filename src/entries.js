// Schnelles Erfassen: Mahlzeiten, Vitalwerte und Symptome mit Datum und Uhrzeit.
// Eigene Tabelle statt measurements, damit ein Gewicht oder Blutdruck nie als Laborwert zählt
// (Erinnerung an die Laborkontrolle, Auswertung, Zusammenhänge).
import { isDay } from './trends.js';

export const MEALS = ['Frühstück', 'Mittag', 'Abend', 'Snack'];
const MMOL = 'mmol/l';
const MGDL = 'mg/dl';

// Grenzen fangen nur Tippfehler ab. Es sind keine Referenzbereiche.
export const VITALS = {
  Gewicht: { units: { kg: [20, 400], lbs: [44, 880] }, store: { lbs: ['kg', 0.45359237] } },
  Blutzucker: { units: { [MMOL]: [0.5, 60], [MGDL]: [10, 1000] }, contexts: ['nüchtern', 'nach dem Essen'] },
  Blutdruck: { units: { mmHg: [50, 300] }, second: [20, 200] },
  Herzfrequenz: { units: { 'Schläge/min': [20, 260] } },
};

export const DURATIONS = ['unter 1 Stunde', 'einige Stunden', '1 Tag', 'mehrere Tage'];

const num = (x) => {
  const s = String(x ?? '').trim();
  return /^\d+([.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : null;
};
const between = (x, [lo, hi]) => x != null && x >= lo && x <= hi;

// Uhrzeit vor Ort, wie eingegeben: JJJJ-MM-TTThh:mm
function cleanTime(at, today) {
  const s = String(at || '').slice(0, 16);
  if (!isDay(s.slice(0, 10)) || !/^T([01]\d|2[0-3]):[0-5]\d$/.test(s.slice(10))) return { error: 'Datum oder Uhrzeit fehlt' };
  // Ein Tag Spielraum, falls das Handy in einer anderen Zeitzone ist
  const limit = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  if (s.slice(0, 10) > limit) return { error: 'Das Datum liegt in der Zukunft' };
  return { at: s };
}

// Liefert { entry } oder { error }
export function cleanEntry(b, today) {
  const t = cleanTime(b?.at, today);
  if (t.error) return t;
  const note = String(b.note || '').trim().slice(0, 500) || null;
  const duration = DURATIONS.includes(b.duration) ? b.duration : null;
  if (b.duration && !duration) return { error: 'Unbekannte Dauer' };
  const entry = { kind: b.kind, name: String(b.name || '').trim().slice(0, 60), at: t.at, value: null, value2: null, unit: null, context: null, note, duration: b.kind === 'symptom' ? duration : null };

  if (b.kind === 'mahlzeit') {
    if (!MEALS.includes(entry.name)) return { error: 'Unbekannte Mahlzeit' };
    if (!note) return { error: 'Bitte kurz notieren, was du gegessen hast' };
    return { entry };
  }
  if (b.kind === 'symptom') {
    if (!entry.name) return { error: 'Symptom fehlt' };
    if (![1, 2, 3].includes(b.value)) return { error: 'Bitte die Stärke wählen' };
    return { entry: { ...entry, value: b.value } };
  }
  if (b.kind !== 'vital' || !Object.hasOwn(VITALS, entry.name)) return { error: 'Unbekannte Art von Eintrag' };

  const def = VITALS[entry.name];
  if (!Object.hasOwn(def.units, b.unit)) return { error: 'Unbekannte Einheit' };
  const range = def.units[b.unit];
  entry.unit = b.unit;
  entry.value = num(b.value);
  const what = def.second ? 'Der obere Wert' : 'Der Wert';
  if (!between(entry.value, range)) return { error: `${what} muss eine Zahl zwischen ${range[0]} und ${range[1]} sein` };
  if (def.second) {
    entry.value2 = num(b.value2);
    if (!between(entry.value2, def.second)) return { error: `Der untere Wert muss eine Zahl zwischen ${def.second[0]} und ${def.second[1]} sein` };
    if (entry.value2 >= entry.value) return { error: 'Der obere Wert muss höher sein als der untere' };
  }
  // Pfund gleich in kg ablegen, damit Verlauf, BMI und Körperkarte nur eine Einheit kennen
  const store = def.store?.[b.unit];
  if (store) {
    entry.unit = store[0];
    entry.value = Math.round(entry.value * store[1] * 100) / 100;
  }
  if (def.contexts?.includes(b.context)) entry.context = b.context;
  return { entry };
}

const STRENGTH = { 1: 'leicht', 2: 'mittel', 3: 'stark' };
export function entryText(e) {
  if (e.kind === 'symptom') return [STRENGTH[e.value], e.duration].filter(Boolean).join(', ');
  if (e.kind === 'mahlzeit') return e.note;
  return `${e.value2 == null ? e.value : `${e.value}/${e.value2}`} ${e.unit}${e.context ? `, ${e.context}` : ''}`;
}
