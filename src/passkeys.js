// Passkeys: Anmeldung mit Fingerabdruck, Gesicht oder Geräte-PIN. Ergänzt das Passwort, das immer gültig bleibt.
import express from 'express';
import net from 'node:net';
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';
import { db } from './db.js';

const VALID_MS = 5 * 60 * 1000;
const MAX_PENDING = 1000;
const json = express.json({ limit: '20kb' });

// Offene Aufgaben: challenge -> { person, rpID, expires }. person ist null bei der Anmeldung. Jede gilt einmal.
const pending = new Map();
function remember(challenge, data) {
  for (const [k, v] of pending) if (v.expires < Date.now() || pending.size >= MAX_PENDING) pending.delete(k);
  pending.set(challenge, { ...data, expires: Date.now() + VALID_MS });
}
function take(response) {
  try {
    const { challenge } = JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url'));
    const p = pending.get(challenge);
    pending.delete(challenge);
    return p && p.expires > Date.now() ? { ...p, challenge } : null;
  } catch {
    return null;
  }
}

// Ein Passkey gehört zu genau einem Namen (localhost oder die spätere Adresse des Servers). IP-Adressen lassen Browser nicht zu.
function site(req) {
  try {
    const { origin, hostname, protocol } = new URL(req.headers.origin);
    if (hostname === 'localhost' || (protocol === 'https:' && !net.isIP(hostname.replace(/^\[|\]$/g, '')))) return { origin, rpID: hostname };
  } catch { /* ohne gültige Herkunft */ }
  return null;
}
const NO_SITE = 'Passkeys gehen nur, wenn das Portal über https oder über localhost geöffnet ist.';

const list = () => db.prepare('SELECT id, name, rp_id, created_at, last_used_at FROM passkeys ORDER BY id').all();
const log = (field, name) => db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('user', ?, ?, 'manuell', person())").run(name, field);

// Vor der Anmeldung. guard zählt Fehlversuche, startSession legt die Sitzung an (server.js).
export function passkeyLogin(app, { guard, startSession }) {
  // Nur ob es für diese Adresse überhaupt einen Passkey gibt, damit die Anmeldeseite den Knopf zeigt
  app.get('/api/passkey', (req, res) => {
    const host = String(req.headers.host || '').replace(/:\d+$/, '');
    res.json({ available: !!db.prepare('SELECT 1 FROM main.passkeys WHERE rp_id = ? LIMIT 1').get(host) });
  });

  app.post('/api/passkey/options', async (req, res) => {
    const s = site(req);
    if (!s) return res.status(400).json({ error: NO_SITE });
    const options = await generateAuthenticationOptions({ rpID: s.rpID, userVerification: 'required' });
    remember(options.challenge, { person: null, rpID: s.rpID });
    res.json(options);
  });

  app.post('/api/passkey/login', json, async (req, res) => {
    if (guard.blocked(req, res)) return;
    const s = site(req);
    const p = take(req.body);
    // Suche über alle Personen, deshalb main.passkeys
    const key = db.prepare('SELECT k.*, u.username, u.must_change FROM main.passkeys k JOIN users u ON u.person_id = k.person_id WHERE k.credential_id = ?').get(String(req.body?.id || ''));
    let result = null;
    if (s && p && p.person === null && key && key.rp_id === s.rpID && p.rpID === s.rpID) {
      result = await verifyAuthenticationResponse({
        response: req.body, expectedChallenge: p.challenge, expectedOrigin: s.origin, expectedRPID: key.rp_id, requireUserVerification: true,
        credential: { id: key.credential_id, publicKey: new Uint8Array(key.public_key), counter: key.counter, transports: JSON.parse(key.transports) },
      }).catch(() => null);
    }
    if (!result?.verified) {
      guard.failed(req);
      return res.status(401).json({ error: 'Die Anmeldung mit dem Passkey hat nicht geklappt. Bitte nochmal versuchen oder das Passwort benutzen.' });
    }
    // Inzwischen entfernt oder Konto gelöscht: keine Sitzung
    if (!db.prepare('UPDATE main.passkeys SET counter = ?, last_used_at = ? WHERE id = ?').run(result.authenticationInfo.newCounter, Date.now(), key.id).changes) return res.status(401).json({ error: 'Diesen Passkey gibt es nicht mehr.' });
    startSession(res, key);
  });
}

// Nach der Anmeldung: einrichten und entfernen
export function passkeyRoutes(app, confirmPassword) {
  app.get('/api/passkeys', (req, res) => res.json(list()));

  // Nur mit dem Passwort, sonst könnte jemand an einem offenen Gerät einen dauerhaften Zugang anlegen
  app.post('/api/passkeys/options', json, async (req, res) => {
    const s = site(req);
    if (!s) return res.status(400).json({ error: NO_SITE });
    if (!confirmPassword(req, res)) return;
    const { person } = req;
    const known = db.prepare('SELECT credential_id AS id, transports FROM passkeys WHERE rp_id = ?').all(s.rpID).map((k) => ({ id: k.id, transports: JSON.parse(k.transports) }));
    const options = await generateRegistrationOptions({
      rpName: 'Gesundheitsportal', rpID: s.rpID, userName: req.user, userDisplayName: req.user, excludeCredentials: known,
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    remember(options.challenge, { person, rpID: s.rpID });
    res.json(options);
  });

  app.post('/api/passkeys', json, async (req, res) => {
    const s = site(req);
    const p = take(req.body?.response);
    let info = null;
    if (s && p && p.person === req.person && p.rpID === s.rpID) {
      const r = await verifyRegistrationResponse({ response: req.body.response, expectedChallenge: p.challenge, expectedOrigin: s.origin, expectedRPID: s.rpID, requireUserVerification: true }).catch(() => null);
      info = r?.verified ? r.registrationInfo : null;
    }
    if (!info) return res.status(400).json({ error: 'Der Passkey liess sich nicht einrichten. Bitte nochmal versuchen.' });
    const name = String(req.body?.name || '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Passkey';
    const { id, publicKey, counter, transports } = info.credential;
    if (db.prepare('SELECT 1 FROM main.passkeys WHERE credential_id = ?').get(id)) return res.status(409).json({ error: 'Dieser Passkey ist schon eingerichtet.' });
    db.transaction(() => {
      db.prepare('INSERT INTO main.passkeys (credential_id, public_key, counter, transports, rp_id, name, created_at, person_id) VALUES (?, ?, ?, ?, ?, ?, ?, person())')
        .run(id, Buffer.from(publicKey), counter, JSON.stringify(transports || []), s.rpID, name, Date.now());
      log('Passkey eingerichtet', name);
    })();
    res.json(list());
  });

  app.post('/api/passkeys/:id/delete', (req, res) => {
    const key = list().find((k) => String(k.id) === req.params.id);
    if (!key) return res.status(404).json({ error: 'Passkey nicht gefunden' });
    db.transaction(() => {
      db.prepare('DELETE FROM main.passkeys WHERE person_id = person() AND id = ?').run(key.id);
      log('Passkey entfernt', key.name);
    })();
    res.json(list());
  });
}
