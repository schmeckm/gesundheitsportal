import express from 'express';
import { cleanDiseases } from './vaccines.js';
import { db } from './db.js';
import { DIAGNOSIS_STATUS, HISTORY_KIND, findHistory, historyChanges, insertHistory, updateHistory } from './diagnoses.js';
import { findVaccination, insertVaccination, listVaccinations, updateVaccination, vaccinationChanges } from './vaccinations.js';
import { parsePartial, formatPartial, isBefore, compatible } from './partial-date.js';

// Arztberichte: Diagnosen, Medikamente und empfohlene Kontrollen, die in der Prüfansicht einzeln bestätigt wurden.
// Der Verweis (Bericht, Datum, Textstelle) bleibt auch stehen, wenn der Bericht später gelöscht wird.
const MED_STATUS = { aktuell: 'aktuell', abgesetzt: 'abgesetzt' };
const REMIND_DAYS = 14; // so früh vor dem Termin erscheint eine Kontrolle bei den Erinnerungen
const CHAT_REPORTS = 20;

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
const deDay = (d) => d.split('-').reverse().join('.');
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const same = (a, b) => norm(a) === norm(b);
const sourceText = (r) => `${r.source_label || 'Bericht'}${r.source_day ? ` vom ${deDay(r.source_day)}` : ''}`;

export const listMedications = () => db.prepare("SELECT * FROM medications ORDER BY status = 'abgesetzt', name COLLATE NOCASE").all();
export const listCheckups = () => db.prepare('SELECT * FROM checkups ORDER BY done_on IS NOT NULL, due_on IS NULL, due_on, due_time, id').all();

// Für die Prüfansicht: Steht der Name wirklich in der Textstelle, und gibt es den Eintrag schon?
// known nach Art, weil sich die Zuordnung in der Prüfansicht noch ändern lässt
export function annotate(suggestions) {
  const meds = listMedications();
  const checkups = listCheckups();
  const shots = listVaccinations();
  const history = (kind, s) => {
    const d = findHistory({ kind, name: s.name, begin_on: parsePartial(s.begin) });
    if (!d) return null;
    return [DIAGNOSIS_STATUS[d.status], d.begin_on && `${kind === 'diagnose' ? 'seit ' : ''}${formatPartial(d.begin_on)}`, d.end_on && `bis ${formatPartial(d.end_on)}`].filter(Boolean).join(', ') || 'ohne Datum';
  };
  return suggestions.map((s) => {
    const med = meds.find((m) => same(m.name, s.name));
    const check = checkups.find((c) => same(c.name, s.name));
    const shot = s.kind === 'impfung' && findVaccination({ name: s.name, given_on: parsePartial(s.begin), diseases: s.diseases || [] }, shots);
    const known = {
      ...Object.fromEntries(Object.keys(HISTORY_KIND).map((kind) => [kind, history(kind, s)])),
      medikament: med ? [med.dose, med.status].filter(Boolean).join(', ') : null,
      kontrolle: check ? (check.done_on ? 'erledigt' : check.due_on ? `fällig am ${deDay(check.due_on)}` : 'offen') : null,
      impfung: shot ? `${shot.name}, ${formatPartial(shot.given_on)}` : null,
    };
    return { ...s, literal: !!norm(s.name) && ` ${norm(s.quote)} `.includes(` ${norm(s.name)} `), known };
  });
}

// Eintrag aus dem Bericht mit dem vorhandenen zusammenführen. Der Bericht gilt, genauere Angaben bleiben stehen.
export function mergeHistory(old, next) {
  const finer = (a, b) => (a && b && compatible(a, b) && a.length > b.length ? a : b || a);
  const out = { ...next, name: old.name, note: old.note, begin_on: finer(old.begin_on, next.begin_on), end_on: finer(old.end_on, next.end_on) };
  if (next.status && next.status !== 'frueher') out.end_on = null; // besteht laut Bericht wieder
  if (out.begin_on && out.end_on && isBefore(out.end_on, out.begin_on)) Object.assign(out, { begin_on: next.begin_on, end_on: next.end_on });
  return out;
}

// Läuft in der Transaktion der Bestätigung. Nur Einträge mit take = true kommen hier an.
export function applySuggestions(docId, draft, log) {
  const src = [docId, draft.doc_type + (draft.provider ? `, ${draft.provider}` : ''), draft.doc_date || null];
  const from = sourceText({ source_label: draft.doc_type, source_day: draft.doc_date });
  let count = 0;
  for (const s of draft.suggestions.filter((x) => x.take)) {
    count++;
    if (Object.hasOwn(HISTORY_KIND, s.kind)) {
      const end = parsePartial(s.end) || null;
      const [document_id, source_label, source_day] = src;
      const entry = {
        kind: s.kind, name: s.name, status: s.kind !== 'diagnose' ? '' : end ? 'frueher' : s.status, begin_on: parsePartial(s.begin) || null, end_on: end, note: null,
        document_id, source_label, source_day, quote: s.quote,
      };
      const old = findHistory(entry);
      if (old) {
        const merged = mergeHistory(old, entry);
        updateHistory(old.id, merged);
        for (const [field, a, b] of historyChanges(old, merged)) log.run('diagnosis', old.id, old.name, field, a, b);
      } else {
        const what = s.kind === 'diagnose' ? DIAGNOSIS_STATUS[entry.status] : HISTORY_KIND[s.kind];
        log.run('diagnosis', insertHistory(entry), s.name, 'neu', null, `${what} (${from})`);
      }
    } else if (s.kind === 'medikament') {
      const old = listMedications().find((m) => same(m.name, s.name));
      if (old) {
        const dose = s.dose || old.dose;
        db.prepare('UPDATE main.medications SET dose = ?, status = ?, document_id = ?, source_label = ?, source_day = ?, quote = ? WHERE person_id = person() AND id = ?').run(dose, s.status, ...src, s.quote, old.id);
        if (dose !== old.dose) log.run('medication', old.id, old.name, 'Dosis', old.dose, dose);
        if (old.status !== s.status) log.run('medication', old.id, old.name, 'Status', old.status, s.status);
      } else {
        const id = db.prepare('INSERT INTO main.medications (name, dose, status, document_id, source_label, source_day, quote, person_id) VALUES (?, ?, ?, ?, ?, ?, ?, person())')
          .run(s.name, s.dose || null, s.status, ...src, s.quote).lastInsertRowid;
        log.run('medication', id, s.name, 'neu', null, `${[s.dose, s.status].filter(Boolean).join(', ')} (${from})`);
      }
    } else if (s.kind === 'impfung') {
      const shot = { name: s.name, diseases: s.diseases, given_on: parsePartial(s.begin), lot: s.lot || null, place: s.place || null };
      const old = findVaccination(shot);
      if (old) {
        // Schon im Impfpass: nur Fehlendes ergänzen
        const merged = { ...old, diseases: cleanDiseases([...old.diseases, ...shot.diseases]), lot: old.lot || shot.lot, place: old.place || shot.place };
        updateVaccination(old.id, merged);
        for (const [field, a, b] of vaccinationChanges(old, merged)) log.run('vaccination', old.id, old.name, field, a, b);
      } else {
        const [document_id, source_label, source_day] = src;
        log.run('vaccination', insertVaccination({ ...shot, document_id, source_label, source_day, quote: s.quote }), s.name, 'neu', null, `${formatPartial(shot.given_on)} (${from})`);
      }
    } else {
      const id = db.prepare('INSERT INTO main.checkups (name, due_on, document_id, source_label, source_day, quote, person_id) VALUES (?, ?, ?, ?, ?, ?, person())')
        .run(s.name, s.due || null, ...src, s.quote).lastInsertRowid;
      log.run('checkup', id, s.name, 'neu', null, `${s.due ? `fällig am ${deDay(s.due)}` : 'ohne Termin'} (${from})`);
    }
  }
  return count;
}

export function checkupReminders() {
  const limit = db.prepare('SELECT date(?, ?) AS d').get(today(), `+${REMIND_DAYS} day`).d;
  return listCheckups()
    .filter((c) => !c.done_on && c.due_on && c.due_on <= limit)
    .map((c) => {
      const past = c.due_on < today();
      const planned = c.due_time || !c.source_label; // fester Termin statt Frist aus einem Bericht
      const when = `${deDay(c.due_on)}${c.due_time ? ` um ${c.due_time} Uhr` : ''}`;
      return `${c.name}: ${planned ? (past ? 'Termin war' : 'Termin') : (past ? 'war fällig' : 'fällig')} am ${when}${c.source_label ? ` (${sourceText(c)})` : ''}.`;
    });
}

// Genau das geht bei jeder Frage an den Dr. Assistant mit. Laborbefunde fehlen, deren Werte gehen schon als Zahlen mit. Impfausweise gehen nicht mit.
export function chatReports() {
  const all = db.prepare(`
    SELECT doc_date AS datum, COALESCE(doc_type, 'Bericht') AS art, notes, findings FROM documents
    WHERE status = 'done' AND COALESCE(doc_type, '') NOT IN ('Laborbefund', 'Impfausweis') ORDER BY doc_date DESC, id DESC
  `).all()
    .map(({ notes, findings, ...r }) => ({ ...r, zusammenfassung: notes || '', auffaelligkeiten: JSON.parse(findings || '[]') }))
    .filter((r) => r.zusammenfassung || r.auffaelligkeiten.length);
  return { reports: all.slice(0, CHAT_REPORTS), omitted: Math.max(0, all.length - CHAT_REPORTS) };
}

export const reportsRouter = express.Router();
const json = express.json({ limit: '1kb' });
export const items = () => ({ medications: listMedications(), checkups: listCheckups() });
const logChange = db.prepare("INSERT INTO main.audit_log (entity, entity_id, parameter, field, old_value, new_value, source, person_id) VALUES (?, ?, ?, ?, ?, ?, 'manuell', person())");

reportsRouter.get('/chat/reports', (req, res) => res.json(chatReports()));
reportsRouter.get('/report-items', (req, res) => res.json(items()));

reportsRouter.put('/medications/:id', json, (req, res) => {
  const old = db.prepare('SELECT * FROM medications WHERE id = ?').get(req.params.id);
  if (!old) return res.status(404).json({ error: 'Medikament nicht gefunden' });
  const status = req.body?.status;
  if (!Object.hasOwn(MED_STATUS, status)) return res.status(400).json({ error: 'Unbekannter Status' });
  if (status !== old.status) {
    db.transaction(() => {
      db.prepare('UPDATE main.medications SET status = ? WHERE person_id = person() AND id = ?').run(status, old.id);
      logChange.run('medication', old.id, old.name, 'Status', old.status, status);
    })();
  }
  res.json(items());
});

reportsRouter.put('/checkups/:id', json, (req, res) => {
  const old = db.prepare('SELECT * FROM checkups WHERE id = ?').get(req.params.id);
  if (!old) return res.status(404).json({ error: 'Kontrolle nicht gefunden' });
  const done = req.body?.done;
  if (typeof done !== 'boolean') return res.status(400).json({ error: 'Ungültige Angabe' });
  if (done !== !!old.done_on) {
    db.transaction(() => {
      db.prepare('UPDATE main.checkups SET done_on = ? WHERE person_id = person() AND id = ?').run(done ? today() : null, old.id);
      logChange.run('checkup', old.id, old.name, 'Status', done ? 'offen' : 'erledigt', done ? 'erledigt' : 'offen');
    })();
  }
  res.json(items());
});

for (const [route, entity] of [['medications', 'medication'], ['checkups', 'checkup']]) {
  reportsRouter.delete(`/${route}/:id`, (req, res) => {
    const old = db.prepare(`SELECT id, name FROM ${route} WHERE id = ?`).get(req.params.id);
    if (!old) return res.status(404).json({ error: 'Eintrag nicht gefunden' });
    db.transaction(() => {
      db.prepare(`DELETE FROM main.${route} WHERE person_id = person() AND id = ?`).run(old.id);
      logChange.run(entity, old.id, old.name, 'gelöscht', null, null);
    })();
    res.json(items());
  });
}
