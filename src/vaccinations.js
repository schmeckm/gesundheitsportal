// Impfpass: eine Zeile je Impfung, von Hand oder aus einem geprüften Foto des Impfausweises (reports.js).
import express from 'express';
import { db } from './db.js';
import { parsePartial, formatPartial, isBefore } from './partial-date.js';
import { cleanDiseases, diseaseText } from './vaccines.js';

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const str = (x, max) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export const listVaccinations = () => db.prepare('SELECT * FROM vaccinations ORDER BY given_on DESC, id DESC').all()
  .map((v) => ({ ...v, diseases: JSON.parse(v.diseases) }));

// Dieselbe Impfung: gleicher Tag und gleicher Name, oder gleicher Tag und dieselben Krankheiten
export const findVaccination = (v, list = listVaccinations()) => list.find((o) => o.given_on === v.given_on
  && (norm(o.name) === norm(v.name) || (v.diseases.length > 0 && v.diseases.join() === o.diseases.join())));

export function insertVaccination(v) {
  return db.prepare(`
    INSERT INTO main.vaccinations (name, diseases, given_on, lot, place, document_id, source_label, source_day, quote, person_id)
    VALUES (@name, @diseases, @given_on, @lot, @place, @document_id, @source_label, @source_day, @quote, person())
  `).run({ document_id: null, source_label: null, source_day: null, quote: null, ...v, diseases: JSON.stringify(v.diseases) }).lastInsertRowid;
}

export function updateVaccination(id, v) {
  db.prepare('UPDATE main.vaccinations SET name = @name, diseases = @diseases, given_on = @given_on, lot = @lot, place = @place WHERE person_id = person() AND id = @id')
    .run({ id, name: v.name, diseases: JSON.stringify(v.diseases), given_on: v.given_on, lot: v.lot, place: v.place });
}

export function vaccinationChanges(old, v) {
  return [['Impfstoff', old.name, v.name], ['Schützt gegen', diseaseText(old.diseases), diseaseText(v.diseases)], ['Datum', formatPartial(old.given_on), formatPartial(v.given_on)],
    ['Charge', old.lot, v.lot], ['Praxis', old.place, v.place]].filter(([, a, b]) => (a || null) !== (b || null));
}

export function cleanVaccination(body, day = today()) {
  const given = parsePartial(body?.given_on);
  const item = { name: str(body?.name, 120), diseases: cleanDiseases(body?.diseases), given_on: given, lot: str(body?.lot, 60) || null, place: str(body?.place, 120) || null };
  if (!item.diseases.length) return { error: 'Bitte ankreuzen, wogegen die Impfung schützt.' };
  if (!given) return { error: 'Bitte das Datum angeben, zum Beispiel 09.05.2018, 05.2018 oder 2018.' };
  if (isBefore(day, given)) return { error: 'Das Datum liegt in der Zukunft.' };
  item.name ||= `Impfung gegen ${diseaseText(item.diseases)}`.slice(0, 120);
  return { item };
}

export const vaccinationsRouter = express.Router();
const json = express.json({ limit: '5kb' });
const log = db.prepare("INSERT INTO main.audit_log (entity, entity_id, parameter, field, old_value, new_value, source, person_id) VALUES ('vaccination', ?, ?, ?, ?, ?, 'manuell', person())");
const byId = (id) => listVaccinations().find((v) => String(v.id) === id);

vaccinationsRouter.get('/vaccinations', (req, res) => res.json(listVaccinations()));

vaccinationsRouter.post('/vaccinations', json, (req, res) => {
  const { item, error } = cleanVaccination(req.body);
  if (error) return res.status(400).json({ error });
  if (findVaccination(item)) return res.status(409).json({ error: 'Diese Impfung steht mit diesem Datum schon im Impfpass.' });
  db.transaction(() => { log.run(insertVaccination(item), item.name, 'neu', null, formatPartial(item.given_on)); })();
  res.json(listVaccinations());
});

vaccinationsRouter.put('/vaccinations/:id', json, (req, res) => {
  const old = byId(req.params.id);
  if (!old) return res.status(404).json({ error: 'Impfung nicht gefunden' });
  const { item, error } = cleanVaccination(req.body);
  if (error) return res.status(400).json({ error });
  if (findVaccination(item, listVaccinations().filter((v) => v.id !== old.id))) return res.status(409).json({ error: 'Diese Impfung steht mit diesem Datum schon im Impfpass.' });
  db.transaction(() => {
    updateVaccination(old.id, item);
    for (const [field, a, b] of vaccinationChanges(old, item)) log.run(old.id, old.name, field, a, b);
  })();
  res.json(listVaccinations());
});

vaccinationsRouter.delete('/vaccinations/:id', (req, res) => {
  const old = byId(req.params.id);
  if (!old) return res.status(404).json({ error: 'Impfung nicht gefunden' });
  db.transaction(() => {
    db.prepare('DELETE FROM main.vaccinations WHERE person_id = person() AND id = ?').run(old.id);
    log.run(old.id, old.name, 'gelöscht', formatPartial(old.given_on), null);
  })();
  res.json(listVaccinations());
});
