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
