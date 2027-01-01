// Vorsorge-Plan: welche Untersuchungen und Impfungen zum eigenen Alter gehören und wann die nächste ansteht.
// Die Empfehlungen stehen fest hier, keine KI. Nennt die Quelle eine Spanne, zum Beispiel 2 bis 5 Jahre, erinnert das Portal am oberen Ende.
// Nachführen: einmal im Jahr mit den Quellen vergleichen, dann STAND und PRUEFEN_BIS anpassen.
import express from 'express';
import { db } from './db.js';
import { addDays } from './calendar.js';
import { firstDay, formatPartial, isBefore, parsePartial } from './partial-date.js';
import { listVaccinations } from './vaccinations.js';

export const STAND = 'Januar 2027';
const PRUEFEN_BIS = '2028-03-01'; // danach weist die Karte auf möglicherweise veraltete Empfehlungen hin
const MIN_AGE = 18;
export const QUELLEN = {
  impfplan: { name: 'BAG und EKIF, Schweizerischer Impfplan 2026', url: 'https://www.bag.admin.ch/de/schweizerischer-impfplan' },
  eviprev: { name: 'EviPrev, Empfehlungen 2026', url: 'https://eviprev.ch/wp-content/uploads/2026/10/EviPrev-Tabelle_mit_Annex_DE.pdf' },
};

// ---- Rechnen mit Tagen ----
export function addMonths(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
const addYears = (day, n) => addMonths(day, n * 12);
const later = (a, b) => (a > b ? a : b);
export function ageOn(birth, day) {
  const n = Number(day.slice(0, 4)) - Number(birth.slice(0, 4));
  return day.slice(5) < birth.slice(5) ? n - 1 : n;
}

// ---- Regeln. days = Daten der passenden Einträge, älteste zuerst. Ergebnis: due = nächster Termin, complete = keine weitere nötig, doses = [erhalten, nötig] ----
const every = (years) => ({ days }) => ({ due: days.length ? addYears(days.at(-1), years) : null });
const once = ({ days }) => ({ complete: days.length > 0 });
// gaps = Monate ab der ersten Dosis. Jede weitere Dosis liegt frühestens einen Monat nach der vorigen.
const series = (gaps) => ({ days }) => {
  const doses = [Math.min(days.length, gaps.length), gaps.length];
  if (days.length >= gaps.length) return { complete: true, doses };
  return { doses, due: days.length ? later(addMonths(days[0], gaps[days.length]), addMonths(days.at(-1), 1)) : null };
};
// Jedes Jahr von Mitte Oktober bis Dezember. Was seit September gegeben wurde, zählt für diese Saison.
const autumn = (wait = 0) => ({ days, today }) => {
  const year = Number(today.slice(0, 4));
  const last = days.at(-1);
  const due = last >= `${year}-09-01` ? `${year + 1}-10-15` : `${year}-10-15`;
  return { due: last && wait ? later(due, addMonths(last, wait)) : due };
};
// Mit 25, 45 und 65, danach alle 10 Jahre. Wer verschoben hat, bekommt dieselben Abstände ab der letzten Impfung.
const tetanus = ({ days, birth }) => {
  const last = days.at(-1);
  if (!last) return { due: null };
  if (ageOn(birth, last) < 25) return { due: later(addYears(birth, 25), addYears(last, 10)) };
  const next = addYears(last, 20);
  return { due: ageOn(birth, next) < 65 ? next : later(addYears(birth, 65), addYears(last, 10)) };
};
const fsme = (x) => (x.days.length < 3 ? series([0, 1, 6])(x) : every(10)(x));
const hpv = (x) => series(x.days.length && ageOn(x.birth, x.days[0]) < 15 ? [0, 6] : [0, 2, 6])(x);

const protects = (...keys) => (v) => keys.every((k) => v.diseases.includes(k));
const LIPIDE = ['cholesterin', 'cholesterin gesamt', 'gesamtcholesterin', 'cholesterol', 'ldl', 'ldl-cholesterin', 'ldl-c'];
const ZUCKER = ['hba1c', 'hämoglobin a1c', 'hämoglobin a1c (hba1c)', 'glukose nüchtern', 'nüchternglukose', 'nüchternblutzucker'];

// from, to: Alter in Jahren, beide eingeschlossen. born: frühester Jahrgang. wann: gilt nur in dieser Situation und steht erst nach einem Klick im Plan.
// data: Daten, die das Portal schon hat. ways: verschiedene Untersuchungen mit eigenem Abstand in Jahren.
export const ITEMS = [
  { key: 'blutdruck', kind: 'untersuchung', name: 'Blutdruck messen', from: 18, rule: 'Bis 39 alle 3 Jahre, ab 40 jedes Jahr', data: 'blutdruck',
    next: ({ days, birth }) => {
      if (!days.length) return { due: null };
      const due = addYears(days.at(-1), 3);
      return { due: ageOn(birth, due) < 40 ? due : later(addYears(days.at(-1), 1), addYears(birth, 40)) };
    } },
  { key: 'lipide', kind: 'untersuchung', name: 'Blutfette (Cholesterin)', from: 40, to: 75, rule: 'Alle 2 bis 5 Jahre, je nach Herz-Kreislauf-Risiko', data: 'lipide', next: every(5) },
  { key: 'zucker', kind: 'untersuchung', name: 'Blutzucker (Diabetes)', from: 40, to: 75, rule: 'Alle 1 bis 3 Jahre, bei Übergewicht oder anderen Risiken auch früher', data: 'zucker', next: every(3) },
  { key: 'darm', kind: 'untersuchung', name: 'Darmkrebs-Vorsorge', from: 50, to: 75, rule: 'Stuhltest alle 2 Jahre oder Darmspiegelung alle 10 Jahre', ways: { stuhltest: ['Test auf Blut im Stuhl', 2], spiegelung: ['Darmspiegelung', 10] },
    note: 'Gab es Darmkrebs in der Familie, kann die Vorsorge früher beginnen. Die Grundversicherung zahlt von 50 bis 74.' },
  { key: 'mammografie', kind: 'untersuchung', name: 'Mammografie', from: 50, to: 74, sex: 'weiblich', rule: 'Alle 2 Jahre, nach einem Gespräch über Nutzen und Nachteile', next: every(2) },
  { key: 'zervix', kind: 'untersuchung', name: 'Gebärmutterhals-Abstrich', from: 21, to: 70, sex: 'weiblich', rule: 'Alle 3 Jahre, ab 30 mit Abstrich oder HPV-Test alle 3 bis 5 Jahre', next: every(3),
    note: 'Das Portal erinnert nach 3 Jahren. Nach einem HPV-Test kann deine Praxis einen längeren Abstand empfehlen.' },
  { key: 'prostata', kind: 'untersuchung', name: 'Prostata (PSA-Test)', from: 50, to: 69, sex: 'männlich', wann: 'Wenn du dich nach einem Gespräch über Nutzen und Nachteile dafür entscheidest', rule: 'Alle 1 bis 4 Jahre, je nach PSA-Wert', next: every(4),
    note: 'Für diesen Test gibt es keine klare allgemeine Empfehlung. EviPrev nennt die US-Empfehlung für 55 bis 69 Jahre. Das Portal zeigt den Hinweis schon ab 50.' },
  { key: 'aorta', kind: 'untersuchung', name: 'Ultraschall der Bauchschlagader', from: 65, to: 75, sex: 'männlich', wann: 'Wenn du rauchst oder geraucht hast', rule: 'Einmal', next: once },
  { key: 'lunge', kind: 'untersuchung', name: 'Lungenkrebs-Früherkennung (CT)', from: 50, to: 75, wann: 'Wenn du lange stark rauchst oder vor weniger als 10 Jahren aufgehört hast', rule: 'Alle 1 bis 2½ Jahre, nach einem Gespräch über Nutzen und Nachteile', next: ({ days }) => ({ due: days.length ? addMonths(days.at(-1), 30) : null }),
    note: 'Gemeint sind mindestens 15 Packungsjahre. Die Grundversicherung zahlt diese Untersuchung zurzeit nicht (Stand 2026).' },

  { key: 'dt', kind: 'impfung', name: 'Starrkrampf und Diphtherie', from: 18, rule: 'Mit 25, 45 und 65 Jahren, danach alle 10 Jahre', match: protects('diphtherie', 'tetanus'), next: tetanus,
    note: 'Nach einer Verletzung kann eine Auffrischung früher nötig sein.' },
  { key: 'keuchhusten', kind: 'impfung', name: 'Keuchhusten', from: 25, to: 29, rule: 'Einmal mit 25, zusammen mit Starrkrampf und Diphtherie', match: protects('keuchhusten'), since: 25, next: once,
    note: 'In der Schwangerschaft und bei engem Kontakt mit Säuglingen gelten eigene Empfehlungen.' },
  { key: 'mmr', kind: 'impfung', name: 'Masern, Mumps, Röteln', from: 18, born: 1964, rule: '2 Dosen, nachholen in jedem Alter', match: protects('masern', 'mumps', 'roeteln'), next: series([0, 1]),
    note: 'Gilt für alle, die nach 1963 geboren sind und nicht immun sind.' },
  { key: 'varizellen', kind: 'impfung', name: 'Windpocken', from: 18, to: 39, rule: '2 Dosen, wenn du die Windpocken nie hattest', match: protects('varizellen'), next: series([0, 1]),
    note: 'Hattest du die Windpocken, nimm diesen Punkt aus dem Plan.' },
  { key: 'hpv', kind: 'impfung', name: 'HPV', from: 18, to: 26, rule: '3 Dosen, 2 bei Beginn vor dem 15. Geburtstag', match: protects('hpv'), next: hpv },
  { key: 'grippe', kind: 'impfung', name: 'Grippe', from: 65, rule: 'Jedes Jahr, am besten ab Mitte Oktober', match: protects('grippe'), next: autumn(),
    note: 'Verpasst? Bis die Grippewelle beginnt, lohnt sich die Frage in der Praxis noch.' },
  { key: 'covid', kind: 'impfung', name: 'Covid-19', from: 65, rule: 'Jedes Jahr im Herbst, frühestens 6 Monate nach der letzten Impfung oder Infektion', match: protects('covid'), next: autumn(6) },
  { key: 'zoster', kind: 'impfung', name: 'Gürtelrose', from: 65, rule: '2 Dosen Shingrix im Abstand von 2 Monaten', match: (v) => v.diseases.includes('zoster') && !/zostavax/i.test(v.name), next: series([0, 2]),
    note: 'Der frühere Impfstoff Zostavax zählt hier nicht.' },
  { key: 'pneumokokken', kind: 'impfung', name: 'Pneumokokken', from: 65, rule: 'Einmal mit einem Impfstoff gegen 20 oder 21 Typen', match: (v) => v.diseases.includes('pneumokokken') && /capvaxive|(prevenar|pcv)[\s-]*2[01]/i.test(v.name), next: once,
    note: 'Frühere Impfstoffe (zum Beispiel Prevenar 13) ersetzen diese Dosis nicht. Den Abstand nennt die Praxis.' },
  { key: 'rsv', kind: 'impfung', name: 'RSV', from: 75, rule: 'Einmal, am besten von Mitte Oktober bis Mitte November', match: protects('rsv'), next: once,
    note: 'Die Grundversicherung zahlt sie zurzeit nicht (Stand Herbst 2026). Mit bestimmten Krankheiten wird sie schon früher empfohlen.' },
  { key: 'fsme', kind: 'impfung', name: 'Zecken (FSME)', from: 18, wann: 'Wenn du in der Schweiz ausserhalb des Tessins lebst und oft im Grünen bist', rule: '3 Dosen, danach alle 10 Jahre', match: protects('fsme'), next: fsme },
];

// ---- Plan aus den Angaben berechnen, ohne Datenbank ----
// data = letzter Tag je Datenquelle, records = eingetragene Untersuchungen, settings = { key: 'an' | 'aus' }, dates = offene Termine nach Name
export function buildPlan({ birth, sex, today, vaccinations = [], records = [], data = {}, settings = {}, dates = {} }) {
  const age = ageOn(birth, today);
  if (age < MIN_AGE) return { age, items: [], later: [], sexMissing: false };
  const fits = (i) => age >= i.from && age <= (i.to ?? 999) && (!i.born || Number(birth.slice(0, 4)) >= i.born);
  const forSex = (i) => !i.sex || i.sex === sex || sex === 'divers';
  const items = ITEMS.filter((i) => fits(i) && forSex(i)).map((i) => {
    const entries = i.kind === 'impfung'
      ? vaccinations.filter((v) => i.match(v) && (!i.since || ageOn(birth, firstDay(v.given_on)) >= i.since)).map((v) => ({ day: v.given_on, text: v.name }))
      : [...records.filter((r) => r.item === i.key).map((r) => ({ id: r.id, day: r.done_on, way: r.way, text: i.ways?.[r.way]?.[0] || '' })),
        ...(data[i.data] ? [{ day: data[i.data], text: 'aus deinen Werten' }] : [])];
    entries.sort((a, b) => a.day.localeCompare(b.day));
    const days = entries.map((e) => firstDay(e.day)); // nur das Jahr bekannt: lieber zu früh erinnern
    // Mehrere Wege, zum Beispiel Stuhltest oder Darmspiegelung: Es gilt, was am längsten reicht
    const r = i.ways
      ? { due: entries.map((e) => addYears(firstDay(e.day), i.ways[e.way][1])).sort().at(-1) ?? null }
      : i.next({ days, birth, today });
    // Läge die nächste Untersuchung nach der Altersgrenze, steht keine mehr an
    const over = i.kind === 'untersuchung' && !!r.due && !!i.to && ageOn(birth, r.due) > i.to;
    const complete = r.complete || over;
    const due = complete ? null : r.due ?? null;
    const status = complete ? 'erledigt' : !due ? 'offen' : due <= today ? 'faellig' : due <= addDays(today, 60) ? 'bald' : 'ok';
    // Divers: Das Portal weiss nicht, welche Untersuchung passt, deshalb entscheidet die Person
    const when = i.wann || (i.sex && sex === 'divers' ? 'Wenn du dieses Organ hast' : null);
    const state = settings[i.key] === 'aus' ? 'aus' : when && settings[i.key] !== 'an' && !entries.length ? 'frage' : 'plan';
    return {
      key: i.key, kind: i.kind, name: i.name, rule: i.rule, note: i.note || null, when, state, status, due, doses: r.doses || null,
      last: entries.length ? entries.at(-1) : null, entries: entries.filter((e) => e.id).reverse(), ways: i.ways ? Object.entries(i.ways).map(([id, [label]]) => [id, label]) : null,
      appointment: dates[i.name] || null, source: i.kind === 'impfung' ? 'impfplan' : 'eviprev',
    };
  });
  const coming = ITEMS.filter((i) => age < i.from && forSex(i) && !i.wann).map((i) => ({ name: i.name, from: i.from, year: Number(addYears(birth, i.from).slice(0, 4)) })).sort((a, b) => a.from - b.from);
  return { age, items, later: coming, sexMissing: !sex && ITEMS.some((i) => i.sex && fits(i)) };
}

// ---- Daten der angemeldeten Person ----
const SETTING = 'vorsorge_';
const localToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
const lastValue = (names, today) => db.prepare(`SELECT MAX(measured_on) AS d FROM measurements WHERE source != 'apple' AND measured_on <= ? AND parameter COLLATE NOCASE IN (${names.map(() => '?').join(', ')})`).get(today, ...names).d;

export function prevention(today = localToday()) {
  const profile = Object.fromEntries(db.prepare('SELECT key, value FROM profile').all().map((r) => [r.key, r.value]));
  const base = { stand: STAND, quellen: QUELLEN, veraltet: today >= PRUEFEN_BIS, mindestalter: MIN_AGE };
  if (!profile.birth_date) return { ...base, birth: false, age: null, items: [], later: [], sexMissing: false };
  const pressure = db.prepare("SELECT MAX(d) AS d FROM (SELECT MAX(substr(at, 1, 10)) AS d FROM entries WHERE kind = 'vital' AND name = 'Blutdruck' UNION ALL SELECT MAX(measured_on) FROM measurements WHERE parameter LIKE 'Blutdruck%')").get().d;
  return {
    ...base, birth: true,
    ...buildPlan({
      birth: profile.birth_date, sex: profile.sex, today, vaccinations: listVaccinations(), records: db.prepare('SELECT * FROM prevention ORDER BY done_on').all(),
      data: { blutdruck: pressure, lipide: lastValue(LIPIDE, today), zucker: lastValue(ZUCKER, today) },
      settings: Object.fromEntries(Object.entries(profile).filter(([k]) => k.startsWith(SETTING)).map(([k, v]) => [k.slice(SETTING.length), v])),
      dates: Object.fromEntries(db.prepare('SELECT name, due_on FROM checkups WHERE done_on IS NULL AND due_on >= ? ORDER BY due_on DESC').all(today).map((c) => [c.name, c.due_on])),
    }),
  };
}

// Für «Erinnerungen und Termine»: nur, was ein bekanntes Datum hat. Ist schon ein Termin eingetragen, erinnert der.
export function preventionReminders(today = localToday()) {
  return prevention(today).items.filter((i) => i.state === 'plan' && !i.appointment && i.due && i.due <= addDays(today, 30))
    .map((i) => `${i.kind === 'impfung' ? 'Impfung' : 'Vorsorge'} ${i.name}: ${i.due > today ? `fällig ab ${formatPartial(i.due)}` : i.doses ? `nächste Dosis fällig, ${i.doses[0]} von ${i.doses[1]} erfasst` : `fällig seit ${formatPartial(i.due)}`}. Siehe Akte, Vorsorge.`);
}

// Für die To-do-Liste: Was fehlt, damit der Plan etwas sagen kann?
export function preventionTodo(today = localToday()) {
  const p = prevention(today);
  return { birth: p.birth, open: p.items.filter((i) => i.state === 'plan' && i.status === 'offen' && !i.appointment).length };
}

export const preventionRouter = express.Router();
const json = express.json({ limit: '1kb' });
const log = db.prepare("INSERT INTO main.audit_log (entity, entity_id, parameter, field, old_value, new_value, source, person_id) VALUES ('prevention', ?, ?, ?, ?, ?, 'manuell', person())");

preventionRouter.get('/prevention', (req, res) => res.json(prevention()));

// Untersuchung eintragen: { item, done_on, way }
preventionRouter.post('/prevention/records', json, (req, res) => {
  const item = ITEMS.find((i) => i.key === req.body?.item && i.kind === 'untersuchung');
  if (!item) return res.status(400).json({ error: 'Unbekannte Untersuchung' });
  const day = parsePartial(req.body.done_on);
  if (!day) return res.status(400).json({ error: 'Bitte das Datum angeben, zum Beispiel 09.05.2018, 05.2018 oder 2018.' });
  if (isBefore(localToday(), day)) return res.status(400).json({ error: 'Das Datum liegt in der Zukunft.' });
  const way = item.ways ? req.body.way : null;
  if (item.ways && !Object.hasOwn(item.ways, way ?? '')) return res.status(400).json({ error: 'Bitte die Art der Untersuchung wählen.' });
  db.transaction(() => {
    const id = db.prepare('INSERT INTO main.prevention (item, way, done_on, person_id) VALUES (?, ?, ?, person())').run(item.key, way, day).lastInsertRowid;
    log.run(id, item.ways?.[way][0] || item.name, 'neu', null, formatPartial(day));
  })();
  res.json(prevention());
});

preventionRouter.delete('/prevention/records/:id', (req, res) => {
  const old = db.prepare('SELECT * FROM prevention WHERE id = ?').get(req.params.id);
  if (!old) return res.status(404).json({ error: 'Eintrag nicht gefunden' });
  db.transaction(() => {
    db.prepare('DELETE FROM main.prevention WHERE person_id = person() AND id = ?').run(old.id);
    log.run(old.id, ITEMS.find((i) => i.key === old.item)?.name || old.item, 'gelöscht', formatPartial(old.done_on), null);
  })();
  res.json(prevention());
});

// { state: 'an' } nimmt einen Punkt in den Plan auf, 'aus' nimmt ihn heraus
preventionRouter.put('/prevention/items/:key', json, (req, res) => {
  const item = ITEMS.find((i) => i.key === req.params.key);
  if (!item || !['an', 'aus'].includes(req.body?.state)) return res.status(400).json({ error: 'Ungültige Angabe' });
  db.prepare('INSERT INTO main.profile (key, value, person_id) VALUES (?, ?, person()) ON CONFLICT(person_id, key) DO UPDATE SET value = excluded.value').run(SETTING + item.key, req.body.state);
  res.json(prevention());
});
