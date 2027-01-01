import express from 'express';
import { db, isOwner } from './db.js';
import { isDay } from './trends.js';
import { listCheckups, items } from './reports.js';
import { addDays, buildCalendar, localNow } from './calendar.js';
import { notify, telegramStatus, NotifyError } from './notify.js';

// Eigene Termine liegen in derselben Tabelle wie die Kontrollen aus Arztberichten, nur ohne Verweis auf einen Bericht.
// So lässt sich auch eine empfohlene Kontrolle auf einen festen Termin legen.
const deDay = (d) => d.split('-').reverse().join('.');
const whenText = (c) => (c.due_on ? `${deDay(c.due_on)}${c.due_time ? ` um ${c.due_time}` : ''}` : null);

export function cleanAppointment(body, today, old = null) {
  const b = body || {};
  const str = (x, max) => String(x ?? '').trim().slice(0, max);
  const item = { name: str(b.name, 100), due_on: str(b.due_on, 20), due_time: str(b.due_time, 20) || null, note: str(b.note, 300) || null };
  if (!item.name) return { error: 'Bezeichnung fehlt.' };
  if (!isDay(item.due_on)) return { error: 'Datum fehlt oder ist ungültig.' };
  if (item.due_on < today && item.due_on !== old?.due_on) return { error: 'Das Datum liegt in der Vergangenheit.' };
  if (item.due_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.due_time)) return { error: 'Uhrzeit ist ungültig.' };
  return { item };
}

export const remindersRouter = express.Router();
const json = express.json({ limit: '5kb' });
const log = db.prepare("INSERT INTO main.audit_log (entity, entity_id, parameter, field, old_value, new_value, source, person_id) VALUES ('checkup', ?, ?, ?, ?, ?, 'manuell', person())");
const today = () => localNow().slice(0, 10);

remindersRouter.post('/checkups', json, (req, res) => {
  const { item, error } = cleanAppointment(req.body, today());
  if (error) return res.status(400).json({ error });
  db.transaction(() => {
    const id = db.prepare('INSERT INTO main.checkups (name, due_on, due_time, note, person_id) VALUES (@name, @due_on, @due_time, @note, person())').run(item).lastInsertRowid;
    log.run(id, item.name, 'neu', null, whenText(item));
  })();
  res.json(items());
});

remindersRouter.patch('/checkups/:id', json, (req, res) => {
  const old = db.prepare('SELECT * FROM checkups WHERE id = ?').get(req.params.id);
  if (!old) return res.status(404).json({ error: 'Termin nicht gefunden' });
  const { item, error } = cleanAppointment(req.body, today(), old);
  if (error) return res.status(400).json({ error });
  db.transaction(() => {
    db.prepare('UPDATE main.checkups SET name = @name, due_on = @due_on, due_time = @due_time, note = @note WHERE person_id = person() AND id = @id').run({ ...item, id: old.id });
    for (const [field, from, to] of [['Name', old.name, item.name], ['Termin', whenText(old), whenText(item)], ['Notiz', old.note, item.note]]) {
      if (from !== to) log.run(old.id, old.name, field, from, to);
    }
  })();
  res.json(items());
});

function sendCalendar(res, list) {
  if (!list.length) return res.status(404).json({ error: 'Kein Termin mit Datum gefunden' });
  res.set({ 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `attachment; filename="${list.length === 1 ? 'Termin' : 'Termine'}.ics"`, 'cache-control': 'private, no-store' });
  res.send(buildCalendar(list));
}
remindersRouter.get('/checkups/:id/kalender.ics', (req, res) => sendCalendar(res, listCheckups().filter((c) => String(c.id) === req.params.id && c.due_on)));
// Alle offenen ab heute
remindersRouter.get('/kalender.ics', (req, res) => sendCalendar(res, listCheckups().filter((c) => !c.done_on && c.due_on >= today())));

// ---- Telegram: Stand und Probe ----
remindersRouter.get('/telegram', (req, res) => res.json(isOwner() ? telegramStatus() : { available: false }));
remindersRouter.post('/telegram/test', async (req, res) => {
  if (!isOwner()) return res.status(403).json({ error: 'Telegram richtet nur ein, wem das Portal gehört.' });
  try {
    const sent = await notify('Gesundheitsportal: Testnachricht. Die Hinweise kommen hier an.');
    if (!sent) return res.status(409).json({ error: 'Telegram ist noch nicht eingerichtet.' });
    res.json({ ok: true });
  } catch (err) {
    res.status(502).json({ error: err instanceof NotifyError ? err.message : 'Der Versand ist fehlgeschlagen.' });
  }
});

// ---- Hinweise nach Uhrzeit. Der Rechner ist nicht immer an, deshalb wird Verpasstes nachgeholt. ----
const FROM_HOUR = '08:00';

// Am Vortag ab 8 Uhr, einmal je Termin. Wird der Termin verschoben, zählt er neu.
export function dueAppointments(now = new Date()) {
  const [day, time] = localNow(now).split(' ');
  if (time < FROM_HOUR) return [];
  return db.prepare('SELECT * FROM checkups WHERE done_on IS NULL AND due_on IN (?, ?) ORDER BY due_on, due_time').all(day, addDays(day, 1))
    .filter((c) => c.reminded_for !== whenText(c) && !(c.due_on === day && c.due_time && c.due_time <= time));
}

// Ohne Bezeichnung und Notiz, nur Tag und Uhrzeit
export function appointmentText(list, now = new Date()) {
  const day = localNow(now).slice(0, 10);
  const part = (c) => `${c.due_on === day ? 'heute' : 'morgen'}${c.due_time ? ` um ${c.due_time} Uhr` : ''}`;
  const what = list.length === 1 ? 'Ein Termin oder eine Kontrolle steht an' : `${list.length} Termine oder Kontrollen stehen an`;
  return `Gesundheitsportal: ${what}: ${list.map(part).join(', ')}. Details stehen im Portal.`;
}

const setProfile = db.prepare('INSERT INTO main.profile (key, value, person_id) VALUES (?, ?, person()) ON CONFLICT(person_id, key) DO UPDATE SET value = excluded.value');

// Sonntag dieser Woche, sobald es dort 8 Uhr war. Dann ist auch der Wochenrückblick fertig.
export function weekKey(now = new Date()) {
  const [day, time] = localNow(now).split(' ');
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sonntag
  return weekday === 0 && time < FROM_HOUR ? null : addDays(day, -weekday);
}

let running = false;
export async function tick(countReminders, now = new Date()) {
  if (running || !telegramStatus().configured) return;
  running = true;
  try {
    // Erst nach dem Versand merken. Ist Telegram nicht erreichbar, folgt beim nächsten Durchlauf ein neuer Versuch.
    const due = dueAppointments(now);
    if (due.length && await notify(appointmentText(due, now))) {
      for (const c of due) db.prepare('UPDATE main.checkups SET reminded_for = ? WHERE person_id = person() AND id = ?').run(whenText(c), c.id);
    }
    const week = weekKey(now);
    if (week && db.prepare("SELECT value FROM profile WHERE key = 'last_weekly'").get()?.value !== week) {
      const sent = await notify(countReminders()
        ? 'Gesundheitsportal: Dein Wochenrückblick ist bereit und es gibt offene Erinnerungen. Bitte Portal öffnen.'
        : 'Gesundheitsportal: Dein Wochenrückblick ist bereit. Bitte Portal öffnen.');
      if (sent) setProfile.run('last_weekly', week);
    }
  } catch (err) {
    console.error('Benachrichtigung fehlgeschlagen:', err instanceof NotifyError ? err.message : err);
  } finally {
    running = false;
  }
}
