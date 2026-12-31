// Einheiten lesen und ineinander umrechnen. Gespeichert wird immer der Originalwert,
// umgerechnet wird erst beim Anzeigen und Vergleichen.
import { valueKey } from './names.js';

// Molare Massen in g/mol, nur für Werte, bei denen Labore zwischen Masse und Stoffmenge wechseln.
// Geprüft in test/units.test.js gegen die Umrechnungstabellen von Labcorp, Mayo Clinic Laboratories und MSD Manual.
const MOLAR_MASS = {
  Cholesterin: 386.65, HDL: 386.65, LDL: 386.65, 'Non-HDL-Cholesterin': 386.65,
  Triglyzeride: 885.4, Kreatinin: 113.12, Glukose: 180.16, 'Mittlere Blutglukose': 180.16, Bilirubin: 584.66, Harnsäure: 168.11, Harnstoff: 60.06,
  Eisen: 55.845, Calcium: 40.078, Magnesium: 24.305, fT3: 650.97, fT4: 776.87, Testosteron: 288.42,
  'Vitamin B12': 1355.4, 'Vitamin D': 400.64, Folsäure: 441.4,
};

const PREFIX = { '': 0, k: 3, d: -1, m: -3, u: -6, n: -9, p: -12, f: -15 };
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';

// Liefert { dim, exp }: Art der Einheit und Zehnerpotenz zur Grundeinheit (g/L, mol/L, U/L, 1/L, Anteil)
export function parseUnit(unit) {
  const s = String(unit || '').normalize('NFC').replace(/\s+/g, '')
    .replace(/[µμ]/g, 'u').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => SUP.indexOf(c)).replace(/^[×x*]/, '');
  if (!s) return { dim: '', exp: 0 };
  if (s === '%') return { dim: 'anteil', exp: -2 };
  if (s === '‰') return { dim: 'anteil', exp: -3 };
  if (/^l\/l$/i.test(s)) return { dim: 'anteil', exp: 0 };
  // Zellzahlen: G/l und T/l nur mit grossem Buchstaben, g/l ist Gramm
  let m = s.match(/^([GT])\/[lL]$/);
  if (m) return { dim: 'zahl', exp: m[1] === 'G' ? 9 : 12 };
  const low = s.toLowerCase().replace(/mc(?=g|mol|l|u)/g, 'u').replace(/i\.?[eu]\.?(?=\/)/, 'u');
  m = low.match(/^(?:10(?:\^|\*|e)?(\d{1,2})|(tsd\.?|mio\.?))?\/([munpf]?)l$/);
  if (m) return { dim: 'zahl', exp: (m[1] ? Number(m[1]) : m[2] ? (m[2].startsWith('t') ? 3 : 6) : 0) - PREFIX[m[3]] };
  m = low.match(/^([kmunpf]?)(g|mol|u)\/([dmunpf]?)l$/);
  if (m) return { dim: { g: 'masse', mol: 'stoffmenge', u: 'aktivität' }[m[2]], exp: PREFIX[m[1]] - PREFIX[m[3]] };
  return { dim: `=${low}`, exp: 0 }; // unbekannt: nur mit sich selbst vergleichbar
}

const shift = (x, n) => (n === 0 ? x : Number((n > 0 ? x * 10 ** n : x / 10 ** -n).toPrecision(8)));

// Rechnet um, oder gibt null, wenn es dafür keinen belegten Faktor gibt
export function convert(value, from, to, parameter) {
  const a = parseUnit(from);
  const b = parseUnit(to);
  if (a.dim === b.dim) return shift(value, a.exp - b.exp);
  const molar = MOLAR_MASS[valueKey(parameter)];
  if (!molar) return null;
  let base;
  if (a.dim === 'masse' && b.dim === 'stoffmenge') base = value / molar;
  else if (a.dim === 'stoffmenge' && b.dim === 'masse') base = value * molar;
  else return null;
  return Number((base * 10 ** (a.exp - b.exp)).toPrecision(4));
}

// Bringt Messungen eines Werts auf die Einheit der neuesten, damit deren Zahl genau wie im Befund bleibt.
// Nicht umrechenbare Zeilen bleiben unverändert mit ihrer eigenen Einheit. original steht nur da, wenn sich die Zahl ändert.
export function unify(rows, parameter) {
  if (!rows.length) return [];
  const last = rows.reduce((a, r) => (r.measured_on >= a.measured_on ? r : a));
  const unit = last.unit || '';
  return rows.map((r) => {
    if ((r.unit || '') === unit) return r;
    const f = (x) => (x == null ? null : convert(x, r.unit, unit, parameter));
    const value = f(r.value);
    if (value == null) return r;
    const out = { ...r, value, unit, ref_low: f(r.ref_low), ref_high: f(r.ref_high) };
    return value === r.value ? out : { ...out, original: `${r.value} ${r.unit}` };
  });
}
