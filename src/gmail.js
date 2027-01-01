// Gmail: Befunde importieren (nur lesen) und Berichte an Praxen senden (practices.js). Beides braucht eine eigene Erlaubnis. Zugangsdaten verschlüsselt in der Datenbank.
import express from 'express';
import crypto from 'node:crypto';
import { db, OWNER, account, asPerson } from './db.js';
import { encrypt, decrypt, fingerprint } from './crypto.js';

const READ = 'https://www.googleapis.com/auth/gmail.readonly';
const SEND = 'https://www.googleapis.com/auth/gmail.send'; // nur senden, kein Blick ins Postfach
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const SEND_URL = 'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const MAX_BYTES = 25 * 1024 * 1024;
const MIN_IMAGE_BYTES = 30 * 1024; // kleinere Bilder sind Logos und Signaturen
// Ein Mailabruf kostet 60 Einheiten, Google erlaubt 6000 pro Minute
const PAGE_SIZE = 40;

export class GmailError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Das Postfach gehört immer zum angemeldeten Konto, auch wenn gerade die Akte einer anderen Person offen ist.
// So sieht niemand fremde Mails, und ein Befund aus dem eigenen Postfach lässt sich in der Akte des Kindes ablegen.
const mine = (fn) => asPerson(account().id, fn);

// ---- Zugangsdaten des angemeldeten Kontos: { client_id, client_secret, refresh_token, email, expired, scopes } ----
function load() {
  const row = mine(() => db.prepare('SELECT data FROM gmail_account').get());
  if (!row) return {};
  try {
    return JSON.parse(decrypt(row.data).toString('utf8'));
  } catch {
    return {}; // APP_ENCRYPTION_KEY wurde geändert: neu einrichten
  }
}
function save(data) {
  mine(() => db.prepare('INSERT INTO main.gmail_account (data, person_id) VALUES (?, person()) ON CONFLICT(person_id) DO UPDATE SET data = excluded.data')
    .run(encrypt(Buffer.from(JSON.stringify(data)))));
}
// Verbindungen aus der Zeit vor dem Versand haben keine scopes und durften nur lesen
const allowed = (acc, scope) => !!acc.refresh_token && (acc.scopes || [READ]).includes(scope);
// Für den Datenschutzhinweis: was das Postfach dieses Kontos zurzeit erlaubt
export const gmailAccess = () => { const acc = load(); return { read: allowed(acc, READ), send: allowed(acc, SEND) }; };
const log = (field) => mine(() => db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('gmail', 'Gmail', ?, 'manuell', person())").run(field));

// user ist ab hier die Kennung des angemeldeten Kontos. Zugriffstoken gelten rund eine Stunde und bleiben nur im Arbeitsspeicher
const access = new Map();
// Laufende Anmeldungen: state -> { user, verifier, redirect, expires }
const pending = new Map();

async function google(url, opts = {}, timeout = 60_000) {
  try {
    const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeout) });
    return { ok: res.ok, status: res.status, body: await res.json().catch(() => ({})) };
  } catch {
    throw new GmailError(502, 'Google ist gerade nicht erreichbar. Bitte später nochmal versuchen.');
  }
}

const form = (params) => ({ method: 'POST', body: new URLSearchParams(params) });

async function accessToken(user, scope = READ) {
  const acc = load();
  if (!allowed(acc, scope)) throw new GmailError(409, scope === SEND ? 'Der Versand über Gmail ist nicht eingerichtet.' : 'Gmail ist nicht verbunden.');
  const cached = access.get(user);
  if (cached && cached.expires > Date.now()) return cached.token;
  const r = await google(TOKEN_URL, form({
    client_id: acc.client_id, client_secret: acc.client_secret, refresh_token: acc.refresh_token, grant_type: 'refresh_token',
  }));
  if (!r.ok) {
    if (r.body.error === 'invalid_grant') {
      save({ ...acc, refresh_token: undefined, expired: true });
      throw new GmailError(409, 'Die Anmeldung bei Google ist abgelaufen oder wurde entzogen. Bitte neu verbinden.');
    }
    throw tokenError(r);
  }
  return remember(user, r.body);
}

function remember(user, body) {
  access.set(user, { token: body.access_token, expires: Date.now() + (body.expires_in - 60) * 1000 });
  return body.access_token;
}

function tokenError(r) {
  if (['invalid_client', 'unauthorized_client'].includes(r.body.error)) {
    return new GmailError(400, 'Google kennt Client-ID oder Clientschlüssel nicht. Bitte die Zugangsdaten prüfen.');
  }
  return new GmailError(502, `Google hat die Anmeldung abgelehnt (${r.body.error || r.status}).`);
}

async function gmail(user, path, params = {}) {
  const url = `${API}${path}?${new URLSearchParams(params)}`;
  const r = await google(url, { headers: { authorization: `Bearer ${await accessToken(user)}` } });
  if (r.ok) return r.body;
  throw apiError(user, r);
}

function apiError(user, r) {
  const reason = r.body.error?.errors?.[0]?.reason || r.body.error?.status;
  if (r.status === 401) {
    access.delete(user);
    return new GmailError(409, 'Google hat den Zugriff abgelehnt. Bitte nochmal versuchen oder neu verbinden.');
  }
  if (r.status === 429 || /rateLimitExceeded/i.test(reason)) return new GmailError(429, 'Zu viele Abfragen bei Google. Bitte eine Minute warten.');
  if (reason === 'accessNotConfigured') return new GmailError(409, 'Die Gmail-API ist in deinem Google-Projekt noch nicht aktiviert (Anleitung, Schritt 1). Nach dem Aktivieren kann es ein paar Minuten dauern.');
  if (r.status === 404) return new GmailError(404, 'Diese Mail gibt es in Gmail nicht mehr.');
  return new GmailError(502, `Gmail meldet einen Fehler (${reason || r.status}).`);
}

// Eine fertige Mail verschicken. err.unclear = Google hat nicht eindeutig geantwortet, die Mail kann trotzdem raus sein.
export async function sendMail(user, message) {
  const authorization = `Bearer ${await accessToken(user, SEND)}`;
  const r = await google(SEND_URL, { method: 'POST', headers: { authorization, 'content-type': 'message/rfc822' }, body: message }, 180_000).catch(() => ({ status: 504 }));
  if (r.ok) return;
  if (r.status < 500) throw apiError(user, r);
  throw Object.assign(new GmailError(502, 'Google hat den Versand nicht bestätigt. Die E-Mail kann trotzdem angekommen sein. Bitte zuerst in Gmail unter «Gesendet» nachsehen, bevor du es nochmal versuchst.'), { unclear: true });
}

// Versand ohne Sitzung, zum Beispiel für den Code beim Passwort vergessen. Nutzt das Postfach des ersten Kontos.
function loadOwnerMail() {
  const row = db.prepare('SELECT data FROM main.gmail_account WHERE person_id = ?').get(OWNER);
  if (!row) return {};
  try {
    return JSON.parse(decrypt(row.data).toString('utf8'));
  } catch {
    return {};
  }
}
export const portalCanSend = () => allowed(loadOwnerMail(), SEND);

const encodeHeader = (s) => {
  const parts = [''];
  for (const c of s) {
    if (Buffer.byteLength(parts.at(-1) + c) > 42) parts.push('');
    parts[parts.length - 1] += c;
  }
  return parts.map((p) => `=?UTF-8?B?${Buffer.from(p).toString('base64')}?=`).join('\r\n ');
};

async function ownerSendToken() {
  const acc = loadOwnerMail();
  if (!allowed(acc, SEND)) throw new GmailError(409, 'Der Versand über Gmail ist nicht eingerichtet.');
  const cached = access.get('portal');
  if (cached && cached.expires > Date.now()) return cached.token;
  const r = await google(TOKEN_URL, form({
    client_id: acc.client_id, client_secret: acc.client_secret, refresh_token: acc.refresh_token, grant_type: 'refresh_token',
  }));
  if (!r.ok) {
    if (r.body.error === 'invalid_grant') {
      db.prepare('UPDATE main.gmail_account SET data = ? WHERE person_id = ?')
        .run(encrypt(Buffer.from(JSON.stringify({ ...acc, refresh_token: undefined, expired: true }))), OWNER);
      throw new GmailError(409, 'Die Anmeldung bei Google ist abgelaufen oder wurde entzogen. Bitte neu verbinden.');
    }
    throw tokenError(r);
  }
  return remember('portal', r.body);
}

export async function sendPortalMail({ to, subject, text }) {
  const message = Buffer.from([
    `To: <${to}>`, `Subject: ${encodeHeader(subject)}`, 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '',
    Buffer.from(String(text).replace(/\r?\n/g, '\r\n')).toString('base64').replace(/.{76}/g, '$&\r\n'), '',
  ].join('\r\n'));
  const authorization = `Bearer ${await ownerSendToken()}`;
  const r = await google(SEND_URL, { method: 'POST', headers: { authorization, 'content-type': 'message/rfc822' }, body: message }, 180_000).catch(() => ({ status: 504 }));
  if (r.ok) return;
  if (r.status < 500) throw apiError('portal', r);
  throw new GmailError(502, 'Google hat den Versand nicht bestätigt.');
}

// Adresse aus der Anmeldung. Kommt direkt von Google über https, deshalb ohne Prüfung der Unterschrift.
function emailOf(idToken) {
  try { return JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url')).email; } catch { return undefined; }
}

// ---- Suche ----
// Google sucht in Betreff, Absender und Mailtext. Zurück kommen nur Absender, Betreff, Datum und Anhänge, nicht der Text.
const WORDS = [
  'labor', 'laborbefund', 'laborbefunde', 'laborbericht', 'laborwerte', 'laborergebnis', 'laborergebnisse', 'laborauswertung',
  'befund', 'befunde', 'befundbericht', 'blutbild', 'blutwerte', 'bluttest', 'blutuntersuchung', 'blutentnahme', 'blutanalyse',
  'arztbrief', 'arztbericht', 'entlassungsbericht', 'austrittsbericht', 'spitalbericht', 'klinikbericht',
  'radiologie', 'pathologie', 'histologie', 'zytologie', 'impfausweis', 'knochen', 'orthopädie', 'orthopaedie',
  '"lab results"', '"lab report"', '"blood test"', '"discharge summary"',
];
const LIKELY = /labor|befund|blut|\blab\b|blood|h(ä|ae)matolog|arztbrief|arztbericht|entlassung|austritt|spital|klinik|radiolog|patholog|histolog|zytolog|impf|r(ö|oe)ntgen|\bmrt\b|sonogra|ultraschall|hospital|discharge|knochen|orthop/i;

export function buildQuery(term) {
  const own = String(term || '').replace(/[(){}]/g, ' ').trim().slice(0, 200);
  return `has:attachment {filename:pdf filename:jpg filename:jpeg filename:png} ${own ? `(${own})` : `{${WORDS.join(' ')}}`}`;
}

export const looksLikeReport = (filename, subject, from) => LIKELY.test(`${filename} ${subject} ${from}`);

// Nur diese Felder kommen von Google zurück. Der Text der Mails ist nicht dabei.
const PART = 'partId,filename,mimeType,body(attachmentId,size)';
const nested = (depth) => (depth ? `${PART},parts(${nested(depth - 1)})` : PART);
const FIELDS = `id,internalDate,payload(headers,${nested(5)})`;

const kind = (p) => {
  const m = /\.(pdf|jpe?g|png)$/i.exec(p.filename || '');
  return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : null;
};

export function attachmentsOf(message) {
  const out = [];
  const walk = (p) => {
    if (!p) return;
    const type = kind(p);
    const size = p.body?.size || 0;
    if (type && p.body?.attachmentId && size <= MAX_BYTES && (type === 'pdf' || size >= MIN_IMAGE_BYTES)) {
      out.push({ part_id: p.partId, filename: p.filename, size, attachment_id: p.body.attachmentId });
    }
    (p.parts || []).forEach(walk);
  };
  walk(message.payload);
  return out;
}

async function search(user, term, page) {
  const list = await gmail(user, '/messages', { q: buildQuery(term), maxResults: PAGE_SIZE, ...(page && { pageToken: page }) });
  const ids = (list.messages || []).map((m) => m.id);
  const messages = [];
  for (let i = 0; i < ids.length; i += 8) {
    // Zwischen Suche und Abruf gelöschte Mails überspringen
    const part = await Promise.all(ids.slice(i, i + 8).map((id) => gmail(user, `/messages/${id}`, { format: 'full', fields: FIELDS })
      .catch((e) => { if (e.status === 404) return null; throw e; })));
    messages.push(...part.filter(Boolean));
  }
  const imported = db.prepare("SELECT d.status FROM gmail_imports g JOIN documents d ON d.id = g.document_id WHERE g.message_id = ? AND g.part_id = ? AND d.status != 'error'");
  const files = messages.flatMap((m) => {
    const head = (name) => m.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value || '';
    const [subject, from] = [head('subject'), head('from')];
    return attachmentsOf(m).map(({ attachment_id, ...a }) => ({
      ...a,
      message_id: m.id,
      date: new Date(Number(m.internalDate)).toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' }),
      subject,
      from: from.replace(/\s*<[^>]*>$/, '').replace(/^"|"$/g, '') || from,
      likely: looksLikeReport(a.filename, subject, from),
      imported: !!imported.get(m.id, a.part_id),
    }));
  });
  // Wahrscheinliche Befunde zuerst, innerhalb der Gruppe bleibt die Reihenfolge der Mails
  files.sort((a, b) => Number(b.likely) - Number(a.likely));
  return { files, next: list.nextPageToken || null };
}

// Der Dateityp zählt nach Inhalt, nicht nach der Angabe in der Mail
export function sniff(buf) {
  if (buf.subarray(0, 1024).includes('%PDF-')) return 'application/pdf';
  if (buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'image/png';
  return null;
}

async function download(user, messageId, partId) {
  const message = await gmail(user, `/messages/${messageId}`, { format: 'full', fields: FIELDS });
  const a = attachmentsOf(message).find((x) => x.part_id === partId);
  if (!a) throw new GmailError(404, 'Diesen Anhang gibt es nicht mehr.');
  const { data } = await gmail(user, `/messages/${messageId}/attachments/${a.attachment_id}`);
  const buffer = Buffer.from(data || '', 'base64url');
  const mimetype = sniff(buffer);
  if (!mimetype) throw new GmailError(400, 'Die Datei ist kein lesbares PDF, JPG oder PNG.');
  return { buffer, mimetype, originalname: a.filename };
}

// ---- Schnittstellen. storeAndRead legt die Datei ab und liest sie aus, wie beim Hochladen. ----
export function gmailRoutes(app, storeAndRead) {
  const json = express.json({ limit: '10kb' });
  const route = (handler) => async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      if (!(err instanceof GmailError)) console.error('Gmail:', err.code || err.name);
      if (!res.headersSent) res.status(err.status || 500).json({ error: err instanceof GmailError ? err.message : 'Der Import aus Gmail ist fehlgeschlagen.' });
    }
  };

  app.get('/api/gmail', (req, res) => {
    const acc = load();
    res.json({ configured: !!acc.client_id, connected: allowed(acc, READ), send: allowed(acc, SEND), email: acc.refresh_token ? acc.email : null, expired: !!acc.expired });
  });

  app.put('/api/gmail/client', json, (req, res) => {
    const id = String(req.body?.client_id || '').trim();
    const secret = String(req.body?.client_secret || '').trim();
    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) return res.status(400).json({ error: 'Die Client-ID endet auf .apps.googleusercontent.com.' });
    if (!secret || secret.length > 200) return res.status(400).json({ error: 'Der Clientschlüssel fehlt.' });
    if (load().refresh_token) return res.status(409).json({ error: 'Bitte zuerst die bestehende Verbindung trennen.' });
    save({ client_id: id, client_secret: secret });
    res.json({ ok: true });
  });

  app.delete('/api/gmail/client', (req, res) => {
    if (load().refresh_token) return res.status(409).json({ error: 'Bitte zuerst die Verbindung trennen.' });
    mine(() => db.prepare('DELETE FROM main.gmail_account WHERE person_id = person()').run());
    res.json({ ok: true });
  });

  // Anmeldung beginnen: liefert die Adresse der Google-Seite. { send: true } fragt nach dem Senden statt nach dem Lesen.
  // Eine schon erteilte Erlaubnis wird mit angefragt, sonst ginge sie verloren.
  app.post('/api/gmail/login', json, (req, res) => {
    const acc = load();
    if (!acc.client_id) return res.status(409).json({ error: 'Zuerst die Zugangsdaten eintragen.' });
    let origin;
    try { origin = new URL(req.headers.origin); } catch { return res.status(400).json({ error: 'Adresse des Portals nicht erkannt.' }); }
    if (origin.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(origin.hostname)) {
      return res.status(400).json({ error: 'Google erlaubt die Anmeldung nur, wenn das Portal über https oder über localhost geöffnet ist.' });
    }
    for (const [k, v] of pending) if (v.expires < Date.now()) pending.delete(k);
    const send = req.body?.send === true;
    const scopes = [READ, SEND].filter((s) => s === (send ? SEND : READ) || allowed(acc, s));
    // Der Vorsatz sagt der Oberfläche nach der Rückkehr, welches Fenster offen war
    const state = (send ? 'send.' : '') + crypto.randomBytes(32).toString('base64url');
    const verifier = crypto.randomBytes(32).toString('base64url');
    const redirect = `${origin.origin}/gmail`;
    pending.set(state, { user: req.account, send, verifier, redirect, expires: Date.now() + 15 * 60 * 1000 });
    res.json({
      url: `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
        client_id: acc.client_id, redirect_uri: redirect, response_type: 'code', scope: [...scopes, ...(send ? ['openid', 'email'] : [])].join(' '), state,
        access_type: 'offline', prompt: 'consent',
        code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
      })}`,
    });
  });

  // Anmeldung abschliessen. Die Oberfläche reicht den Code weiter, damit die Sitzung geprüft ist.
  app.post('/api/gmail/connect', json, route(async (req, res) => {
    const p = pending.get(String(req.body?.state || ''));
    pending.delete(String(req.body?.state || ''));
    if (!p || p.user !== req.account || p.expires < Date.now()) throw new GmailError(400, 'Diese Anmeldung ist abgelaufen. Bitte nochmal versuchen.');
    const acc = load();
    const r = await google(TOKEN_URL, form({
      client_id: acc.client_id || '', client_secret: acc.client_secret || '', code: String(req.body?.code || ''),
      code_verifier: p.verifier, grant_type: 'authorization_code', redirect_uri: p.redirect,
    }));
    if (!r.ok) throw tokenError(r);
    const granted = String(r.body.scope || '').split(' ');
    if (!granted.includes(p.send ? SEND : READ) || !r.body.refresh_token) {
      throw new GmailError(400, `Google hat ${p.send ? 'das Senden über' : 'keinen Lesezugriff auf'} Gmail ${p.send ? 'nicht erlaubt' : 'erteilt'}. Bitte nochmal verbinden und den Haken bei Gmail setzen.`);
    }
    // Erst speichern, dann die Adresse abfragen: Ist die Gmail-API noch nicht aktiv, bleibt die Verbindung bestehen
    remember(req.account, r.body);
    const next = { client_id: acc.client_id, client_secret: acc.client_secret, refresh_token: r.body.refresh_token, scopes: [READ, SEND].filter((s) => granted.includes(s)), email: emailOf(r.body.id_token) };
    save(next);
    log('verbunden');
    if (!next.email && allowed(next, READ)) { // nur mit Senderecht gibt Google das Profil nicht heraus
      const profile = await gmail(req.account, '/profile', { fields: 'emailAddress' });
      save({ ...next, email: profile.emailAddress });
    }
    res.json({ ok: true });
  }));

  app.post('/api/gmail/disconnect', json, route(async (req, res) => {
    const acc = load();
    access.delete(req.account);
    if (!acc.refresh_token) return res.json({ ok: true, revoked: true });
    save({ client_id: acc.client_id, client_secret: acc.client_secret });
    log('getrennt');
    const r = await google(REVOKE_URL, form({ token: acc.refresh_token })).catch(() => ({ ok: false }));
    // invalid_token: war bei Google schon entzogen
    res.json({ ok: true, revoked: r.ok || r.body?.error === 'invalid_token' });
  }));

  app.post('/api/gmail/search', json, route(async (req, res) => {
    res.json(await search(req.account, req.body?.term, String(req.body?.page || '')));
  }));

  // Anhang nur anzeigen. Speichert nichts und ruft die KI nicht auf.
  app.post('/api/gmail/preview', json, route(async (req, res) => {
    const messageId = String(req.body?.message_id || '');
    const partId = String(req.body?.part_id || '');
    if (!/^[\w-]+$/.test(messageId) || !/^[\d.]*$/.test(partId)) throw new GmailError(400, 'Keine gültige Auswahl');
    const file = await download(req.account, messageId, partId);
    res.set({ 'content-security-policy': "frame-ancestors 'self'", 'content-type': file.mimetype, 'content-disposition': 'inline', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' });
    res.send(file.buffer);
  }));

  // Ein Anhang pro Aufruf. Kostet wie das Hochladen einen Aufruf der Anthropic-API.
  app.post('/api/gmail/import', json, route(async (req, res) => {
    const messageId = String(req.body?.message_id || '');
    const partId = String(req.body?.part_id || '');
    if (!/^[\w-]+$/.test(messageId) || !/^[\d.]*$/.test(partId)) throw new GmailError(400, 'Keine gültige Auswahl');
    const file = await download(req.account, messageId, partId);
    await storeAndRead(file, res);
    db.prepare('INSERT OR REPLACE INTO main.gmail_imports (message_id, part_id, document_id, person_id) SELECT ?, ?, id, person() FROM documents WHERE fingerprint = ? LIMIT 1')
      .run(messageId, partId, fingerprint(file.buffer));
  }));
}
