// Feste Erklärtexte zu Laborwerten. Entwürfe: vor der Nutzung ärztlich gegenlesen lassen.
// Grundlage sind die Seiten von MedlinePlus (US National Library of Medicine), übertragen und gekürzt.
// Referenzbereiche stehen bewusst nicht hier, sie kommen immer aus dem Befund.
const SOURCE = 'MedlinePlus (US National Library of Medicine, englisch)';

export const KNOWLEDGE = [
  {
    id: 'tsh',
    title: 'TSH',
    names: ['TSH', 'TSH basal', 'basales TSH', 'TSH sensitiv', 'TSH ultrasensitiv', 'Thyreotropin', 'Thyreoidea-stimulierendes Hormon', 'Thyroidea-stimulierendes Hormon'],
    what: 'TSH ist ein Hormon der Hirnanhangdrüse. Es gibt der Schilddrüse vor, wie viel Schilddrüsenhormon sie bilden soll. Der Wert zeigt deshalb indirekt, ob der Körper genug davon hat.',
    high: 'Kann darauf hinweisen, dass zu wenig Schilddrüsenhormon da ist (Unterfunktion). Die Hirnanhangdrüse bildet dann mehr TSH.',
    low: 'Kann darauf hinweisen, dass zu viel Schilddrüsenhormon da ist (Überfunktion). Die Hirnanhangdrüse bildet dann wenig oder kein TSH.',
    note: 'TSH allein zeigt nicht die Ursache, deshalb werden oft weitere Schilddrüsenwerte bestimmt. Schwere Erkrankungen, eine Schwangerschaft und ein Alter über 80 können den Wert auch ohne Schilddrüsenkrankheit verändern. Medikamente nie eigenmächtig absetzen.',
    source: { name: SOURCE, url: 'https://medlineplus.gov/lab-tests/tsh-thyroid-stimulating-hormone-test/' },
  },
  {
    id: 'ft4',
    title: 'Freies T4 (fT4)',
    names: ['fT4', 'Freies T4', 'T4 frei', 'T4 freies', 'Free T4', 'Freies Thyroxin', 'Thyroxin frei', 'Thyroxin freies'],
    what: 'T4 (Thyroxin) ist das wichtigste Hormon, das die Schilddrüse bildet. Freies T4 ist der Anteil, der nicht an Eiweiss gebunden ist und im Gewebe wirken kann.',
    high: 'Kommt zum Beispiel bei einer Überfunktion, in bestimmten Phasen einer Schilddrüsenentzündung, bei zu viel Jod oder bei einer zu hohen Dosis Schilddrüsenhormon vor.',
    low: 'Kommt zum Beispiel bei einer Unterfunktion, in bestimmten Phasen einer Schilddrüsenentzündung, bei zu viel oder zu wenig Jod oder nach einer Behandlung der Schilddrüse vor.',
    note: 'Der Wert wird meist zusammen mit TSH beurteilt. Ein Wert ausserhalb des Bereichs bedeutet nicht immer, dass eine Behandlung nötig ist. Medikamente wie die Pille oder Kortison können ihn beeinflussen. Medikamente nie eigenmächtig absetzen.',
    source: { name: SOURCE, url: 'https://medlineplus.gov/lab-tests/thyroxine-t4-test/' },
  },
  {
    id: 'tpo-ak',
    title: 'TPO-Antikörper',
    names: ['TPO-Antikörper', 'TPO-AK', 'Anti-TPO', 'Anti-TPO-Antikörper', 'Anti-TPO-AK', 'TPO', 'TPOAb', 'Thyreoperoxidase-Antikörper', 'Antikörper gegen Thyreoperoxidase'],
    what: 'TPO-Antikörper richten sich gegen ein Eiweiss der Schilddrüse, die Thyreoperoxidase. Der Test hilft zu klären, ob eine Autoimmunerkrankung hinter einem Schilddrüsenproblem steckt.',
    high: 'Kann ein Zeichen für eine Autoimmunerkrankung der Schilddrüse sein, zum Beispiel Hashimoto oder Morbus Basedow. Der Wert allein ist keine Diagnose.',
    low: 'Ein niedriger oder nicht nachweisbarer Wert spricht eher gegen eine Autoimmunerkrankung als Ursache von Beschwerden.',
    note: 'Der Test wird meist gemacht, wenn TSH, T4 oder T3 auffällig sind, und zusammen mit diesen Werten beurteilt.',
    source: { name: SOURCE, url: 'https://medlineplus.gov/lab-tests/thyroid-antibody-tests/' },
  },
  {
    id: 'energie-ernaehrung',
    title: 'Energie (Ernährung)',
    names: ['Energie (Ernährung)'],
    what: 'Energie aus der Ernährung ist die Summe der Kalorien, die an einem Tag in der Ernährungs-App eingetragen sind. Der Körper braucht sie für Grundumsatz und Bewegung.',
    high: 'Liegt die Energie dauerhaft über dem eigenen Bedarf, nimmt das Gewicht eher zu. Eine eigene Bandbreite zeigt, ob der Tag darüber liegt.',
    low: 'Liegt die Energie dauerhaft unter dem eigenen Bedarf, nimmt das Gewicht eher ab. Zu wenig Energie über längere Zeit kann fehlen, deshalb gehört eine starke Einschränkung in die Praxis.',
    note: 'Gezählt wird nur, was eingetragen ist. Fehlt eine Mahlzeit, ist die Tagessumme zu tief. Die Bandbreite setzt du selbst, das Portal empfiehlt keine Zahl.',
    source: { name: 'MedlinePlus, Ernährung und Kalorien (englisch)', url: 'https://medlineplus.gov/nutrition.html' },
  },
  {
    id: 'eiweiss-ernaehrung',
    title: 'Eiweiss (Ernährung)',
    names: ['Eiweiss (Ernährung)', 'Eiweiß (Ernährung)'],
    what: 'Eiweiss aus der Ernährung ist die Tagessumme aus der Ernährungs-App. Eiweiss braucht der Körper unter anderem für Muskeln und Gewebe. Beim Abnehmen achten viele darauf, genug davon zu essen.',
    high: 'Mehr Eiweiss als die eigene Obergrenze ist nicht automatisch schädlich, kann aber die übrige Aufteilung verschieben. Was für dich gilt, klärst du ärztlich.',
    low: 'Weniger Eiweiss als die eigene Untergrenze heisst: an diesem Tag kam weniger zusammen, als du dir vorgenommen hast. Tage ohne Eintrag zählen nicht als 0.',
    note: 'Dieser Wert ist nicht das Eiweiss im Blut. Die Bandbreite und der Soll-Anteil setzt du selbst, übernimmst die Richtwerte aus Gewicht, Ziel und Aktivität oder eine Vorgabe aus der Praxis.',
    source: { name: 'MedlinePlus, Eiweiss in der Ernährung (englisch)', url: 'https://medlineplus.gov/dietaryproteins.html' },
  },
  {
    id: 'kohlenhydrate-ernaehrung',
    title: 'Kohlenhydrate (Ernährung)',
    names: ['Kohlenhydrate (Ernährung)'],
    what: 'Kohlenhydrate aus der Ernährung sind die Tagessumme aus der Ernährungs-App. Sie liefern Energie, unter anderem aus Brot, Früchten und Zucker.',
    high: 'Mehr Kohlenhydrate als die eigene Obergrenze verschiebt oft die Aufteilung auf dem Teller. Ob das für dich passt, klärst du in der Praxis.',
    low: 'Weniger Kohlenhydrate als die eigene Untergrenze heisst: der Tag lag unter deiner Bandbreite.',
    note: 'Zucker ist in den Kohlenhydraten schon enthalten. Die Bandbreite setzt du selbst oder übernimmst die Richtwerte aus Gewicht, Ziel und Aktivität.',
    source: { name: 'MedlinePlus, Kohlenhydrate (englisch)', url: 'https://medlineplus.gov/carbohydrates.html' },
  },
  {
    id: 'zucker-ernaehrung',
    title: 'Zucker (Ernährung)',
    names: ['Zucker (Ernährung)'],
    what: 'Zucker aus der Ernährung ist die Tagessumme aus der Ernährungs-App. Er ist ein Teil der Kohlenhydrate.',
    high: 'Viel Zucker kann die übrige Ernährung verdrängen. Eine eigene Bandbreite zeigt, ob der Tag darüber liegt.',
    low: 'Wenig Zucker ist für sich allein keine Bewertung. Es zählt die ganze Ernährung.',
    note: 'Dieser Wert ist nicht der Blutzucker. Gezählt wird nur, was eingetragen ist.',
    source: { name: 'MedlinePlus, Zucker in der Ernährung (englisch)', url: 'https://medlineplus.gov/sugar.html' },
  },
  {
    id: 'ballaststoffe-ernaehrung',
    title: 'Ballaststoffe (Ernährung)',
    names: ['Ballaststoffe (Ernährung)'],
    what: 'Ballaststoffe sind Pflanzenfasern in der Ernährung, zum Beispiel aus Gemüse, Obst und Vollkorn. Der Wert ist die Tagessumme aus der Ernährungs-App.',
    high: 'Sehr viele Ballaststoffe können den Bauch belasten. Eine eigene Obergrenze zeigt, ob der Tag darüber liegt.',
    low: 'Wenige Ballaststoffe kommen oft vor, wenn wenig Pflanzliches eingetragen ist.',
    note: 'Die Bandbreite setzt du selbst, das Portal empfiehlt keine Zahl.',
    source: { name: 'MedlinePlus, Ballaststoffe (englisch)', url: 'https://medlineplus.gov/dietaryfiber.html' },
  },
  {
    id: 'fett-ernaehrung',
    title: 'Fett (Ernährung)',
    names: ['Fett (Ernährung)'],
    what: 'Fett aus der Ernährung ist die Tagessumme aus der Ernährungs-App. Fett liefert viel Energie und gehört zur Aufteilung auf dem Teller.',
    high: 'Mehr Fett als die eigene Obergrenze verschiebt oft die Aufteilung. Ob das für dich passt, klärst du in der Praxis.',
    low: 'Weniger Fett als die eigene Untergrenze heisst: der Tag lag unter deiner Bandbreite.',
    note: 'Dieser Wert ist nicht das Blutfett. Die Bandbreite und der Soll-Anteil setzt du selbst oder übernimmst die Richtwerte aus Gewicht, Ziel und Aktivität.',
    source: { name: 'MedlinePlus, Fett in der Ernährung (englisch)', url: 'https://medlineplus.gov/dietaryfats.html' },
  },
];

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9äöüß]/g, '');
const byName = new Map(KNOWLEDGE.flatMap((k) => k.names.map((n) => [norm(n), k])));

// Nur genaue Treffer: "TSH-Rezeptor-Antikörper" oder "T4 gesamt" sind andere Werte.
// Bei "Freies T4 (fT4)" zählt jeder Teil, aber nur wenn alle bekannten Teile denselben Wert meinen.
export function findKnowledge(parameter) {
  const name = String(parameter || '');
  const whole = byName.get(norm(name));
  if (whole) return whole;
  const m = name.match(/^([^()]+)\(([^()]+)\)\s*$/);
  if (!m) return null;
  const outer = byName.get(norm(m[1]));
  const inner = byName.get(norm(m[2]));
  return outer && outer === inner ? outer : null;
}
