// Ersetzt Google in Tests: ein erfundenes Postfach. GOOGLE_STATE = Datei, die Antworten umschaltet, GOOGLE_LOG = Aufrufe.
// Nutzung: node --import ./test/mock-anthropic.mjs --import ./test/mock-google.mjs src/server.js
import fs from 'node:fs';

const real = globalThis.fetch;
const b64 = (s) => Buffer.from(s).toString('base64url');
const SEND = 'https://www.googleapis.com/auth/gmail.send openid https://www.googleapis.com/auth/userinfo.email';
export const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const file = (partId, filename, size = 90_000) => ({ partId, filename, mimeType: 'application/octet-stream', body: { attachmentId: `att-${partId}`, size } });
const mail = (id, day, from, subject, parts) => ({
  id, internalDate: String(Date.parse(`${day}T12:00:00Z`)),
  payload: { mimeType: 'multipart/mixed', filename: '', partId: '', body: { size: 0 }, headers: [{ name: 'From', value: from }, { name: 'Subject', value: subject }], parts },
});
const MAILS = [
  mail('m1', '2020-03-02', '"Labor Muster" <info@labor.example>', 'Ihr Laborbefund', [
    { partId: '0', filename: '', mimeType: 'multipart/related', body: { size: 0 }, parts: [file('0.1', 'logo.png', 4_000), file('0.2', 'Laborbefund März 2020.pdf')] },
    file('1', 'Blutbild Seite 2.jpg', 400_000),
  ]),
  mail('m2', '2019-10-11', 'Praxis Beispiel <praxis@beispiel.example>', 'Unterlagen zu Ihrem Termin', [file('1', 'Dokument.pdf'), file('2', 'Termin.ics')]),
  mail('m3', '2019-05-20', 'Labor Muster <info@labor.example>', 'Laborwerte Mai', [file('1', 'kaputt.pdf')]),
];
const CONTENT = { 'm1/att-0.2': '%PDF-1.4 Testbefund A', 'm1/att-1': Buffer.from([0xff, 0xd8, 0xff, 1]), 'm2/att-1': '%PDF-1.4 Testbefund B', 'm3/att-1': '<html>kein PDF</html>' };

globalThis.fetch = async (url, opts = {}) => {
  const u = new URL(url);
  if (!['oauth2.googleapis.com', 'gmail.googleapis.com'].includes(u.hostname)) return real(url, opts);
  const raw = Buffer.isBuffer(opts.body) ? opts.body.toString() : undefined; // fertige Mail beim Versand
  const body = raw ? { raw } : opts.body ? Object.fromEntries(new URLSearchParams(opts.body)) : undefined;
  fs.appendFileSync(process.env.GOOGLE_LOG, `${JSON.stringify({ path: u.pathname, query: Object.fromEntries(u.searchParams), body })}\n`);
  const state = fs.readFileSync(process.env.GOOGLE_STATE, 'utf8').trim();
  if (u.pathname === '/revoke') return Response.json({});
  if (u.pathname === '/token') {
    if (state === 'expired') return Response.json({ error: 'invalid_grant' }, { status: 400 });
    if (body.client_secret !== 'geheim') return Response.json({ error: 'invalid_client' }, { status: 401 });
    return Response.json({ access_token: 'zugriff', expires_in: state === 'short' ? 0 : 3600, scope: state === 'noscope' ? 'openid' : state === 'send' ? SEND : SCOPE, ...(state === 'send' && { id_token: `x.${b64('{"email":"sender@example.com"}')}.x` }), ...(body.code && { refresh_token: 'dauerhaft' }) });
  }
  if (state === 'noapi') return Response.json({ error: { code: 403, errors: [{ reason: 'accessNotConfigured' }] } }, { status: 403 });
  if (state === 'limit') return Response.json({ error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }, { status: 429 });
  if (u.pathname === '/upload/gmail/v1/users/me/messages/send') {
    if (state === 'timeout') throw new TypeError('fetch failed');
    return Response.json({ id: 'gesendet' });
  }
  const p = u.pathname.replace('/gmail/v1/users/me', '');
  if (p === '/profile') return Response.json({ emailAddress: 'test@example.com' });
  if (p === '/messages') return u.searchParams.get('pageToken') ? Response.json({ messages: [{ id: 'm3' }] }) : Response.json({ messages: [{ id: 'm1' }, { id: 'm2' }, { id: 'weg' }], nextPageToken: 'seite2' });
  const [, id, att] = /^\/messages\/([^/]+)(?:\/attachments\/(.+))?$/.exec(p);
  const found = att ? CONTENT[`${id}/${att}`] && { data: b64(CONTENT[`${id}/${att}`]) } : MAILS.find((m) => m.id === id);
  return found ? Response.json(found) : Response.json({ error: { code: 404 } }, { status: 404 });
};
