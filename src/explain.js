import { buildSeries } from './trends.js';

// Stellt zusammen, was für die Erklärung eines einzelnen Werts an die Anthropic-API geht:
// nur die Messungen dieses Werts, ohne Labor, Praxis, Befund oder andere Werte.
const MAX_POINTS = 24;
const round = (x) => Math.round(x * 100) / 100;

function status(p) {
  if (p.ref_low == null && p.ref_high == null) return 'ohne Referenzbereich';
  if (p.ref_low != null && p.value < p.ref_low) return 'unter Referenzbereich';
  if (p.ref_high != null && p.value > p.ref_high) return 'über Referenzbereich';
  return 'im Referenzbereich';
}

// Tageswerte (Apple Health) als Monatsmittel, sonst wären es Tausende Zahlen
function monthly(points) {
  const months = new Map();
  for (const p of points) {
    const g = months.get(p.day.slice(0, 7)) || [];
    g.push(p.value);
    months.set(p.day.slice(0, 7), g);
  }
  return [...months].map(([monat, v]) => ({ monat, mittel: round(v.reduce((a, b) => a + b, 0) / v.length), tage: v.length }));
}

// rows: Zeilen eines einzigen Parameters aus measurements
export function buildExplainData(parameter, rows) {
  const { series, undated, textual } = buildSeries(rows.filter((r) => r.source !== 'apple'));
  const apple = buildSeries(rows.filter((r) => r.source === 'apple')).series;
  return {
    parameter,
    reihen: [
      ...series.map((s) => ({
        einheit: s.unit || null,
        messungen: s.points.length,
        werte: s.points.slice(-MAX_POINTS).map((p) => ({ datum: p.day, wert: p.value, ref_min: p.ref_low, ref_max: p.ref_high, status: status(p) })),
      })),
      ...apple.map((s) => ({ einheit: s.unit || null, messungen: s.points.length, quelle: 'Apple Health', monatsmittel: monthly(s.points).slice(-MAX_POINTS) })),
    ],
    ohne_datum: undated.slice(-MAX_POINTS).map((u) => ({ wert: u.value, einheit: u.unit })),
    ohne_zahl: textual.slice(-MAX_POINTS).map((t) => ({ datum: t.day, text: t.text })),
  };
}

export const EXPLAIN_TASK = `Erkläre diesen einen Wert und ordne die Messungen ein. Höchstens 200 Wörter, einfache Sprache, mit diesen Überschriften:
### Was der Wert zeigt
### Deine Messungen
### Fragen für den Arzttermin
Regeln:
- Nutze nur die Zahlen und Referenzbereiche aus den Daten. Fehlt ein Referenzbereich, sag das und nenne keinen eigenen.
- Vergleiche Messungen mit verschiedenen Einheiten nicht miteinander.
- Bei nur einer Messung gibt es keinen Trend. Sag das.
- Nenne keine Ursachen und keine Vermutung über diese Person. Schlage stattdessen Fragen für den Arzttermin vor.
- Unter der letzten Überschrift stehen 2 bis 3 kurze Fragen.`;
