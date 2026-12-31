import { fmtDate } from './api.js';

const join = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} und ${xs.at(-1)}`);
// Lange Listen kürzen, die Einzelwerte stehen in der Körper-Übersicht
const short = (xs, max = 5) => (xs.length > max ? `${xs.slice(0, max).join(', ')} und ${xs.length - max} weitere` : join(xs));

// Text der Gesamtstatus-Zeile. Nur zählen, nichts deuten und keine Krankheit nennen.
export function headline(g) {
  const details = [];
  const out = g.ausserhalb.length;
  if (g.bewertet) {
    details.push(out
      ? `${out} von ${g.bewertet} ${g.bewertet === 1 ? 'Laborwert liegt' : 'Laborwerten liegen'} ausserhalb des Referenzbereichs: ${short(g.ausserhalb)}. Neueste Messung vom ${fmtDate(g.letzte_messung)}.`
      : `${g.bewertet === 1 ? 'Der bewertete Laborwert liegt' : `Alle ${g.bewertet} bewerteten Laborwerte liegen`} im Referenzbereich. Neueste Messung vom ${fmtDate(g.letzte_messung)}.`);
  }
  if (g.abweichend.length) details.push(`${join(g.abweichend)} ${g.abweichend.length === 1 ? 'weicht' : 'weichen'} vom eigenen Verlauf ab.`);
  if (out) return { title: 'Auffälligkeiten, bitte mit Ärztin oder Arzt besprechen', details };
  if (g.bewertet) return { title: 'Laborwerte im Referenzbereich', details };
  return { title: g.abweichend.length ? 'Noch keine Laborwerte zum Einordnen' : 'Noch nichts zum Einordnen', details: [...details, 'Sobald ein Befund mit Referenzbereich übernommen ist, steht hier der Gesamtstatus.'] };
}
