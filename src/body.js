import { buildSummary } from './analysis.js';

// Zuordnung von Messwerten zu Organsystemen. Anpassbar, transparent.
// params: Laborwerte (Befund oder manuell), apple: Apple-Health-Daten
export const SYSTEMS = [
  { id: 'schilddruese', name: 'Schilddrüse', params: ['TSH', 'fT4', 'fT3', 'TPO-Antikörper'] },
  { id: 'blut', name: 'Blut', params: ['Hämoglobin', 'Ferritin', 'Leukozyten', 'Thrombozyten'] },
  { id: 'leber', name: 'Leber', params: ['ALT', 'AST', 'GGT', 'Bilirubin'] },
  { id: 'niere', name: 'Niere', params: ['Kreatinin', 'Harnstoff', 'eGFR'] },
  { id: 'stoffwechsel', name: 'Stoffwechsel', params: ['Glukose', 'HbA1c', 'LDL', 'HDL', 'Triglyzeride', 'Cholesterin'] },
  { id: 'vitamine', name: 'Vitamine & Mineralien', params: ['Vitamin D', 'Vitamin B12', 'Magnesium', 'Zink', 'Calcium', 'Eisen'] },
  { id: 'herz', name: 'Herz & Kreislauf', apple: ['Ruhepuls', 'HRV'] },
  { id: 'aktivitaet', name: 'Aktivität', apple: ['Schritte', 'Aktive Energie'] },
  { id: 'schlaf', name: 'Schlaf', apple: ['Schlaf'] },
  { id: 'gewicht', name: 'Gewicht', apple: ['Gewicht'] },
];

// Status pro System. Keine Gesamtzahl, sondern nachvollziehbare Einzelstatus.
export function bodyView() {
  const s = buildSummary();
  const labs = Object.fromEntries(s.laborwerte.map((l) => [l.parameter, l]));
  const apple = Object.fromEntries(s.apple_verlauf_60_tage.map((a) => [a.parameter, a]));

  return SYSTEMS.map((sys) => {
    if (sys.params) {
      const items = sys.params.map((p) => labs[p]).filter(Boolean);
      const off = items.filter((i) => i.referenz === 'unter Referenz' || i.referenz === 'über Referenz');
      let status = 'keine Daten';
      if (items.length) {
        if (off.length) status = 'auffällig';
        else if (items.every((i) => i.referenz === 'im Referenzbereich')) status = 'im Bereich';
        else status = 'ohne Referenz';
      }
      return {
        id: sys.id,
        name: sys.name,
        status,
        details: items.map((i) => ({
          typ: 'labor',
          parameter: i.parameter,
          wert: i.letzter_wert,
          einheit: i.unit,
          referenz: i.referenz,
          messungen: i.messungen,
          datum: i.letztes_datum,
        })),
      };
    }

    const items = sys.apple.map((p) => apple[p]).filter(Boolean);
    return {
      id: sys.id,
      name: sys.name,
      status: items.length ? 'Trend' : 'keine Daten',
      details: items.map((i) => ({
        typ: 'apple',
        parameter: i.parameter,
        mittel_30_tage: i.mittel_letzte_30_tage,
        veraenderung_prozent: i.veraenderung_prozent,
        tage: i.tage_gesamt,
      })),
    };
  });
}
