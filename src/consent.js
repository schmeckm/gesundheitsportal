// Zustimmung, bevor Gesundheitsdaten an einen KI-Anbieter gehen. Sie gilt für eine Akte und einen Anbieter.
// Geprüft wird auf dem Server unmittelbar vor jedem Aufruf (callClaude in extract.js, askAssistant in assistant.js).
// Wer entscheidet: die Person selbst. Für eine Akte ohne eigenes Konto, etwa die eines Kindes, wer sie führt.
// ai_consents behält alle Entscheidungen, es gilt die neueste je Anbieter.
import express from 'express';
import { db, account } from './db.js';
import { chatChoice } from './ai-costs.js';
import { CLAUDE, PROVIDERS, configured, providerOf } from './providers.js';

// Ändert sich wesentlich, was an wen geht, die Fassung hochsetzen. Bis zur neuen Antwort geht dann nichts hinaus.
export const CONSENT_VERSION = '2027-01-02.2';

const CHAT_DATA = 'Allgemeiner Chat in «Akte fragen»: deine Frage, deine Laborwerte, Durchschnitte aus Apple Health und die Zusammenfassungen von bis zu 20 Arztberichten. Bei Fachassistenten nur die Frage und die von dir ausgewählten Einträge (Labor, Medikamentenliste, Einnahmen, offene Arztfragen oder Monatsmittel zu Ernährung und Fitness mit Anzahl erfasster Tage)';
// Was an wen geht. Bei einem neuen KI-Aufruf hier ergänzen und die Fassung hochsetzen.
export const sentTo = (provider) => (provider === CLAUDE ? [
  'Befunde und Arztberichte, sobald du sie hochlädst oder aus Gmail holst: die ganze Datei, also auch Name, Geburtsdatum und Praxis, wenn sie darauf stehen',
  '«Meine Messungen erklären»: alle Messungen des gewählten Werts',
  '«Empfehlungen erstellen»: deine Diagnosen, der letzte Stand deiner Laborwerte und Durchschnitte aus Apple Health',
  '«Tipps zum Abnehmen»: dein Abnehmziel, die eigene Bandbreite, die Soll-Aufteilung und die Ernährungswerte des letzten Tages',
  `${CHAT_DATA}. Das gilt nur, solange Claude im Chat antwortet`,
] : [CHAT_DATA]);

const external = [CLAUDE, ...PROVIDERS.filter((p) => p.recipient)];
const chatProvider = () => { const { provider } = chatChoice(); return provider ? providerOf(provider) : CLAUDE; };
// Anbieter, an die zurzeit etwas gehen kann. Die lokale KI gehört nicht dazu, dort geht nichts hinaus.
export const activeProviders = () => external.filter((p) => configured(p) && (p === CLAUDE || p === chatProvider()));

const personId = () => db.prepare('SELECT person() AS id').get().id;
const loginOf = (id) => db.prepare('SELECT username FROM users WHERE person_id = ?').get(id)?.username;
export const mayDecide = () => !!account() && (account().id === personId() || !loginOf(personId()));

const latest = (provider) => db.prepare('SELECT version, agreed, at, decided_by FROM ai_consents WHERE provider = ? ORDER BY id DESC LIMIT 1').get(provider.id);
// true, false oder null = noch nicht entschieden oder nur zu einer älteren Fassung
const answer = (provider) => {
  const row = latest(provider);
  return row?.version === CONSENT_VERSION ? !!row.agreed : null;
};
export const hasConsent = (provider) => !provider.recipient || answer(provider) === true;

// Soll die Oberfläche fragen? Nur, wer entscheiden darf, und je Anbieter nur einmal.
export const consentPending = () => mayDecide() && activeProviders().some((p) => answer(p) === null);

export class ConsentError extends Error {}
export function checkConsent(provider) {
  if (hasConsent(provider)) return;
  // 428: Die Oberfläche öffnet daraufhin die Zustimmung (api.js)
  if (mayDecide()) throw Object.assign(new ConsentError(`Ohne deine Zustimmung geht nichts an ${provider.recipient}. Du findest sie im Benutzermenü unter «Datenschutz».`), { status: 428 });
  throw Object.assign(new ConsentError(`Für diese Akte fehlt die Zustimmung, Daten an ${provider.recipient} zu senden. Geben kann sie nur ${loginOf(personId()) || 'die Person'} selbst, im eigenen Konto.`), { status: 403 });
}

function view() {
  const active = activeProviders();
  const nameOf = (id) => db.prepare('SELECT COALESCE(u.username, p.name) AS name FROM persons p LEFT JOIN users u ON u.person_id = p.id WHERE p.id = ?').get(id)?.name || null;
  const person = personId();
  return {
    version: CONSENT_VERSION,
    own: account().id === person,
    name: nameOf(person),
    login: !!loginOf(person),
    can_decide: mayDecide(),
    pending: consentPending(),
    // Auch ein zurzeit nicht benutzter Anbieter bleibt stehen, solange die Zustimmung gilt, damit sie sich zurückziehen lässt
    providers: external.filter((p) => active.includes(p) || answer(p)).map((p) => {
      const row = latest(p);
      return {
        id: p.id, name: p.name, recipient: p.recipient, active: active.includes(p), data: sentTo(p), privacy: p.privacy, privacy_url: p.privacy_url,
        agreed: answer(p), at: answer(p) === null ? null : row.at, by: row && row.decided_by !== person ? nameOf(row.decided_by) : null,
      };
    }),
  };
}

export function consentRoutes(app) {
  app.get('/api/ai-consent', (req, res) => res.json(view()));
  // version: Fassung, die auf dem Bildschirm stand
  app.post('/api/ai-consent', express.json({ limit: '1kb' }), (req, res) => {
    const { provider: id, agreed, version } = req.body || {};
    const provider = external.find((p) => p.id === id);
    if (!provider || typeof agreed !== 'boolean') return res.status(400).json({ error: 'Ungültige Anfrage' });
    if (!mayDecide()) return res.status(403).json({ error: 'Darüber entscheidet nur die Person selbst, in ihrem eigenen Konto.' });
    if (agreed && version !== CONSENT_VERSION) return res.status(409).json({ error: 'Der Text wurde inzwischen geändert. Bitte die Seite neu laden und noch einmal lesen.' });
    if (agreed && !activeProviders().includes(provider)) return res.status(409).json({ error: 'Dieser Anbieter wird zurzeit nicht benutzt.' });
    const before = answer(provider);
    if (before !== agreed) {
      db.transaction(() => {
        db.prepare('INSERT INTO main.ai_consents (provider, version, agreed, at, decided_by, person_id) VALUES (?, ?, ?, ?, ?, person())').run(provider.id, CONSENT_VERSION, agreed ? 1 : 0, Date.now(), account().id);
        db.prepare("INSERT INTO main.audit_log (entity, parameter, field, new_value, source, person_id) VALUES ('consent', ?, ?, ?, 'manuell', person())")
          .run(`KI-Zustimmung für ${provider.recipient}`, agreed ? 'zugestimmt' : before ? 'zurückgezogen' : 'abgelehnt', `Fassung ${CONSENT_VERSION}`);
      })();
    }
    res.json(view());
  });
}
