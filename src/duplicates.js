// Regel für mehrere Befunde vom selben Tag, für alle Wege ins Portal gleich:
// gleicher Wert zählt einmal, neue Werte kommen dazu, abweichende Ergebnisse stehen nebeneinander zur Entscheidung.
import { valueKey } from './names.js';
import { parseUnit, convert } from './units.js';
import { parseNumber } from './review.js';

const TOLERANCE = 0.01; // nur nach einer Umrechnung, wegen gerundeter Angaben

const plain = (s) => String(s ?? '').toLowerCase().replace(/\s+/g, '').replace(',', '.')
  .replace(/^negative$/, 'negativ').replace(/^positive$/, 'positiv');
// "< 5" und 5 gelten als gleich, weil manche Quellen das Zeichen weglassen
const numberOf = (r) => r.value ?? parseNumber(String(r.value_text ?? '').replace(/^\s*[<>≤≥]\s*/, ''));

// 'gleich', 'anders' oder null, wenn die beiden Angaben nichts miteinander zu tun haben (etwa Prozent und Anzahl)
export function compare(a, b) {
  if (a.measured_on !== b.measured_on || valueKey(a.parameter) !== valueKey(b.parameter)) return null;
  const [x, y] = [numberOf(a), numberOf(b)];
  if (x == null || y == null) {
    if ((x == null) !== (y == null) && a.unit && b.unit && parseUnit(a.unit).dim !== parseUnit(b.unit).dim) return null;
    return plain(a.value ?? a.value_text) === plain(b.value ?? b.value_text) ? 'gleich' : 'anders';
  }
  if (!a.unit || !b.unit) return x === y ? 'gleich' : 'anders';
  const c = convert(x, a.unit, b.unit, a.parameter);
  if (c == null) return null;
  return c === y || (c !== x && Math.abs(c - y) <= TOLERANCE * Math.abs(y)) ? 'gleich' : 'anders';
}

const asRow = (v) => {
  const value = parseNumber(v.value);
  return { measured_on: v.measured_on, parameter: v.parameter, value, value_text: value == null ? v.value : null, unit: v.unit };
};
const show = (r) => `${r.value ?? r.value_text ?? '–'}${r.unit ? ` ${r.unit}` : ''}`;

// Setzt bei jedem Wert known (steht schon da) und others (andere Ergebnisse vom selben Tag).
// Bekannte Werte sind gestrichen, ausser sie wurden bewusst wieder aufgenommen (keep).
// existing: Zeilen aus measurements ohne Apple Health
export function markDuplicates(draft, existing) {
  const seen = existing.slice();
  return {
    ...draft,
    values: draft.values.map((v) => {
      const row = asRow(v);
      const results = v.value ? seen.map((e) => [compare(row, e), e]) : [];
      const known = results.some(([r]) => r === 'gleich');
      const others = known ? [] : [...new Set(results.filter(([r]) => r === 'anders').map(([, e]) => show(e)))];
      // Früher automatisch gestrichen, inzwischen aber nicht mehr doppelt: wieder aufnehmen
      const removed = known ? !v.keep : v.removed && !v.known;
      if (!removed) seen.push(row);
      return { ...v, known, others, removed };
    }),
  };
}

// Schreibt einen Wert unter dem Namen, den er im Portal schon hat ("GOT" statt "AST"), damit es ein Verlauf bleibt
export function adoptNames(draft, existing) {
  return {
    ...draft,
    values: draft.values.map((v) => {
      if (!v.parameter || existing.some((e) => e.parameter === v.parameter)) return v;
      const { dim } = parseUnit(v.unit);
      const hit = existing.find((e) => valueKey(e.parameter) === valueKey(v.parameter)
        && (parseUnit(e.unit).dim === dim || convert(1, v.unit, e.unit, v.parameter) != null));
      if (!hit) return v;
      return { ...v, parameter: hit.parameter, hint: [v.hint, `Im Befund: ${v.parameter}`].filter(Boolean).join('. ') };
    }),
  };
}
