// Alle Formeln des Portals an einer Stelle. Daraus entstehen die Hilfe neben jedem berechneten Wert (<Formel id="…">)
// und die Liste «Formeln» im Benutzermenü. Ein neuer berechneter Wert braucht hier einen Eintrag.
//
// title    Name des Werts
// group    Überschrift in der Liste
// formula  die Formel, Zeilenumbruch mit \n. Dezimalpunkt wie in den angezeigten Werten.
// text     was der Wert sagt und was die Teile der Formel bedeuten
// limits   was er nicht sagt, wann er nicht gilt (freiwillig)
// source   { name, url } der geprüften Quelle, oder null, wenn die Regel vom Portal selbst stammt
export const FORMULAS = {
  'jostel-index': {
    title: 'Jostel-TSH-Index',
    group: 'Schilddrüse',
    formula: 'Index = ln(TSH) + 0.1345 × fT4',
    text: 'TSH in mU/l, fT4 in pmol/l, ln ist der natürliche Logarithmus. Der Index schätzt, wie stark die Hirnanhangdrüse TSH bildet, wenn man die Bremswirkung von fT4 herausrechnet. Steht fT4 in ng/dl oder ng/l im Befund, wird es umgerechnet (1 ng/dl = 12.87 pmol/l). Der Vergleichsbereich 1.35 bis 4.05 ist der Mittelwert der Studie (2.70) plus und minus zwei Standardabweichungen (je 0.676).',
    limits: 'Nur eingeschränkt gültig bei einer Schilddrüsenerkrankung: Die Vergleichsgruppe hatte keine bekannte Schilddrüsen- oder Hypophysenerkrankung. Der Index ist eine Forschungskennzahl, keine Diagnose.',
    source: { name: 'Jostel et al. 2009, Clinical Endocrinology', url: 'https://doi.org/10.1111/j.1365-2265.2009.03534.x' },
  },
  'ft-lage': {
    title: 'Lage von fT3 und fT4 im Referenzbereich',
    group: 'Schilddrüse',
    formula: 'Lage in % = (Wert − unterer Referenzwert) ÷ (oberer Referenzwert − unterer Referenzwert) × 100',
    text: '0 % ist der untere Referenzwert deines Befunds, 100 % der obere. So lassen sich Werte aus Labors mit verschiedenen Referenzbereichen vergleichen. Unter 0 % und über 100 % liegt der Wert ausserhalb.',
    limits: 'Für TSH gibt es keine Lage in Prozent, weil TSH sehr ungleich verteilt ist. Welche Lage für dich gut ist, sagt die Zahl nicht.',
    source: null,
  },
  'ft-abstand': {
    title: 'Abstand zwischen fT3 und fT4',
    group: 'Schilddrüse',
    formula: 'Abstand = | Lage fT3 − Lage fT4 |',
    text: 'Der Unterschied der beiden Lagen in Prozentpunkten, immer ohne Vorzeichen. Beide Werte müssen vom selben Tag sein.',
    limits: 'Medizinisch nicht belegt, deshalb bewertet das Portal den Abstand nicht.',
    source: null,
  },
  bewertung: {
    title: 'Bewertung gut, grenzwertig, auffällig',
    group: 'Schilddrüse',
    formula: 'auffällig: Wert < unterer oder > oberer Referenzwert\ngrenzwertig: Lage unter 10 % oder über 90 %\ngut: alles dazwischen',
    text: 'Grundlage ist der Referenzbereich des jeweiligen Befunds, beim Jostel-Index der Vergleichsbereich der Studie. Ohne Referenzbereich gibt es keine Bewertung. Ist nur eine Grenze bekannt, gibt es kein «grenzwertig».',
    limits: 'Die Randzone von 10 % hat das Portal festgelegt, sie ist keine medizinische Grenze.',
    source: null,
  },
  'fitness-vo2max': {
    title: 'Vergleich VO₂max',
    group: 'Longevity',
    formula: 'Ø 30 Tage = Summe der Tageswerte ÷ Anzahl der Tage mit Messung\nverglichen mit dem Ø der 90 Tage davor',
    text: 'Gerechnet wird ab der letzten Messung, nicht ab heute. Gibt es an einem Tag mehrere Schätzungen, zählt ihr Mittel. Der Vergleich braucht mindestens 1 Messung in den 30 Tagen und 3 in den 90 Tagen davor.',
    limits: 'VO₂max selbst berechnet die Apple Watch, das Portal übernimmt die Zahl. Sie ist eine Schätzung, kleine Unterschiede können Zufall sein.',
    source: null,
  },
  'fitness-tageswerte': {
    title: 'Vergleich Ruhepuls und HRV',
    group: 'Longevity',
    formula: 'Ø 7 Tage = Summe der Tageswerte ÷ Anzahl der Tage mit Messung\nverglichen mit dem Ø der 30 Tage davor',
    text: 'Gerechnet wird ab der letzten Messung, nicht ab heute. Ein Tageswert ist das Mittel aller Messungen des Tages. Der Vergleich braucht mindestens 3 Tage in der letzten Woche und 14 in den 30 Tagen davor.',
    limits: 'Ein Unterschied sagt nichts über die Ursache. Schlechter Schlaf, Alkohol, Stress oder ein Infekt können beide Werte verschieben.',
    source: null,
  },
  'fitness-wochen': {
    title: 'Trainingsminuten pro Woche',
    group: 'Longevity',
    formula: 'Woche = Summe der Trainingsminuten von Montag bis Sonntag\nØ davor = Summe der ganzen Wochen ÷ Anzahl dieser Wochen',
    text: 'Trainingsminuten sind Minuten, in denen du dich mindestens so anstrengst wie bei zügigem Gehen, so zählt sie Apple. Für das Mittel zählen die vier Wochen vor der letzten ganzen Woche, mindestens drei davon müssen Angaben haben.',
    limits: 'Angebrochene Wochen und Wochen ohne Angaben zählen im Mittel nicht mit. Ob du in einer Woche ohne Angaben nicht trainiert oder die Uhr nicht getragen hast, kann das Portal nicht erkennen.',
    source: { name: 'Apple, Definition der Trainingsminuten', url: 'https://developer.apple.com/documentation/healthkit/hkquantitytypeidentifier/appleexercisetime' },
  },
  phenoage: {
    title: 'Biologisches Alter (PhenoAge)',
    group: 'Longevity',
    formula: 'S = −19.90667\n+ 0.08035356 × Alter\n− 0.03359355 × Albumin\n+ 0.009506491 × Kreatinin\n+ 0.1953192 × Glukose\n+ 0.09536762 × ln(CRP)\n− 0.01199984 × Lymphozyten\n+ 0.02676401 × MCV\n+ 0.3306156 × RDW\n+ 0.001868778 × Alkalische Phosphatase\n+ 0.05542406 × Leukozyten\n\nBiologisches Alter = 141.50225 + (ln(0.0055305 × 1.51714 ÷ 0.007692696) + S) ÷ 0.090165',
    text: 'Alter in Jahren am Tag der Blutentnahme, Albumin in g/l, Kreatinin in µmol/l, Glukose in mmol/l, CRP in mg/dl, Lymphozyten und RDW in %, MCV in fl, alkalische Phosphatase in U/l, Leukozyten in G/l. ln ist der natürliche Logarithmus. Andere Einheiten rechnet das Portal um. S fasst das Alter und die neun Blutwerte so zusammen, wie sie in der Studie mit der Sterblichkeit zusammenhingen. Der zweite Schritt übersetzt S in Jahre: das Alter, in dem diese Sterblichkeit in der Studie üblich war. Die Studie druckt die Gewichte auf vier Stellen gerundet, das Portal rechnet mit den genaueren Zahlen aus dem Programmpaket BioAge.',
    limits: 'Ein grober Schätzwert aus der Forschung, keine ärztliche Beurteilung und keine Aussage über deine Lebenserwartung. Die Formel gilt für Erwachsene. Ein Infekt kann das CRP und damit das Ergebnis deutlich verschieben. Andere Rechner können um ein bis drei Jahre abweichen, weil manche ln(1 + CRP) statt ln(CRP) nehmen.',
    source: { name: 'Levine et al. 2018, Aging, Tabelle 1', url: 'https://doi.org/10.18632/aging.101414' },
  },
  'vergleich-tageswerte': {
    title: 'Schlaf und Gewicht vorher und nachher',
    group: 'Vorher und nachher',
    formula: 'Durchschnitt = Summe der Tageswerte ÷ Tage mit Daten\nUnterschied = Durchschnitt danach − Durchschnitt davor\nübliche Abweichung = √( Summe der (Tageswert − Durchschnitt der eigenen Seite)² ÷ (Tage davor + Tage danach − 2) )',
    text: 'Mehrere Werte am selben Tag zählen als ein Tag. Der gewählte Tag selbst zählt nicht mit. Der Unterschied wird aus den gerundeten Durchschnitten gerechnet, damit die angezeigte Rechnung aufgeht. Die übliche Abweichung zeigt, wie stark einzelne Tage um den Durchschnitt streuen.',
    limits: 'Ein Unterschied beweist keine Ursache. Nötig sind je Seite 7 Nächte mit Schlaf oder 3 Tage mit Gewicht, diese Mindestzahlen hat das Portal festgelegt.',
    source: null,
  },
  'vergleich-labor': {
    title: 'Laborwerte vorher und nachher',
    group: 'Vorher und nachher',
    formula: 'Unterschied = letzte Messung danach − letzte Messung davor',
    text: 'Beide Messungen liegen im gewählten Zeitraum, eine Blutentnahme am gewählten Tag gilt als davor. Verschiedene Einheiten rechnet das Portal vorher um, der Unterschied wird dann auf drei Stellen gerundet.',
    limits: 'Ein Unterschied beweist keine Ursache. Laborwerte schwanken auch ohne Umstellung, und ein anderes Labor kann anders messen. Ungenaue Werte wie «< 0.6» und widersprüchliche Ergebnisse vom selben Tag ergeben keinen Unterschied.',
    source: null,
  },
};
