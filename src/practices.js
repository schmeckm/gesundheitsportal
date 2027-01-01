// Bericht an eine Praxis senden: PDF mit Passwort erstellen, prüfen lassen, erst nach Bestätigung verschicken.
// Das fertige PDF liegt nur kurz im Arbeitsspeicher. Das Passwort wird nirgends gespeichert und darf nicht in die Mail.
import express from 'express';
import crypto from 'node:crypto';
import { PDFDocument } from '@cantoo/pdf-lib';
import { db } from './db.js';
import { addOriginals } from './export-pdf.js';
import { GmailError, sendMail } from './gmail.js';
import { SECTIONS, limitTo } from './shares.js';
import { summaryPdf } from './summary-pdf.js';

const KEEP_MS = 30 * 60 * 1000;
const MAX_PDF_MB = 17; // Gmail nimmt Mails bis 25 MB, ein Anhang wächst beim Verschicken um gut ein Drittel
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // ohne 0/O und 1/I/L, damit es am Telefon klappt

// 12 Zeichen, rund 59 Bit
export const newPassword = () => Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('')).join('-');

const line = (s, max) => String(s ?? '').replace(/[\s\p{Cc}]+/gu, ' ').trim().slice(0, max);
const EMAIL = /^[\w.!#$%&'*+/=?^`{|}~-]{1,64}@(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z\d-]{2,}$/i;
const base64Lines = (buf) => buf.toString('base64').replace(/.{76}/g, '$&\r\n');
// Kopfzeilen mit Umlauten in Stücken zu höchstens 75 Zeichen (RFC 2047)
const encodeHeader = (s) => {
  const parts = [''];
  for (const c of s) {
    if (Buffer.byteLength(parts.at(-1) + c) > 42) parts.push('');
    parts[parts.length - 1] += c;
  }
  return parts.map((p) => `=?UTF-8?B?${Buffer.from(p).toString('base64')}?=`).join('\r\n ');
};

// Ohne From: Gmail setzt Adresse und Namen des eigenen Kontos ein
export function buildMail({ to, subject, text, filename, pdf }) {
  const boundary = `gp-${crypto.randomBytes(12).toString('hex')}`;
  return Buffer.from([
    `To: <${to}>`, `Subject: ${encodeHeader(subject)}`, 'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${boundary}"`, '',
    `--${boundary}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', base64Lines(Buffer.from(text.replace(/\r?\n/g, '\r\n'))), '',
    `--${boundary}`, `Content-Type: application/pdf; name="${filename}"`, `Content-Disposition: attachment; filename="${filename}"`, 'Content-Transfer-Encoding: base64', '', base64Lines(pdf), '',
    `--${boundary}--`, '',
  ].join('\r\n'));
}

// Vorbereitete Berichte: Kennung -> { person, pdf, password, filename, content, expires }. Höchstens einer pro Person.
const prepared = new Map();
const drop = () => { for (const [k, v] of prepared) if (v.expires < Date.now()) prepared.delete(k); };
setInterval(drop, 60 * 1000).unref();
const find = (req) => { drop(); const p = prepared.get(req.params.id); return p?.person === req.person ? p : null; };
const GONE = { error: 'Dieser Bericht ist nicht mehr vorbereitet. Bitte das PDF neu erstellen.' };

const list = () => db.prepare('SELECT id, name, email FROM practices ORDER BY name COLLATE NOCASE, id').all();
const log = (p, field, content) => db.prepare("INSERT INTO main.audit_log (entity, parameter, field, new_value, source, person_id) VALUES ('practice', ?, ?, ?, 'manuell', person())")
  .run(`Bericht an ${p.name} (${p.email})`, field, content);

// chronology() liefert die Zusammenfassung, originals(ids) die Dateien der Befunde samt Grösse
export function practiceRoutes(app, { chronology, originals }) {
  const json = express.json({ limit: '20kb' });

  app.get('/api/practices', (req, res) => res.json(list()));

  app.post('/api/practices', json, (req, res) => {
    const name = line(req.body?.name, 80);
    const email = line(req.body?.email, 300);
    if (!name) return res.status(400).json({ error: 'Bitte den Namen der Praxis eintragen.' });
    if (email.length > 254 || !EMAIL.test(email)) return res.status(400).json({ error: 'Die E-Mail-Adresse ist nicht gültig.' });
    if (list().some((p) => p.email.toLowerCase() === email.toLowerCase())) return res.status(409).json({ error: 'Diese E-Mail-Adresse ist schon gespeichert.' });
    const { lastInsertRowid } = db.prepare('INSERT INTO main.practices (name, email, person_id) VALUES (?, ?, person())').run(name, email);
    res.json({ id: Number(lastInsertRowid), practices: list() });
  });

  app.delete('/api/practices/:id', (req, res) => {
    const { changes } = db.prepare('DELETE FROM main.practices WHERE person_id = person() AND id = ?').run(req.params.id);
    if (!changes) return res.status(404).json({ error: 'Praxis nicht gefunden' });
    res.json(list());
  });

  // Schritt 1: PDF erstellen. Verschickt noch nichts.
  app.post('/api/practice-mail', json, async (req, res) => {
    const pick = (x) => (Array.isArray(x) ? x : []);
    const sections = SECTIONS.filter((s) => pick(req.body?.sections).includes(s));
    const ids = [...new Set(pick(req.body?.documents))];
    const name = line(req.body?.name, 120);
    if (ids.length > 50 || !ids.every((id) => Number.isInteger(id))) return res.status(400).json({ error: 'Keine gültige Auswahl' });
    const summary = sections.some((s) => s !== 'checkin');
    if (!summary && !ids.length) return res.status(400).json({ error: 'Bitte mindestens einen Abschnitt oder Befund auswählen.' });

    const known = db.prepare('SELECT 1 FROM documents WHERE id = ?');
    if (!ids.every((id) => known.get(id))) return res.status(404).json({ error: 'Befund nicht gefunden' });
    const { docs, bytes } = originals(ids);
    const tooBig = { error: `Der Bericht ist grösser als ${MAX_PDF_MB} MB und passt nicht in eine E-Mail. Bitte weniger Originalbefunde auswählen.` };
    if (bytes > 2 * MAX_PDF_MB * 1024 * 1024) return res.status(413).json(tooBig);

    const c = chronology();
    const doc = summary ? await summaryPdf(limitTo(c, sections), sections, name) : await PDFDocument.create();
    const failed = await addOriginals(doc, docs);
    if (failed.length) return res.status(422).json({ error: 'Nicht alle Befunde lassen sich in ein PDF übernehmen.', failed });
    doc.setTitle('Unterlagen');
    const password = newPassword();
    // Das Besitzer-Passwort ist zufällig und wird verworfen. Lesen, Drucken und Kopieren geht mit dem Passwort uneingeschränkt.
    doc.encrypt({ userPassword: password, ownerPassword: crypto.randomBytes(24).toString('base64url'), permissions: { printing: 'highResolution', copying: true, contentAccessibility: true } });
    const pdf = Buffer.from(await doc.save());
    if (pdf.length > MAX_PDF_MB * 1024 * 1024) return res.status(413).json(tooBig);

    db.prepare("INSERT INTO main.profile (key, value, person_id) VALUES ('report_name', ?, person()) ON CONFLICT(person_id, key) DO UPDATE SET value = excluded.value").run(name);
    for (const [k, v] of prepared) if (v.person === req.person) prepared.delete(k);
    const id = crypto.randomUUID();
    const content = [summary && 'Zusammenfassung', docs.length && (docs.length === 1 ? '1 Originalbefund' : `${docs.length} Originalbefunde`)].filter(Boolean).join(' und ');
    const filename = `Unterlagen-${c.tag}.pdf`;
    prepared.set(id, { person: req.person, pdf, password, filename, content, expires: Date.now() + KEEP_MS });
    res.json({ id, password, filename, content, size: pdf.length, pages: doc.getPageCount() });
  });

  app.get('/api/practice-mail/:id/file', (req, res) => {
    const p = find(req);
    if (!p) return res.status(404).json(GONE);
    res.set({ 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${p.filename}"` });
    res.send(p.pdf);
  });

  // Schritt 2: genau dieses PDF einmal verschicken. email = Adresse, die bei der Bestätigung zu sehen war.
  app.post('/api/practice-mail/:id/send', json, async (req, res) => {
    const p = find(req);
    if (!p) return res.status(404).json(GONE);
    const practice = list().find((x) => x.id === req.body?.practice_id);
    if (!practice) return res.status(404).json({ error: 'Praxis nicht gefunden' });
    if (practice.email !== req.body?.email) return res.status(409).json({ error: 'Die Adresse der Praxis hat sich geändert. Bitte nochmal prüfen.' });
    const subject = line(req.body?.subject, 150);
    const text = String(req.body?.text ?? '').trim();
    if (!subject || !text) return res.status(400).json({ error: 'Betreff und Text dürfen nicht leer sein.' });
    if (text.length > 5000) return res.status(400).json({ error: 'Der Text ist zu lang, höchstens 5000 Zeichen.' });
    const bare = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (bare(subject + text).includes(bare(p.password))) return res.status(400).json({ error: 'Das Passwort darf nicht in der E-Mail stehen. Bitte teile es der Praxis separat mit.' });

    prepared.delete(req.params.id); // ein zweiter Klick verschickt nichts doppelt
    try {
      await sendMail(req.account, buildMail({ to: practice.email, subject, text, filename: p.filename, pdf: p.pdf }));
    } catch (err) {
      if (!(err instanceof GmailError)) throw err;
      if (err.unclear) log(practice, 'Versand unklar', p.content);
      else prepared.set(req.params.id, p);
      return res.status(err.status).json({ error: err.message, unclear: !!err.unclear });
    }
    log(practice, 'gesendet', p.content);
    res.json({ ok: true });
  });
}
