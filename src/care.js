// Pflege zu Hause: Land, Medikationsplan, Tagesliste, Gabe, Besuch und enger Pflegezugang.
// Die Familie bleibt der Weg für Angehörige mit voller Akte. Pflege sieht nur den engen Ausschnitt.
import express from 'express';
import { db, account } from './db.js';

export const SLOTS = ['morgen', 'mittag', 'abend', 'nacht'];
export const DOSE_STATUS = { genommen: 'genommen', gegeben: 'gegeben', nicht: 'nicht gegeben' };
const COUNTRY = { ch: 'Schweiz', de: 'Deutschland' };
const clean = (s, n = 80) => String(s ?? '').normalize('NFC').replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, n);
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
const nowLocal = () => new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Zurich' }).replace(' ', 'T').slice(0, 16);

export const countryOf = () => {
  const c = db.prepare('SELECT country FROM portal_settings WHERE id = 1').get()?.country;
  return c === 'ch' || c === 'de' ? c : null;
};
export const countryView = () => ({ country: countryOf(), label: COUNTRY[countryOf()] || null, code: countryOf() === 'de' ? 'PZN' : countryOf() === 'ch' ? 'GTIN oder Pharmacode' : 'Kennung' });

export const canCare = (carer, person) => carer === person
  || !!db.prepare('SELECT 1 FROM care_grants WHERE person_id = ? AND carer_id = ?').get(person, carer);

export const careRecordsOf = (carer) => db.prepare(`
  SELECT p.id, COALESCE(u.username, p.name) AS name FROM care_grants g
  JOIN persons p ON p.id = g.person_id LEFT JOIN users u ON u.person_id = p.id
  WHERE g.carer_id = ? ORDER BY name COLLATE NOCASE, p.id
`).all(carer).map((r) => ({ ...r, own: false, care: true }));

const timesOf = (raw) => String(raw || '').split(',').map((s) => s.trim()).filter((s) => SLOTS.includes(s));
const listMeds = () => db.prepare('SELECT id, name, ingredient, strength, form, dose, times, reason, note, status, code FROM care_meds ORDER BY status != \'aktiv\', name COLLATE NOCASE').all()
  .map((m) => ({ ...m, times: timesOf(m.times) }));

function todayView() {
  const day = today();
  const card = db.prepare('SELECT data FROM emergency_card').get();
  const form = card ? JSON.parse(card.data) : {};
  const doses = db.prepare('SELECT med_id, slot, status, at, by_username FROM care_doses WHERE at LIKE ?').all(`${day}%`);
  const due = [];
  for (const m of listMeds().filter((x) => x.status === 'aktiv')) {
    for (const slot of m.times) {
      const done = doses.find((d) => d.med_id === m.id && d.slot === slot);
      due.push({ med_id: m.id, name: m.name, dose: m.dose, slot, status: done?.status || null, at: done?.at || null, by: done?.by_username || null });
    }
  }
  const last = (name) => db.prepare("SELECT value, value2, unit, at FROM entries WHERE kind = 'vital' AND name = ? ORDER BY at DESC LIMIT 1").get(name) || null;
  return {
    day,
    country: countryView(),
    allergies: form.no_allergies ? [] : (form.allergies || []).map((a) => a.name).filter(Boolean),
    no_allergies: !!form.no_allergies,
    contacts: form.contacts || [],
    due,
    vitals: { blutdruck: last('Blutdruck'), puls: last('Puls') || last('Herzfrequenz'), gewicht: last('Gewicht') },
    visits: db.prepare('SELECT id, arrived_at, observation, note, bp_sys, bp_dia, pulse, weight, by_username FROM care_visits ORDER BY arrived_at DESC LIMIT 5').all(),
    meds: listMeds(),
  };
}

function saveMed(body, id) {
  const name = clean(body?.name);
  if (!name) return { error: 'Bitte den Namen des Mittels eintragen.' };
  const status = body?.status === 'pausiert' ? 'pausiert' : 'aktiv';
  const times = timesOf(Array.isArray(body?.times) ? body.times.join(',') : body?.times).join(',');
  const row = {
    name, ingredient: clean(body?.ingredient) || null, strength: clean(body?.strength, 40) || null, form: clean(body?.form, 40) || null,
    dose: clean(body?.dose, 80) || null, times, reason: clean(body?.reason, 120) || null, note: clean(body?.note, 200) || null,
    status, code: clean(body?.code, 40) || null,
  };
  if (id) {
    const n = db.prepare(`UPDATE main.care_meds SET name=@name, ingredient=@ingredient, strength=@strength, form=@form, dose=@dose, times=@times, reason=@reason, note=@note, status=@status, code=@code WHERE id=@id AND person_id=person()`).run({ ...row, id }).changes;
    if (!n) return { error: 'Mittel nicht gefunden.' };
  } else {
    db.prepare(`INSERT INTO main.care_meds (name, ingredient, strength, form, dose, times, reason, note, status, code, person_id) VALUES (@name, @ingredient, @strength, @form, @dose, @times, @reason, @note, @status, @code, person())`).run(row);
  }
  return { ok: true };
}

export function careRoutes(app, confirmPassword) {
  const json = express.json({ limit: '4kb' });

  app.get('/api/admin/country', (req, res) => res.json(countryView()));
  app.put('/api/admin/country', json, (req, res) => {
    const country = req.body?.country;
    if (country !== 'ch' && country !== 'de' && country !== null && country !== '') return res.status(400).json({ error: 'Bitte Schweiz oder Deutschland wählen.' });
    db.prepare('UPDATE portal_settings SET country = ? WHERE id = 1').run(country || null);
    res.json(countryView());
  });

  app.get('/api/care/today', (req, res) => res.json(todayView()));
  app.get('/api/care/meds', (req, res) => res.json({ ...countryView(), meds: listMeds() }));

  app.post('/api/care/meds', json, (req, res) => {
    if (req.care) return res.status(403).json({ error: 'Den Plan ändert die Pflege nicht.' });
    const out = saveMed(req.body);
    if (out.error) return res.status(400).json(out);
    res.json(todayView());
  });
  app.put('/api/care/meds/:id', json, (req, res) => {
    if (req.care) return res.status(403).json({ error: 'Den Plan ändert die Pflege nicht.' });
    const out = saveMed(req.body, Number(req.params.id));
    if (out.error) return res.status(out.error.includes('gefunden') ? 404 : 400).json(out);
    res.json(todayView());
  });
  app.delete('/api/care/meds/:id', (req, res) => {
    if (req.care) return res.status(403).json({ error: 'Den Plan ändert die Pflege nicht.' });
    db.prepare('DELETE FROM main.care_meds WHERE id = ? AND person_id = person()').run(Number(req.params.id));
    res.json(todayView());
  });

  app.post('/api/care/doses', json, (req, res) => {
    const med = db.prepare('SELECT id, name, dose, times, status FROM care_meds WHERE id = ?').get(Number(req.body?.med_id));
    const slot = SLOTS.includes(req.body?.slot) ? req.body.slot : null;
    let status = req.body?.status;
    if (!med || med.status !== 'aktiv' || !slot || !timesOf(med.times).includes(slot)) return res.status(400).json({ error: 'Diese Gabe steht heute nicht auf dem Plan.' });
    if (req.care) {
      if (status !== 'gegeben' && status !== 'nicht') return res.status(400).json({ error: 'Bitte gegeben oder nicht gegeben wählen.' });
    } else if (status !== 'genommen' && status !== 'nicht') {
      return res.status(400).json({ error: 'Bitte genommen oder nicht genommen wählen.' });
    }
    const at = nowLocal();
    db.prepare('DELETE FROM main.care_doses WHERE med_id = ? AND slot = ? AND at LIKE ? AND person_id = person()').run(med.id, slot, `${today()}%`);
    db.prepare('INSERT INTO main.care_doses (med_id, slot, status, at, by_username, person_id) VALUES (?, ?, ?, ?, ?, person())').run(med.id, slot, status, at, account().username);
    if (status !== 'nicht') {
      db.prepare('INSERT INTO main.intakes (medication, dose, taken_at, slot, person_id) VALUES (?, ?, ?, ?, person())').run(med.name, med.dose, at, slot);
    }
    db.prepare("INSERT INTO main.audit_log (entity, parameter, field, new_value, source, person_id) VALUES ('care', ?, 'Gabe', ?, 'manuell', person())").run(med.name, `${slot}: ${DOSE_STATUS[status]}`);
    res.json(todayView());
  });

  app.post('/api/care/visits', json, (req, res) => {
    const arrived = clean(req.body?.arrived_at, 16) || nowLocal();
    const observation = clean(req.body?.observation, 200) || null;
    const note = clean(req.body?.note, 200) || null;
    const num = (v) => (v === '' || v == null ? null : Number(v));
    const bp_sys = num(req.body?.bp_sys);
    const bp_dia = num(req.body?.bp_dia);
    const pulse = num(req.body?.pulse);
    const weight = num(req.body?.weight);
    if ([bp_sys, bp_dia, pulse, weight].some((n) => n != null && !Number.isFinite(n))) return res.status(400).json({ error: 'Bitte die Vitalwerte als Zahl eintragen.' });
    db.prepare(`INSERT INTO main.care_visits (arrived_at, observation, note, bp_sys, bp_dia, pulse, weight, by_username, person_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, person())`)
      .run(arrived, observation, note, bp_sys, bp_dia, pulse, weight, account().username);
    const addVital = (name, value, unit, value2 = null) => {
      if (value == null) return;
      db.prepare('INSERT INTO main.entries (kind, name, at, value, value2, unit, person_id) VALUES (?, ?, ?, ?, ?, ?, person())').run('vital', name, arrived, value, value2, unit);
    };
    if (bp_sys != null && bp_dia != null) addVital('Blutdruck', bp_sys, 'mmHg', bp_dia);
    addVital('Puls', pulse, '/min');
    addVital('Gewicht', weight, 'kg');
    res.json(todayView());
  });
}

// Pflegezugang gehört zum eigenen Konto, auch wenn gerade eine andere Akte offen ist
export function careAccessRoutes(app, confirmPassword) {
  const json = express.json({ limit: '1kb' });
  const view = () => {
    const me = account().id;
    return {
      given: db.prepare('SELECT g.carer_id AS id, u.username AS name FROM care_grants g JOIN users u ON u.person_id = g.carer_id WHERE g.person_id = ? ORDER BY name COLLATE NOCASE').all(me),
      received: careRecordsOf(me),
    };
  };
  app.get('/api/care-access', (req, res) => res.json(view()));
  app.post('/api/care-access/allow', json, (req, res) => {
    const username = clean(req.body?.username, 40);
    const user = username && db.prepare('SELECT person_id AS id, username FROM users WHERE username = ? COLLATE NOCASE').get(username);
    if (!user) return res.status(404).json({ error: 'Ein Konto mit diesem Benutzernamen gibt es nicht.' });
    if (user.id === req.account) return res.status(400).json({ error: 'Das bist du selbst.' });
    if (!confirmPassword(req, res)) return;
    db.prepare('INSERT INTO care_grants (person_id, carer_id, granted_at) VALUES (?, ?, ?) ON CONFLICT(person_id, carer_id) DO UPDATE SET granted_at = excluded.granted_at').run(req.account, user.id, Date.now());
    res.json(view());
  });
  app.post('/api/care-access/end', json, (req, res) => {
    const id = Number(req.body?.id);
    db.prepare('DELETE FROM care_grants WHERE person_id = ? AND carer_id = ?').run(req.account, id);
    db.prepare('DELETE FROM care_grants WHERE person_id = ? AND carer_id = ?').run(id, req.account);
    res.json(view());
  });
  app.post('/api/care-access/open', json, (req, res) => {
    const person = req.body?.person;
    if (!Number.isInteger(person) || !canCare(req.account, person)) return res.status(403).json({ error: 'Diesen Pflegezugang gibt es nicht.' });
    db.prepare('UPDATE sessions SET open_person = ? WHERE token_hash = ?').run(person === req.account ? null : person, req.session);
    res.json({ person });
  });
}
