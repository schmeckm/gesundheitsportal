// Bereiche des Portals und ihre Unterpunkte. Adresse: #bereich oder #bereich/unterpunkt, leer ist die Startseite.
export const AREAS = [
  { id: '', label: 'Übersicht' },
  { id: 'heute', label: 'Heute' },
  { id: 'werte', label: 'Werte', tabs: [['', 'Alle Werte'], ['ernaehrung', 'Ernährung'], ['schilddruese', 'Schilddrüse'], ['zusammenhaenge', 'Zusammenhänge'], ['befinden', 'Befinden'], ['woche', 'Wochenrückblick']] },
  { id: 'longevity', label: 'Longevity', tabs: [['', 'Biologisches Alter'], ['fitness', 'Fitness'], ['vergleich', 'Vorher und nachher']] },
  { id: 'hinzufuegen', label: 'Hinzufügen' },
  { id: 'akte', label: 'Akte', tabs: [['', 'Krankheitshistorie'], ['vorsorge', 'Vorsorge'], ['impfpass', 'Impfpass'], ['dokumente', 'Dokumente'], ['medikamente', 'Medikamente'], ['notfall', 'Notfallblatt'], ['zeitachse', 'Zeitachse'], ['aenderungen', 'Änderungen']] },
  { id: 'assistant', label: 'Akte fragen' },
];

// Unbekannte Adressen führen zur Startseite, unbekannte Unterpunkte zum ersten. «Hinzufügen» prüft seine Formulare selbst.
export function parseHash(hash) {
  const [page, sub = ''] = hash.replace(/^#/, '').split('/');
  const area = AREAS.find((a) => a.id === page);
  if (!area) return { page: '', sub: '' };
  if (page === 'hinzufuegen') return { page, sub };
  return { page, sub: area.tabs?.some(([id]) => id === sub) ? sub : '' };
}
