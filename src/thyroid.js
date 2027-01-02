// Schilddrüsenwerte pro Tag: Lage von fT3 und fT4 im Referenzbereich des Befunds und der Jostel-TSH-Index.
// Reine Funktionen ohne Datenbank. Forschungskennzahl, keine Diagnose.
//
// Quelle: Jostel A, Ryder WD, Shalet SM. The use of thyroid function tests in the diagnosis of hypopituitarism:
// definition and evaluation of the TSH Index. Clin Endocrinol (Oxf) 2009;71:529-534. doi:10.1111/j.1365-2265.2009.03534.x
// TSHI = log TSH (mU/l) + 0,1345 × fT4 (pmol/l), Vergleichsgruppe ohne bekannte Schilddrüsen- oder Hypophysenerkrankung:
// Mittel 2,70, Standardabweichung 0,676. «log» ist der natürliche Logarithmus, ausgeschrieben als ln bei
// Dietrich et al. 2016, doi:10.3389/fendo.2016.00057.
import { findOrgan } from './organs.js';
import { findKnowledge } from './knowledge/index.js';
import { valueKey } from './names.js';
import { isDay } from './trends.js';
import { parseNumber } from './review.js';
import { convert } from './units.js';

const BETA = 0.1345;
const MEAN = 2.7;
const SD = 0.676;
const round2 = (x) => Math.round(x * 100) / 100;
export const INDEX_RANGE = { low: round2(MEAN - 2 * SD), high: round2(MEAN + 2 * SD) };

export const KINDS = { tsh: 'TSH', ft3: 'fT3', ft4: 'fT4' };
// Einheiten für die Eingabe von Hand, die erste ist vorgewählt
export const UNITS = { tsh: ['mU/l'], ft3: ['pmol/l', 'pg/ml'], ft4: ['pmol/l', 'ng/dl'] };

// Welcher Wert ist gemeint? Nur genaue Namen, «TSH-Rezeptor-Antikörper» oder «T4 gesamt» sind andere Werte.
// Dieselben Schreibweisen wie bei den übrigen Laborwerten, sonst fehlen fT3 und fT4 hier, obwohl Akte fragen sie zeigt.
const BY_ORGAN = { TSH: 'tsh', fT3: 'ft3', fT4: 'ft4' };
const BY_KEY = { TSH: 'tsh', fT3: 'ft3', fT4: 'ft4' };
export function thyroidKind(parameter) {
  const name = valueKey(parameter);
  if (Object.hasOwn(BY_KEY, name)) return BY_KEY[name];
  const id = findKnowledge(parameter)?.id;
  return id in KINDS ? id : BY_ORGAN[findOrgan(parameter)?.key] || null;
}

// mU/l, mIU/l und µIU/ml sind für TSH dieselbe Einheit
const TSH_UNITS = new Set(['mu/l', 'miu/l', 'mie/l', 'uu/ml', 'uiu/ml', 'uie/ml']);
export function normUnit(kind, unit) {
  const u = String(unit || '').toLowerCase().replace(/\s+/g, '').replace(/[µμ]/g, 'u');
  return kind === 'tsh' && TSH_UNITS.has(u) ? 'mu/l' : u;
}

// Nur für fT3 und fT4. TSH ist stark schief verteilt, dort sagt eine lineare Lage wenig.
// 0 % = unterer, 100 % = oberer Referenzwert. Darunter negativ, darüber mehr als 100.
export function lage({ value, ref_low: lo, ref_high: hi }) {
  if (value == null || lo == null || hi == null || hi <= lo) return null;
  return Math.round(((value - lo) / (hi - lo)) * 100);
}

// Bewertung nach dem Referenzbereich: ausserhalb = auffällig, in den äussersten 10 % des Bereichs = grenzwertig, sonst gut.
// Die Randzone ist eine Festlegung des Portals, keine medizinische Grenze. Ohne Referenzbereich gibt es keine Bewertung.
export const EDGE = 10;
export function bewerte({ value, value_text: text, ref_low: lo, ref_high: hi }) {
  if ((lo == null && hi == null) || (lo != null && hi != null && hi <= lo)) return null;
  const m = String(text || '').match(/^\s*([<>≤≥])\s*(\d+(?:[.,]\d+)?)/);
  if (m) {
    // «< 0,01» ist sicher zu tief, wenn die Grenze höher liegt. Sonst bleibt es offen.
    const x = parseNumber(m[2]);
    if (/[<≤]/.test(m[1]) && lo != null && x < lo) return { stufe: 'auffällig', richtung: 'zu tief' };
    if (/[>≥]/.test(m[1]) && hi != null && x > hi) return { stufe: 'auffällig', richtung: 'zu hoch' };
    return null;
  }
  if (value == null) return null;
  if (lo != null && value < lo) return { stufe: 'auffällig', richtung: 'zu tief' };
  if (hi != null && value > hi) return { stufe: 'auffällig', richtung: 'zu hoch' };
  const at = lage({ value, ref_low: lo, ref_high: hi });
  if (at != null && at < EDGE) return { stufe: 'grenzwertig', richtung: 'eher tief' };
  if (at != null && at > 100 - EDGE) return { stufe: 'grenzwertig', richtung: 'eher hoch' };
  return { stufe: 'gut' };
}

export const tshIndex = (tsh, ft4) => round2(Math.log(tsh) + BETA * ft4);

// «< 0,01» steht zwar mit Zahl in der Datenbank, ist aber keine genaue Messung
const inexact = (r) => r.value == null || /^\s*[<>≤≥]/.test(r.value_text || '');

// Der eine verwendbare Wert des Tages oder der Grund, warum es keinen gibt
function pick(rows, kind, unit, unitText) {
  const name = KINDS[kind];
  if (!rows.length) return { grund: `${name} fehlt an diesem Tag` };
  let usable = rows.filter((r) => normUnit(kind, r.unit) === unit);
  // fT4 in ng/dl oder ng/l wird umgerechnet, ein Wert in der nötigen Einheit geht aber vor
  if (!usable.length && kind === 'ft4') {
    usable = rows.filter((r) => r.unit && r.value != null).flatMap((r) => {
      const value = convert(r.value, r.unit, unitText, name);
      return value == null ? [] : [{ ...r, value, original: `${r.value} ${r.unit}` }];
    });
  }
  if (!usable.length) {
    const other = rows.find((r) => r.unit)?.unit;
    return { grund: other ? `${name} liegt in ${other} vor, nötig ist ${unitText}` : `${name} ohne Einheit` };
  }
  if (usable.some((r) => inexact(r) || !(r.value > 0))) return { grund: `${name} ist kein genauer Zahlenwert` };
  if (new Set(usable.map((r) => r.value)).size > 1) return { grund: `mehrere verschiedene ${name}-Werte am selben Tag` };
  return { value: usable[0].value, original: usable[0].original };
}

// rows: { id, measured_on, parameter, value, value_text, unit, ref_low, ref_high, source }, neuester Tag zuerst
export function buildThyroid(rows) {
  const days = new Map();
  for (const r of rows) {
    const kind = thyroidKind(r.parameter);
    if (!kind || !isDay(r.measured_on) || (r.value == null && !r.value_text)) continue;
    if (!days.has(r.measured_on)) days.set(r.measured_on, { tsh: [], ft3: [], ft4: [] });
    days.get(r.measured_on)[kind].push(r);
  }

  return [...days].sort(([a], [b]) => b.localeCompare(a)).map(([day, d]) => {
    const tsh = pick(d.tsh, 'tsh', 'mu/l', 'mU/l');
    const ft4 = pick(d.ft4, 'ft4', 'pmol/l', 'pmol/l');
    const out = { day, index: null, grund: tsh.grund || ft4.grund || null };
    const index = out.grund ? null : tshIndex(tsh.value, ft4.value);
    if (index != null) Object.assign(out, { index, index_urteil: bewerte({ value: index, ref_low: INDEX_RANGE.low, ref_high: INDEX_RANGE.high }), tsh_wert: tsh.value, ft4_wert: ft4.value, ...(ft4.original && { ft4_original: ft4.original }) });
    for (const kind of Object.keys(KINDS)) {
      const seen = new Map();
      for (const r of d[kind]) {
        // Doppelt erfasst: einmal zeigen, am liebsten die Angabe mit Referenzbereich
        const key = JSON.stringify([normUnit(kind, r.unit), inexact(r) ? r.value_text : r.value]);
        const old = seen.get(key);
        const exact = inexact(r) ? null : r.value;
        const v = {
          wert: exact, text: exact == null ? r.value_text : null, einheit: r.unit || '',
          ref_low: r.ref_low ?? null, ref_high: r.ref_high ?? null, ...(r.ref_source && { ref_source: r.ref_source }), lage: kind === 'tsh' ? null : lage({ ...r, value: exact }),
          urteil: bewerte(r),
        };
        seen.set(key, {
          ...(old && (old.ref_low != null || old.ref_high != null) ? old : v),
          // Nur von Hand eingetragene Werte lassen sich hier löschen
          manuell: [...(old?.manuell || []), ...(r.source === 'manuell' ? [r.id] : [])],
        });
      }
      out[kind] = [...seen.values()];
    }
    // Eine Lage pro Tag und Hormon, bei widersprüchlichen Angaben keine
    const single = (list) => { const l = new Set(list.map((v) => v.lage).filter((x) => x != null)); return l.size === 1 ? [...l][0] : null; };
    out.lage = { ft3: single(out.ft3), ft4: single(out.ft4) };
    out.abstand = out.lage.ft3 != null && out.lage.ft4 != null ? Math.abs(out.lage.ft3 - out.lage.ft4) : null;
    return out;
  });
}

// Eingabe von Hand: { measured_on, tsh: { value, unit, ref_low, ref_high }, ft3: …, ft4: … }. Leere Werte zählen nicht.
export function cleanThyroid(body, today) {
  const day = String(body?.measured_on || '');
  if (!isDay(day)) return { error: 'Bitte ein gültiges Datum angeben.' };
  if (day > today) return { error: 'Das Datum liegt in der Zukunft.' };
  const rows = [];
  for (const [kind, name] of Object.entries(KINDS)) {
    const v = body[kind] || {};
    const filled = (x) => x != null && String(x).trim() !== '';
    if (!filled(v.value)) {
      if (filled(v.ref_low) || filled(v.ref_high)) return { error: `${name}: Der Wert fehlt.` };
      continue;
    }
    const value = parseNumber(v.value);
    if (!(value > 0)) return { error: `${name}: Bitte eine Zahl grösser als 0 eingeben.` };
    if (!UNITS[kind].includes(v.unit)) return { error: `${name}: Unbekannte Einheit.` };
    const ref = {};
    for (const k of ['ref_low', 'ref_high']) {
      ref[k] = filled(v[k]) ? parseNumber(v[k]) : null;
      if (filled(v[k]) && !(ref[k] >= 0)) return { error: `${name}: Der Referenzwert ist keine gültige Zahl.` };
    }
    if (ref.ref_low != null && ref.ref_high != null && ref.ref_low >= ref.ref_high) {
      return { error: `${name}: Der untere Referenzwert muss kleiner sein als der obere.` };
    }
    rows.push({ kind, measured_on: day, parameter: name, value, unit: v.unit, ...ref });
  }
  return rows.length ? { rows } : { error: 'Bitte mindestens einen Wert eingeben.' };
}
