// Notfallblatt: eine Karte fürs Portemonnaie mit Notfallkontakt, Allergien, Medikamenten und Diagnosen.
// Allergien und Kontakte trägt man hier ein, Medikamente und Diagnosen kommen aus der Akte und lassen sich einzeln abwählen.
// Nichts davon geht an die Anthropic-API. Was nicht erfasst ist, steht als «nicht erfasst» auf dem Blatt, nie als «keine».
import express from 'express';
import { db } from './db.js';
import { DIAGNOSIS_STATUS, HISTORY_KIND, listHistory } from './diagnoses.js';
import { listMedications } from './reports.js';
import { formatPartial } from './partial-date.js';

export const RECENT_DAYS = 30; // so lange nach der letzten Einnahme gilt ein Mittel als aktuell
const EMPTY = { full_name: '', no_allergies: false, allergies: [], contacts: [], meds: [], note: '' };
const LISTS = {
  allergies: { max: 20, label: 'Allergien', fields: { name: 80, reaction: 80 } },
  contacts: { max: 3, label: 'Notfallkontakte', fields: { name: 80, relation: 40, phone: 30 } },
  meds: { max: 20, label: 'Eigene Medikamente', fields: { name: 80, dose: 80 } },
};
const PHONE = /^\+?[\d\s()/.-]{3,}$/;

const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const tight = (s) => String(s || '').toLowerCase().replace(/\s+/g, '').replace(/μ/g, 'µ');
const line = (s) => String(s ?? '').replace(/[\s\p{Cc}]+/gu, ' ').trim();

// Liefert { form } oder { error }. Fehlt eine Liste in der Anfrage, ist das ein Fehler und kein Löschen.
export function cleanForm(b) {
  const form = { full_name: line(b?.full_name), no_allergies: b?.no_allergies === true, note: String(b?.note ?? '').trim() };
  if (form.full_name.length > 80) return { error: 'Der Name ist zu lang (höchstens 80 Zeichen).' };
  if (form.note.length > 300) return { error: 'Die Hinweise sind zu lang (höchstens 300 Zeichen).' };
  for (const [key, { max, label, fields }] of Object.entries(LISTS)) {
    if (!Array.isArray(b?.[key])) return { error: 'Die Angaben sind unvollständig.' };
    const rows = b[key].map((r) => Object.fromEntries(Object.keys(fields).map((f) => [f, line(r?.[f])]))).filter((r) => Object.values(r).some(Boolean));
    if (rows.length > max) return { error: `${label}: höchstens ${max} Einträge.` };
    for (const r of rows) {
      if (!r.name) return { error: `${label}: Bitte bei jedem Eintrag den Namen ausfüllen.` };
      if (Object.entries(fields).some(([f, n]) => r[f].length > n)) return { error: `${label}: «${r.name.slice(0, 40)}» ist zu lang.` };
      if (key === 'contacts' && !PHONE.test(r.phone)) return { error: `Bitte für ${r.name} eine gültige Telefonnummer eintragen.` };
    }
    form[key] = rows;
  }
  if (form.allergies.length) form.no_allergies = false;
  return { form };
}

// Medikamente aus Arztberichten und eigenen Einnahmen zusammenführen. Bei zwei Dosen zählt die neuere, der Hinweis nennt beide.
export function mergeMedications(reports, intakes, own, day) {
  const limit = new Date(Date.parse(`${day}T00:00:00Z`) - RECENT_DAYS * 86400000).toISOString().slice(0, 10);
  const taken = new Map(intakes.map((i) => [norm(i.name), i]));
  const mine = new Set(own.map((m) => norm(m.name))); // selbst eingetragen geht vor
  const out = [];
  for (const r of reports) {
    const id = norm(r.name);
    const i = taken.get(id);
    taken.delete(id);
    if (mine.has(id)) continue;
    const key = `m:${id}`;
    if (r.status === 'abgesetzt') {
      if (i && i.day >= limit) out.push({ key, name: r.name, dose: i.dose || r.dose || '', preset: false, hint: `als abgesetzt markiert, aber am ${formatPartial(i.day)} eingenommen` });
      continue;
    }
    const newer = i?.dose && (!r.source_day || i.day >= r.source_day);
    const differs = i?.dose && r.dose && tight(i.dose) !== tight(r.dose);
    out.push({
      key, name: r.name, dose: (newer ? i.dose : r.dose || i?.dose) || '', preset: true,
      hint: differs ? `zwei Angaben, bitte prüfen: ${r.dose} (Arztbericht), ${i.dose} (Einnahme am ${formatPartial(i.day)})` : '',
    });
  }
  for (const [id, i] of taken) {
    if (!id || mine.has(id)) continue;
    const recent = i.day >= limit;
    out.push({ key: `m:${id}`, name: i.name, dose: i.dose || '', preset: recent, hint: recent ? '' : `zuletzt eingenommen am ${formatPartial(i.day)}` });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

// Ärztlich bestätigte Diagnosen sind vorgewählt. Verdacht, Früheres und Eingriffe nur auf Wunsch.
const diagnosisItems = () => listHistory().map((d) => {
  const since = formatPartial(d.begin_on);
  const detail = d.kind !== 'diagnose' ? [HISTORY_KIND[d.kind], since]
    : d.status === 'bestaetigt' ? [since && `seit ${since}`] : [DIAGNOSIS_STATUS[d.status], since && `seit ${since}`];
  return { key: `d:${d.id}`, name: d.name, detail: detail.filter(Boolean).join(', '), preset: d.kind === 'diagnose' && d.status === 'bestaetigt' };
});

const row = () => {
  const r = db.prepare('SELECT data, picks FROM emergency_card').get();
  return { form: { ...EMPTY, ...JSON.parse(r?.data || '{}') }, picks: JSON.parse(r?.picks || '{}') };
};
const store = ({ form, picks }) => db.prepare(`
  INSERT INTO main.emergency_card (data, picks, person_id) VALUES (?, ?, person())
  ON CONFLICT(person_id) DO UPDATE SET data = excluded.data, picks = excluded.picks
`).run(JSON.stringify(form), JSON.stringify(picks));

function view() {
  const { form, picks } = row();
  // Letzte Einnahme je Präparat, die Dosis aus der letzten Einnahme mit Dosis. Gross- und Kleinschreibung zählt nicht.
  const intakes = new Map();
  for (const i of db.prepare('SELECT medication AS name, dose, substr(taken_at, 1, 10) AS day FROM intakes ORDER BY taken_at DESC, id DESC').all()) {
    const known = intakes.get(norm(i.name));
    if (!known) intakes.set(norm(i.name), i);
    else if (!known.dose) known.dose = i.dose;
  }
  const profile = Object.fromEntries(db.prepare("SELECT key, value FROM profile WHERE key IN ('birth_date', 'blood_type')").all().map((r) => [r.key, r.value]));
  const choose = (items) => items.map((i) => ({ ...i, on: picks[i.key] ?? i.preset }));
  return {
    form, today: today(), birth_date: profile.birth_date || null, blood_type: profile.blood_type || null,
    medications: choose(mergeMedications(listMedications(), [...intakes.values()], form.meds, today())),
    diagnoses: choose(diagnosisItems()),
  };
}

const text = (v) => (Array.isArray(v) ? v.map((r) => Object.values(r).filter(Boolean).join(', ')).join('; ') : v === true ? 'ja' : v || '') || null;
const AUDIT = { full_name: 'Name', no_allergies: 'Keine Allergien bekannt', allergies: 'Allergien', contacts: 'Notfallkontakte', meds: 'Eigene Medikamente', note: 'Hinweise' };
const logChange = db.prepare("INSERT INTO main.audit_log (entity, parameter, field, old_value, new_value, source, person_id) VALUES ('emergency', 'Notfallblatt', ?, ?, ?, 'manuell', person())");

export const emergencyRouter = express.Router();
const json = express.json({ limit: '30kb' });

emergencyRouter.get('/emergency', (req, res) => res.json(view()));

emergencyRouter.put('/emergency', json, (req, res) => {
  const { form, error } = cleanForm(req.body);
  if (error) return res.status(400).json({ error });
  const old = row();
  db.transaction(() => {
    store({ form, picks: old.picks });
    for (const [key, label] of Object.entries(AUDIT)) {
      if (text(old.form[key]) !== text(form[key])) logChange.run(label, text(old.form[key]), text(form[key]));
    }
  })();
  res.json(view());
});

// Einen Eintrag aus der Akte aufs Blatt nehmen oder weglassen
emergencyRouter.put('/emergency/selection', json, (req, res) => {
  const { key, on } = req.body || {};
  const now = view();
  const items = [...now.medications, ...now.diagnoses];
  if (typeof on !== 'boolean' || !items.some((i) => i.key === key)) return res.status(400).json({ error: 'Diesen Eintrag gibt es nicht mehr.' });
  const { form, picks } = row();
  store({ form, picks: { ...picks, [key]: on } });
  res.json(view());
});
