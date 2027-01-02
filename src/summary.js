// Arzt-Zusammenfassung: gleiche Laborwerte einmal zeigen, auch wenn sie unter anderem Namen,
// in anderer Einheit oder aus einem zweiten Import noch einmal gelesen wurden.
import { portalName } from './names.js';
import { compare } from './duplicates.js';

export const summaryName = (parameter) => portalName(parameter);

export function forSummary(rows) {
  return rows.map((r) => ({ ...r, parameter: summaryName(r.parameter) }));
}

// Dieselbe Messung zählt einmal. Bleibt die Angabe mit Referenzbereich.
export function uniqueMeasurements(rows) {
  const kept = [];
  for (const r of rows) {
    const i = kept.findIndex((k) => compare(k, r) === 'gleich');
    if (i < 0) {
      kept.push(r);
      continue;
    }
    const old = kept[i];
    const out = (v) => v.value != null && ((v.ref_low != null && v.value < v.ref_low) || (v.ref_high != null && v.value > v.ref_high));
    // Dieselbe Messung: die Angabe ausserhalb des Bereichs behalten, sonst die mit Referenzbereich
    if (!out(old) && out(r)) kept[i] = r;
    else if (old.ref_low == null && old.ref_high == null && (r.ref_low != null || r.ref_high != null)) kept[i] = r;
  }
  return kept;
}
