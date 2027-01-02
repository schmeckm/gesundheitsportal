// Bereiche des Portals und ihre Unterpunkte. Adresse: #bereich oder #bereich/unterpunkt, leer ist die Startseite.
export const AREAS = [
  { id: '', label: 'Übersicht' },
  { id: 'heute', label: 'Heute' },
  // nav: false -> nicht in der unteren Leiste. Longevity liegt unter Werte, die alte Adresse #longevity bleibt gültig.
  { id: 'werte', label: 'Werte', tabs: [['', 'Alle Werte'], ['ernaehrung', 'Ernährung'], ['schilddruese', 'Schilddrüse'], ['zusammenhaenge', 'Zusammenhänge'], ['befinden', 'Befinden'], ['woche', 'Wochenrückblick'], ['longevity', 'Longevity'], ['longevity-fitness', 'Longevity: Fitness'], ['longevity-vergleich', 'Longevity: Vorher/nachher']] },
  { id: 'longevity', label: 'Longevity', nav: false, tabs: [['', 'Vergleichswert (Forschung)'], ['fitness', 'Fitness'], ['vergleich', 'Vorher und nachher']] },
  { id: 'hinzufuegen', label: 'Hinzufügen' },
  { id: 'akte', label: 'Akte', tabs: [['', 'Krankheitshistorie'], ['vorsorge', 'Vorsorge'], ['impfpass', 'Impfpass'], ['dokumente', 'Dokumente'], ['medikamente', 'Medikamente'], ['notfall', 'Notfallblatt'], ['zeitachse', 'Zeitachse'], ['aenderungen', 'Änderungen']] },
  // Akte fragen: Karte auf der Übersicht, nicht in der unteren Leiste. Adresse #assistant bleibt gültig.
  { id: 'assistant', label: 'Akte fragen', nav: false },
];

// Unbekannte Adressen führen zur Startseite, unbekannte Unterpunkte zum ersten. «Hinzufügen» prüft seine Formulare selbst.
export function parseHash(hash) {
  const [page, sub = ''] = hash.replace(/^#/, '').split('/');
  const area = AREAS.find((a) => a.id === page);
  if (!area) return { page: '', sub: '' };
  if (page === 'hinzufuegen') return { page, sub };
  return { page, sub: area.tabs?.some(([id]) => id === sub) ? sub : '' };
}
