import './test-key.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';

// Alle Termine sind erfunden. Es gibt kein echtes Telegram, fetch dorthin ist ersetzt.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gp-term-'));
process.env.DB_PATH = path.join(dir, 't.db');
const { db, asPerson } = await import('../src/db.js');
const { remindersRouter, cleanAppointment, dueAppointments, tick, weekKey } = await import('../src/reminders.js');
const { reportsRouter, checkupReminders } = await import('../src/reports.js');
const { buildCalendar, zurichToDate, addDays, localNow } = await import('../src/calendar.js');
test.after(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const zurich = (day, time) => zurichToDate(day, time);

test('Kalenderdatei: Sommerzeit, ganzer Tag, Sonderzeichen, Zeilenlänge', () => {
  assert.equal(zurich('2027-01-05', '08:30').toISOString(), '2027-01-05T07:30:00.000Z');
  assert.equal(zurich('2027-07-05', '08:30').toISOString(), '2027-07-05T06:30:00.000Z');
  assert.equal(zurich('2027-03-28', '03:00').toISOString(), '2027-03-28T01:00:00.000Z');
  assert.equal(zurich('2027-10-31', '00:30').toISOString(), '2027-10-30T22:30:00.000Z');
  const ics = buildCalendar([
    { id: 1, name: 'Blutabnahme; Test, A', due_on: '2027-01-05', due_time: '08:30', note: `Zeile 1\nZeile 2 ${'ü'.repeat(60)}` },
    { id: 2, name: 'Kontrolle', due_on: '2027-12-31', due_time: null, note: null },
  ], new Date('2026-01-01T00:00:00Z'));
  assert.ok(ics.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(!/[^\r]\n/.test(ics));
  const plain = ics.replace(/\r\n /g, '');
  for (const l of ['DTSTART:20270105T073000Z', 'DTEND:20270105T080000Z', 'SUMMARY:Blutabnahme\\; Test\\, A', `DESCRIPTION:Zeile 1\\nZeile 2 ${'ü'.repeat(60)}`, 'TRIGGER:-P1D', 'DTSTART;VALUE=DATE:20271231', 'DTEND;VALUE=DATE:20280101', 'TRIGGER:-PT15H']) {
    assert.ok(plain.includes(`\r\n${l}\r\n`), l);
  }
});

test('Termin prüfen', () => {
  const err = (b, old) => cleanAppointment(b, '2027-01-05', old).error;
  assert.equal(err({ name: 'A', due_on: '2027-01-05', due_time: '08:30' }), undefined);
  assert.match(err({ name: ' ', due_on: '2027-01-05' }), /Bezeichnung/);
  assert.match(err({ name: 'A', due_on: '2027-02-30' }), /Datum/);
  assert.match(err({ name: 'A', due_on: '2027-01-05', due_time: '25:00' }), /Uhrzeit/);
  assert.match(err({ name: 'A', due_on: '2027-01-04' }), /Vergangenheit/);
  assert.equal(err({ name: 'B', due_on: '2027-01-04' }, { due_on: '2027-01-04' }), undefined);
});

test('Termine anlegen, verschieben, herunterladen und erledigen', async (t) => {
  const app = express().use((req, res, next) => asPerson(1, next)).use('/api', reportsRouter, remindersRouter);
  const srv = app.listen(0);
  t.after(() => { srv.close(); db.exec('DELETE FROM main.checkups'); });
  const call = (method, p, body) => fetch(`http://127.0.0.1:${srv.address().port}/api${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const today = localNow().slice(0, 10);
  const day = addDays(today, 3);

  const { checkups } = await (await call('POST', '/checkups', { name: 'Blutabnahme', due_on: day, due_time: '08:30', note: 'nüchtern' })).json();
  const { id } = checkups[0];
  assert.partialDeepStrictEqual(checkups, [{ name: 'Blutabnahme', due_on: day, due_time: '08:30', note: 'nüchtern', source_label: null }]);
  const de = day.split('-').reverse().join('.');
  assert.deepEqual(asPerson(1, checkupReminders), [`Blutabnahme: Termin am ${de} um 08:30 Uhr.`]);

  const ics = await call('GET', `/checkups/${id}/kalender.ics`);
  assert.match(ics.headers.get('content-type'), /text\/calendar/);
  assert.match(await ics.text(), /SUMMARY:Blutabnahme/);
  assert.equal((await call('GET', '/checkups/99/kalender.ics')).status, 404);

  assert.equal((await call('PATCH', `/checkups/${id}`, { name: 'Blutabnahme', due_on: '2020-01-01' })).status, 400);
  assert.equal((await call('PATCH', `/checkups/${id}`, { name: 'Blutabnahme', due_on: addDays(day, 1) })).status, 200);
  assert.equal(db.prepare('SELECT due_time FROM main.checkups').get().due_time, null);
  assert.deepEqual(db.prepare("SELECT field FROM main.audit_log WHERE entity = 'checkup'").all().map((r) => r.field), ['neu', 'Termin', 'Notiz']);

  await call('PUT', `/checkups/${id}`, { done: true });
  assert.equal((await call('GET', '/kalender.ics')).status, 404);
  assert.deepEqual(asPerson(1, checkupReminders), []);
});

test('Telegram-Hinweise nach Uhrzeit: einmal, nachgeholt, ohne Bezeichnung', async (t) => {
  const real = globalThis.fetch;
  const sent = [];
  let up = true;
  globalThis.fetch = async (url, opts) => {
    if (!up) throw new TypeError('fetch failed');
    sent.push(JSON.parse(opts.body).text);
    return Response.json({ ok: true });
  };
  const realError = console.error;
  console.error = () => {};
  t.after(() => { globalThis.fetch = real; console.error = realError; delete process.env.TELEGRAM_BOT_TOKEN; delete process.env.TELEGRAM_CHAT_ID; });
  const add = db.prepare('INSERT INTO main.checkups (name, due_on, due_time, person_id) VALUES (?, ?, ?, 1)');
  add.run('Geheime Kontrolle', '2027-01-06', '08:30');
  const run = (day, time) => asPerson(1, () => tick(() => 1, zurich(day, time)));

  // Ohne Einrichtung geht nichts hinaus und nichts gilt als erledigt
  await run('2027-01-05', '09:00');
  assert.equal(sent.length, 0);
  Object.assign(process.env, { TELEGRAM_BOT_TOKEN: '1:test', TELEGRAM_CHAT_ID: '1' });

  // Wochenhinweis: Sonntag vor 8 Uhr nicht, bei Ausfall später, dann nur einmal
  assert.equal(weekKey(zurich('2027-01-03', '07:59')), null);
  assert.equal(weekKey(zurich('2027-01-09', '23:00')), '2027-01-03');
  await run('2027-01-03', '07:59');
  up = false;
  await run('2027-01-03', '08:00');
  assert.equal(sent.length, 0);
  up = true;
  await run('2027-01-03', '09:00');
  await run('2027-01-03', '10:00');
  assert.equal(sent.length, 1);
  assert.match(sent[0], /Wochenrückblick.*offene Erinnerungen/);

  // Termin: am Vortag ab 8 Uhr, einmal
  await run('2027-01-05', '07:30');
  assert.equal(sent.length, 1);
  await run('2027-01-05', '08:00');
  await run('2027-01-05', '08:15');
  await run('2027-01-06', '08:10');
  assert.deepEqual(sent.slice(1), ['Gesundheitsportal: Ein Termin oder eine Kontrolle steht an: morgen um 08:30 Uhr. Details stehen im Portal.']);

  // Verschoben zählt neu, Vergangenes am selben Tag nicht mehr
  db.prepare("UPDATE main.checkups SET due_time = '10:00'").run();
  add.run('Zweite', '2027-01-07', null);
  assert.equal(asPerson(1, () => dueAppointments(zurich('2027-01-06', '10:30'))).length, 1);
  await run('2027-01-06', '09:00');
  assert.match(sent[2], /2 Termine oder Kontrollen stehen an: heute um 10:00 Uhr, morgen\./);
  assert.ok(!sent.join().includes('Geheim'));
});
