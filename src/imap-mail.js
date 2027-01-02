// Befunde aus GMX und web.de über IMAP holen (nur lesen). Das App-Passwort wird bei jedem Aufruf mitgeschickt
// und nirgends gespeichert. Der Server verbindet sich nur mit den fest hinterlegten Hosts unten.
import express from 'express';
import { ImapFlow } from 'imapflow';
import { db } from './db.js';
import { fingerprint } from './crypto.js';

const PROVIDERS = {
  gmx: { name: 'GMX', host: 'imap.gmx.net' },
  webde: { name: 'web.de', host: 'imap.web.de' },
  bluewin: { name: 'Bluewin', host: 'imap.bluewin.ch' },
};
const MAX_BYTES = 25 * 1024 * 1024;
const MIN_IMAGE_BYTES = 30 * 1024; // kleinere Bilder sind Logos und Signaturen
const SCAN = 200; // die letzten so vielen Mails durchsuchen
const LIKELY = /labor|befund|blut|\blab\b|blood|arztbrief|arztbericht|entlassung|spital|klinik|radiolog|patholog|impf|r(ö|oe)ntgen|\bmrt\b|sonogra|ultraschall|hospital|discharge/i;
const TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };

export class ImapError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Alle Teile mit Anhang aus der Gliederung der Mail einsammeln
function attachmentParts(node, out = [], path = '') {
  if (!node) return out;
  if (node.childNodes?.length) {
    node.childNodes.forEach((child, i) => attachmentParts(child, out, path ? `${path}.${i + 1}` : String(i + 1)));
    return out;
  }
  const type = TYPES[`${node.type || ''}/${node.subtype || ''}`.toLowerCase()];
  const filename = node.dispositionParameters?.filename || node.parameters?.name || '';
  const size = node.size || 0;
  if (type && (node.disposition === 'attachment' || filename) && size <= MAX_BYTES && (type === 'pdf' || size >= MIN_IMAGE_BYTES)) {
    out.push({ part: path || '1', filename, size, type });
  }
  return out;
}

async function connect({ provider, email, password }) {
  const host = PROVIDERS[provider];
  if (!host) throw new ImapError(400, 'Unbekannter Anbieter.');
  const client = new ImapFlow({
    host: host.host, port: 993, secure: true, logger: false,
    auth: { user: email, pass: password }, socketTimeout: 30000, greetingTimeout: 15000,
  });
  client.on('error', () => {}); // Fehler kommen über den Aufruf zurück
  try {
    await client.connect();
  } catch (err) {
    const auth = /auth|login|credentials|invalid/i.test(`${err.message} ${err.responseText || ''} ${err.serverResponseCode || ''}`);
    throw new ImapError(auth ? 401 : 502, auth
      ? `Anmeldung bei ${host.name} fehlgeschlagen. Prüfe die Adresse und das App-Passwort, und ob IMAP im Postfach eingeschaltet ist.`
      : `Verbindung zu ${host.name} nicht möglich. Bitte später nochmal versuchen.`);
  }
  return client;
}

export async function searchAttachments(creds, term) {
  const client = await connect(creds);
  const lock = await client.getMailboxLock('INBOX');
  try {
    const since = new Date(Date.now() - 2 * 365 * 24 * 3600 * 1000);
    const uids = (await client.search({ since }, { uid: true })) || [];
    const recent = uids.slice(-SCAN);
    const own = String(term || '').trim().toLowerCase();
    const files = [];
    if (recent.length) {
      for await (const m of client.fetch(recent, { uid: true, envelope: true, bodyStructure: true, internalDate: true }, { uid: true })) {
        const subject = m.envelope?.subject || '';
        const from = m.envelope?.from?.[0]?.name || m.envelope?.from?.[0]?.address || '';
        for (const a of attachmentParts(m.bodyStructure)) {
          const text = `${a.filename} ${subject} ${from}`;
          const hit = own ? text.toLowerCase().includes(own) : LIKELY.test(text);
          if (!hit) continue;
          files.push({
            uid: m.uid, part: a.part, filename: a.filename, size: a.size, subject, from,
            date: new Date(m.internalDate).toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' }),
            likely: LIKELY.test(`${a.filename} ${subject} ${from}`),
          });
        }
      }
    }
    files.sort((x, y) => Number(y.likely) - Number(x.likely) || y.uid - x.uid);
    return files;
  } finally {
    lock.release();
    await client.logout().catch(() => {});
  }
}

export async function downloadAttachment(creds, uid, part) {
  const client = await connect(creds);
  const lock = await client.getMailboxLock('INBOX');
  try {
    const msg = await client.fetchOne(uid, { bodyStructure: true }, { uid: true });
    const a = attachmentParts(msg?.bodyStructure).find((x) => x.part === part);
    if (!a) throw new ImapError(404, 'Diesen Anhang gibt es nicht mehr.');
    const { content } = await client.download(uid, part, { uid: true });
    const chunks = [];
    let total = 0;
    for await (const c of content) {
      total += c.length;
      if (total > MAX_BYTES) throw new ImapError(400, 'Der Anhang ist zu gross.');
      chunks.push(c);
    }
    return { buffer: Buffer.concat(chunks), filename: a.filename };
  } finally {
    lock.release();
    await client.logout().catch(() => {});
  }
}

// Zugangsdaten prüfen und Eingaben begrenzen. Das Passwort wird nicht protokolliert.
function creds(body) {
  const provider = String(body?.provider || '');
  const email = String(body?.email || '').trim();
  const password = String(body?.password || '');
  if (!PROVIDERS[provider]) throw new ImapError(400, 'Unbekannter Anbieter.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) throw new ImapError(400, 'Die Mailadresse passt nicht.');
  if (!password || password.length > 200) throw new ImapError(400, 'Das App-Passwort fehlt.');
  return { provider, email, password };
}

// Der Dateityp zählt nach Inhalt, nicht nach der Angabe in der Mail
function sniffType(buf) {
  if (buf.subarray(0, 1024).includes('%PDF-')) return 'application/pdf';
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  return null;
}

export function imapRoutes(app, storeAndRead) {
  const json = express.json({ limit: '10kb' });
  const route = (handler) => async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      if (!(err instanceof ImapError)) console.error('IMAP:', err.code || err.name);
      if (!res.headersSent) res.status(err.status || 500).json({ error: err instanceof ImapError ? err.message : 'Der Abruf aus dem Postfach ist fehlgeschlagen.' });
    }
  };

  app.post('/api/mail/imap/search', json, route(async (req, res) => {
    const files = await searchAttachments(creds(req.body), String(req.body?.term || '').slice(0, 100));
    res.json({ files });
  }));

  // Anhang nur anzeigen. Speichert nichts und ruft die KI nicht auf.
  app.post('/api/mail/imap/preview', json, route(async (req, res) => {
    const c = creds(req.body);
    const uid = Number(req.body?.uid);
    const part = String(req.body?.part || '');
    if (!Number.isInteger(uid) || uid < 1 || !/^[\d.]+$/.test(part)) throw new ImapError(400, 'Keine gültige Auswahl');
    const { buffer } = await downloadAttachment(c, uid, part);
    const mimetype = sniffType(buffer);
    if (!mimetype) throw new ImapError(400, 'Die Datei ist kein lesbares PDF, JPG oder PNG.');
    res.set({ 'content-security-policy': "frame-ancestors 'self'", 'content-type': mimetype, 'content-disposition': 'inline', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });
    res.send(buffer);
  }));

  app.post('/api/mail/imap/import', json, route(async (req, res) => {
    const c = creds(req.body);
    const uid = Number(req.body?.uid);
    const part = String(req.body?.part || '');
    if (!Number.isInteger(uid) || uid < 1 || !/^[\d.]+$/.test(part)) throw new ImapError(400, 'Keine gültige Auswahl');
    const { buffer, filename } = await downloadAttachment(c, uid, part);
    const mimetype = sniffType(buffer);
    if (!mimetype) throw new ImapError(400, 'Die Datei ist kein lesbares PDF, JPG oder PNG.');
    await storeAndRead({ buffer, mimetype, originalname: filename || 'Befund' }, res);
    db.prepare('INSERT OR REPLACE INTO main.gmail_imports (message_id, part_id, document_id, person_id) SELECT ?, ?, id, person() FROM documents WHERE fingerprint = ? LIMIT 1')
      .run(`imap-${uid}`, part, fingerprint(buffer));
  }));
}
