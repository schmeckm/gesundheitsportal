// Verschiedene Namen für denselben Laborwert. Der erste Name jeder Zeile ist der Standardname im Portal.
// Nur genaue Treffer zählen, geraten wird nicht.
const GROUPS = [
  // Schilddrüse und Hormone
  ['TSH', 'TSH basal', 'basales TSH', 'TSH sensitiv', 'TSH ultrasensitiv', 'Thyreotropin'],
  ['fT4', 'Freies T4', 'T4 frei', 'T4 freies', 'Freies Thyroxin', 'Thyroxin frei', 'Freies Thyroxin (T4)', 'Freies T4 (fT4)'],
  ['fT3', 'Freies T3', 'T3 frei', 'T3 freies', 'Freies Trijodthyronin', 'Trijodthyronin frei', 'Freies Trijodthyronin (T3)', 'Freies T3 (fT3)'],
  ['TPO-Antikörper', 'TPO-AK', 'Anti-TPO', 'Anti-TPO-Antikörper', 'Anti-TPO-AK', 'Thyreoperoxidase-Antikörper', 'Thyreoperoxidase (TPO-AK)'],
  ['Thyreoglobulin-Antikörper', 'Tg-AK', 'TAK', 'Anti-Tg', 'Tg-Antikörper', 'Thyreoglobulin-Antikörper (TAK)'],
  ['TSH-Rezeptor-Antikörper', 'TRAK', 'TSH-Rezeptor-AK', 'TSH-Rezeptor Antikörper (TRAK)'],
  ['Thyreoglobulin'],
  ['FSH', 'Follitropin', 'Follikelstimulierendes Hormon'], ['LH', 'Luteinisierendes Hormon', 'Luteinisierendes Hormon (LH)'], ['Prolaktin'],
  ['Testosteron', 'Testosteron gesamt', 'Gesamt-Testosteron'],
  // Blutbild
  ['Leukozyten', 'Leukocyten', 'WBC'], ['Erythrozyten', 'Erythrocyten', 'RBC'], ['Hämoglobin', 'Hb', 'Haemoglobin'], ['Hämatokrit', 'Hkt', 'Hk'],
  ['MCV', 'Mittleres Zellvolumen'], ['MCH', 'Mittleres korpuskuläres Hämoglobin'], ['MCHC', 'Mittlere zelluläre Hämoglobinkonzentration'],
  ['RDW', 'EVB', 'Erythrozytenverteilungsbreite', 'Erythrozytenverteilungsbreite (EVB)', 'RDW-CV'], ['RDW-SD', 'EVB-SD', 'Erythrozytenverteilungsbreite (EVB-SD)'],
  ['Thrombozyten', 'Thrombocyten', 'PLT'], ['MPV', 'Mittleres Thrombozytenvolumen'], ['PDW', 'PDW-SD', 'Thrombozytenverteilungsbreite (PDW-SD)'],
  ['P-LCR', 'Anteil großzelliger Thrombozyten (P-LCR), %'], ['Thrombokrit'],
  ['Neutrophile', 'Neutrophiler', 'Neutrophile Granulozyten'], ['Lymphozyten'], ['Monozyten'],
  ['Eosinophile', 'Eosinophiler', 'Eosinophile Granulozyten'], ['Basophile', 'Basophiler', 'Basophile Granulozyten'],
  ['Unreife Granulozyten'], ['Retikulozyten'], ['Normoblasten'],
  // Gerinnung
  ['Quick', 'Quick-Wert', 'Thromboplastinzeit'], ['INR', 'INR-Wert'], ['PTT', 'aPTT', 'Aktivierte Partielle Thromboplastinzeit (aPTT)'], ['D-Dimere', 'D-Dimer'],
  // Leber, Pankreas, Muskel, Herz
  ['ALT', 'GPT', 'ALAT', 'GPT/ALT', 'ALT/GPT', 'GPT (ALT)', 'ALT (GPT)', 'GPT (ALAT)', 'ALAT (GPT)', 'Alanin-Aminotransferase (ALT)'],
  ['AST', 'GOT', 'ASAT', 'GOT/AST', 'AST/GOT', 'GOT (AST)', 'AST (GOT)', 'GOT (ASAT)', 'ASAT (GOT)', 'Aspartat-Aminotransferase (AST)'],
  ['GGT', 'Gamma-GT', 'γ-GT', 'g-GT', 'yGT', 'Gamma-GT (GGT)', 'Gamma-Glutamyltransferase (GGT)'],
  ['Alkalische Phosphatase', 'AP', 'ALP', 'Alkalische Phosphatase (AP)', 'Alkalische Phosphatase (ALP)'],
  ['Bilirubin', 'Bilirubin gesamt', 'Gesamtbilirubin'], ['Albumin'], ['Gesamteiweiß', 'Gesamtprotein'],
  ['LDH', 'Laktatdehydrogenase', 'Lactatdehydrogenase'], ['Lipase', 'Lipase, Serum'], ['Kreatinkinase', 'CK', 'Creatinkinase', 'Kreatinkinase (CK)'],
  ['Troponin T', 'Troponin T hs', 'hs-Troponin T'], ['NT-proBNP', 'NT-Pro B-Type Natriuretic Peptide, serum'],
  // Niere
  ['Kreatinin', 'Creatinin', 'Serumkreatinin', 'Kreatinin i.S.'],
  ['eGFR', 'GFR', 'eGFR CKD-EPI', 'GFR CKD-EPI', 'eGFR (CKD-EPI)', 'GFR (CKD-EPI)', 'Glomeruläre Filtrationsrate', 'Glomeruläre Filtrationsrate (GFR)'],
  ['Harnstoff'], ['Harnstoff-Stickstoff (BUN)', 'Harnstoff-N', 'BUN', 'Blut-Harnstoff-Stickstoff'], ['Harnsäure', 'Harnsäure, Serum'], ['PSA', 'PSA gesamt', 'Prostataspezifisches Antigen, gesamt'],
  // Stoffwechsel
  ['Cholesterin', 'Cholesterin gesamt', 'Gesamtcholesterin', 'Cholesterol'], ['LDL', 'LDL-Cholesterin', 'LDL-C'], ['HDL', 'HDL-Cholesterin', 'HDL-C'],
  ['Non-HDL-Cholesterin', 'Non-HDL', 'Nicht-HDL-Cholesterin'], ['Triglyzeride', 'Triglyceride', 'Neutralfette'], ['Lipoprotein (a)', 'Lp(a)'], ['Atherogener Index'],
  ['Glukose', 'Glucose', 'Blutzucker'], ['HbA1c', 'Hämoglobin A1c', 'Hämoglobin A1c (HbA1c)'], ['Mittlere Blutglukose', 'Errechnete mittlere Blutglukose (ADAG)'],
  // Vitamine, Mineralstoffe, Eisen, Entzündung
  ['Vitamin D', '25-OH-Vitamin D', 'Vitamin D3', '25-OH-Vitamin D3', '25-Hydroxy-Vitamin D', 'Vitamin D 25-OH', 'Vitamin D, 25-Hydroxy-Vitamin-D'],
  ['Vitamin B12', 'B12', 'Cobalamin'], ['Folsäure', 'Folat'], ['Calcium', 'Kalzium', 'Calcium, Serum'], ['Magnesium', 'Magnesium, Serum'],
  ['Kalium', 'Kalium, Serum'], ['Natrium', 'Natrium, Serum'], ['Chlorid', 'Chlorid, Serum'],
  ['Eisen'], ['Ferritin'], ['Transferrin'], ['Transferrinsättigung'], ['CRP', 'C-reaktives Protein', 'C-reaktives Protein (CRP)'],
  ['Hämolyse-Index', 'Index Hemolysis'], ['Ikterus-Index', 'Index Icterus'], ['Lipämie-Index', 'Index Lipemia'],
];

const norm = (s) => String(s || '').toLowerCase().replace(/ß/g, 'ss').replace(/[^a-z0-9äöüγ]/g, '');
const KNOWN = new Map(GROUPS.flatMap((names) => names.map((n) => [norm(n), names[0]])));

// Standardname, unter dem gleiche Laborwerte zusammenfinden. Unbekannte Namen bleiben für sich.
export function valueKey(parameter) {
  const n = norm(parameter);
  // Glukose im Urin ist kein Blutzucker
  if (/urin|liquor|stuhl/i.test(parameter || '')) return n;
  return KNOWN.get(n) || n;
}

// Name aus einem Ornament-Export in den Standardnamen des Portals übersetzen
export function portalName(name) {
  const urine = name.match(/^(.+), (?:qualitativer )?Urin$/);
  if (urine) return `${urine[1] === 'pH-Wert' ? 'pH' : urine[1]} im Urin`;
  if (name === 'Spezifisches Uringewicht') return 'Spezifisches Gewicht im Urin';
  const known = KNOWN.get(norm(name));
  if (!known) return name;
  return / %$/.test(name) && !/,/.test(name) ? `${known} %` : known;
}
