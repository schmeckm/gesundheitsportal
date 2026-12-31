// Datum, das auch nur aus Jahr oder Monat und Jahr bestehen darf. Gespeichert als "2018", "2018-05" oder "2018-05-09".
// So sortieren die Texte richtig: Ein Eintrag mit nur einem Jahr steht am Anfang dieses Jahres.
import { isDay } from './trends.js';

// Liest "2018", "5.2018", "9.5.2018" und die gespeicherte Form. Leer = '', unlesbar = null.
export function parsePartial(x) {
  const s = String(x ?? '').trim();
  if (!s) return '';
  let m = s.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
  if (!m) {
    const d = s.match(/^(?:(?:(\d{1,2})\s*\.\s*)?(\d{1,2})\s*[./]\s*)?(\d{4})$/);
    if (!d) return null;
    m = [s, d[3], d[2]?.padStart(2, '0'), d[1]?.padStart(2, '0')];
  }
  const [, y, mo, t] = m;
  if (y < '1900' || !isDay(`${y}-${mo || '01'}-${t || '01'}`)) return null;
  return [y, mo, t].filter(Boolean).join('-');
}

export const formatPartial = (d) => (d ? d.split('-').reverse().join('.') : '');
export const firstDay = (d) => `${d}-01-01`.slice(0, 10);
export const lastDay = (d) => {
  if (d.length === 10) return d;
  const [y, m = '12'] = d.split('-');
  return `${y}-${m}-${new Date(Date.UTC(Number(y), Number(m), 0)).getUTCDate()}`;
};

// Verglichen wird nur so genau, wie beide Angaben sind: 2018 und 2018-05 widersprechen sich nicht
export const isBefore = (a, b) => {
  const n = Math.min(a.length, b.length);
  return a.slice(0, n) < b.slice(0, n);
};
export const compatible = (a, b) => !a || !b || a.startsWith(b) || b.startsWith(a);

// Beginn und Ende gemeinsam prüfen: [{ field, text }], leer wenn alles stimmt
export function rangeProblems(begin, end, today) {
  const out = [];
  const [b, e] = [parsePartial(begin), parsePartial(end)];
  for (const [field, label, d] of [['begin', 'Beginn', b], ['end', 'Ende', e]]) {
    if (d == null) out.push({ field, text: `${label} bitte als Jahr, Monat und Jahr oder Datum angeben, zum Beispiel 2018, 05.2018 oder 09.05.2018` });
    else if (d && isBefore(today, d)) out.push({ field, text: `${label} liegt in der Zukunft` });
  }
  if (!out.length && b && e && isBefore(e, b)) out.push({ field: 'end', text: 'Ende liegt vor dem Beginn' });
  return out;
}
