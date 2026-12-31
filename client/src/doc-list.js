// Titel, Filter und Sortierung der Dokumentenliste. Ohne React, damit es sich leicht testen lässt.
export const FILTERS = [
  ['alle', 'Alle Dokumente', () => true],
  ['review', 'Zu prüfen', (d) => d.status === 'review'],
  ['done', 'Übernommen', (d) => d.status === 'done'],
  ['error', 'Nicht erkannt', (d) => d.status === 'error'],
];
export const SORTS = [['befund', 'Nach Befunddatum'], ['upload', 'Nach Hochladedatum']];

export function docTitle(d) {
  const more = d.value_count - 1;
  if (d.first_parameter) return more > 0 ? `${d.first_parameter} und ${more} ${more === 1 ? 'weiterer' : 'weitere'}` : d.first_parameter;
  if (d.status === 'error') return 'Unbekanntes Dokument';
  return d.doc_type || d.filename;
}

// Neueste zuerst. Ohne Befunddatum steht ein Dokument oben, dort fehlt meistens noch etwas.
export function arrange(docs, filter, sort) {
  const keep = (FILTERS.find(([id]) => id === filter) || FILTERS[0])[2];
  const key = (d) => (sort === 'upload' ? d.created_at || '' : d.doc_date || '9999');
  return docs.filter(keep).sort((a, b) => key(b).localeCompare(key(a)) || b.id - a.id);
}

// Die Datenbank speichert den Zeitpunkt in UTC
export function uploadDay(createdAt, now = new Date()) {
  if (!createdAt) return '';
  const at = new Date(`${createdAt.replace(' ', 'T')}Z`);
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const ago = Math.round((day(now) - day(at)) / 86400000);
  if (ago === 0) return 'heute';
  if (ago === 1) return 'gestern';
  return `am ${at.toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric' })}`;
}

// Eine Zahl mit Vergleichszeichen im Original ("< 0,5") soll auch so dastehen
export const shownValue = (v) => (v.value == null || /^[<>≤≥]/.test(v.value_text || '') ? v.value_text ?? '' : String(v.value));

// Status nur, wenn der Befund selbst einen Referenzbereich nennt
export function refStatus(v) {
  if (v.value == null || (v.ref_low == null && v.ref_high == null)) return null;
  if (v.ref_low != null && v.value < v.ref_low) return 'low';
  if (v.ref_high != null && v.value > v.ref_high) return 'high';
  return 'ok';
}
export function refText(v) {
  if (v.ref_low != null && v.ref_high != null) return `Referenz ${v.ref_low} bis ${v.ref_high}`;
  if (v.ref_low != null) return `Referenz ab ${v.ref_low}`;
  if (v.ref_high != null) return `Referenz bis ${v.ref_high}`;
  return '';
}
