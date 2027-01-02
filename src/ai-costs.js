// KI-Kosten: Verbrauch je KI-Aufruf, geschätzte Kosten, Grenze pro Monat und Tageslimit je Konto. Dazu das gewählte KI-Modell.
// Gespeichert werden nur Zeitpunkt, Zweck, Modell, Tokenzahlen und das Konto, das den Aufruf ausgelöst hat, keine Inhalte.
import express from 'express';
import { db, account } from './db.js';
import { PROVIDERS } from './providers.js';

// US-Dollar je Million Tokens: Eingabe, Ausgabe, Cache schreiben (5 Minuten), Cache lesen.
// Quelle: https://platform.claude.com/docs/en/about-claude/pricing
export const PRICES_AS_OF = '2027-01-01';
const PRICES = {
  'claude-fable-5-2': [8, 40, 10, 0.2],
  'claude-fable-5-1': [10, 50, 12.5, 0.25],
  'claude-fable-5': [10, 50, 12.5, 1],
  'claude-opus-5-6': [4, 20, 5, 0.2],
  'claude-opus-5-5': [4, 20, 5, 0.2],
  'claude-opus-5': [5, 25, 6.25, 0.5],
  'claude-opus-4-8': [5, 25, 6.25, 0.5],
  'claude-opus-4-7': [5, 25, 6.25, 0.5],
  'claude-opus-4-6': [5, 25, 6.25, 0.5],
  'claude-opus-4-5': [5, 25, 6.25, 0.5],
  'claude-sonnet-5-6': [2, 10, 2.5, 0.1],
  'claude-sonnet-5-5': [2, 10, 2.5, 0.1],
  'claude-sonnet-5': [2, 10, 2.5, 0.2],
  'claude-sonnet-4-6': [3, 15, 3.75, 0.3],
  'claude-sonnet-4-5': [3, 15, 3.75, 0.3],
  'claude-haiku-5-5': [0.1, 0.5, 0.125, 0.01],
  'claude-haiku-4-5': [1, 5, 1.25, 0.1],
  // Andere Anbieter für Akte fragen, Quellen in providers.js
  ...Object.fromEntries(PROVIDERS.flatMap((p) => p.models || []).map((m) => [m.id, m.prices])),
};
const HAIKU_LONG = [0.5, 2.5, 0.625, 0.05]; // Haiku 5.5 bei mehr als 100'000 Eingabe-Tokens
const OPENAI_LONG = [2, 1.5, 2, 2]; // OpenAI bei mehr als 272'000 Eingabe-Tokens, Faktor für die ganze Anfrage
// Unbekanntes Modell: mit dem höchsten Claude-Preis rechnen, damit die Grenze eher zu früh als zu spät greift
const FALLBACK = PRICES['claude-fable-5'];

// Zur Auswahl in den Einstellungen. Jedes Modell braucht einen Preis oben.
// Quelle: https://platform.claude.com/docs/en/about-claude/models/overview
// keeps: Anthropic verlangt für das Modell, Anfragen und Antworten 30 Tage aufzubewahren (Covered Models),
// https://platform.claude.com/docs/en/manage-claude/api-and-data-retention
const DEFAULT_MODEL = 'claude-sonnet-5-6';
export const MODELS = [
  { id: 'claude-haiku-5-5', name: 'Haiku 5.5', text: 'Am günstigsten und schnell, für einfache Aufgaben' },
  { id: DEFAULT_MODEL, name: 'Sonnet 5.6', text: 'Ausgewogen zwischen Tempo und Können' },
  { id: 'claude-opus-5-6', name: 'Opus 5.6', text: 'Für anspruchsvolle Aufgaben', keeps: true },
  { id: 'claude-fable-5-2', name: 'Fable 5.2', text: 'Für besonders schwierige Aufgaben, am teuersten', keeps: true },
];

// Gewählt in den Einstellungen, sonst der Eintrag aus der .env, sonst das Standardmodell
const envModel = () => process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;
export const currentModel = () => db.prepare('SELECT model FROM ai_settings WHERE id = 1').get().model || envModel();

// Höchstlänge der KI-Antwort. Leer = 16000. Das Nachdenken zählt mit, abgerechnet wird nur der Verbrauch.
export const TOKEN_CHOICES = [16000, 32000, 64000, 128000];
const DEFAULT_TOKENS = 16000;
// Lange Befunde brauchen oft mehr als die Voreinstellung. Die Erkennung startet deshalb mindestens hier.
export const BEFUND_MIN_TOKENS = 64000;
export const nextTokenChoice = (n) => TOKEN_CHOICES.find((x) => x > n);
export const currentMaxTokens = () => {
  const n = db.prepare('SELECT max_tokens FROM ai_settings WHERE id = 1').get()?.max_tokens;
  return TOKEN_CHOICES.includes(n) ? n : DEFAULT_TOKENS;
};

// Die API kennt das Modell nicht (404) oder der Zugang erfüllt dessen Aufbewahrung nicht (400)
export const modelMissing = (status, text) =>
  (status === 404 && text.includes('not_found_error')) || (status === 400 && text.includes('must have data retention enabled'));

// Anbieter und Modell für Akte fragen, leer = Claude mit dem Modell von oben
export const chatChoice = () => db.prepare('SELECT chat_provider AS provider, chat_model AS model FROM ai_settings WHERE id = 1').get();
export const saveChatChoice = (provider, model) => db.prepare('UPDATE ai_settings SET chat_provider = ?, chat_model = ? WHERE id = 1').run(provider, model);

// Kosten eines Beispiel-Aufrufs, null bei unbekanntem Preis
export function exampleCost(id) {
  const { cost, known } = costOf(id, { input_tokens: 10_000, output_tokens: 2_000 });
  return known ? cost : null;
}

// Ein Modell aus der .env, das nicht zur Auswahl gehört, steht zusätzlich in der Liste
function modelChoice() {
  const current = currentModel();
  const list = [...MODELS];
  for (const id of new Set([envModel(), current])) if (!list.some((m) => m.id === id)) list.push({ id, name: id, text: 'Bisher eingestelltes Modell' });
  return {
    current,
    prices_as_of: PRICES_AS_OF,
    models: list.map((m) => ({ ...m, example: exampleCost(m.id) })),
    max_tokens: currentMaxTokens(),
    token_choices: TOKEN_CHOICES,
  };
}

// Kosten eines Aufrufs in US-Dollar aus dem Feld usage der Antwort
export function costOf(model, usage) {
  if (String(model).startsWith('ollama/')) return { cost: 0, known: true }; // läuft auf dem eigenen Rechner
  const id = String(model).replace(/-\d{8}$/, '');
  const input = usage.input_tokens || 0;
  const output = usage.output_tokens || 0; // das Nachdenken des Modells ist darin enthalten
  const write = usage.cache_creation_input_tokens || 0;
  const read = usage.cache_read_input_tokens || 0;
  const known = Object.hasOwn(PRICES, id);
  let price = known ? PRICES[id] : FALLBACK;
  if (id === 'claude-haiku-5-5' && input + write + read > 100_000) price = HAIKU_LONG;
  if (id.startsWith('gpt-') && input + write + read > 272_000) price = price.map((p, i) => p * OPENAI_LONG[i]);
  const sum = (input * price[0] + output * price[1] + write * price[2] + read * price[3]) / 1e6;
  return { cost: usage.inference_geo === 'us' ? sum * 1.1 : sum, known };
}

const dayOf = (date) => date.toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' });
const monthOf = (date) => dayOf(date).slice(0, 7);
const limitOf = () => db.prepare('SELECT limit_usd FROM ai_settings WHERE id = 1').get().limit_usd;
const spentIn = (month) => db.prepare('SELECT COALESCE(SUM(cost_usd), 0) AS n FROM ai_usage WHERE month = ?').get(month).n;

export class AiLimitError extends Error {
  status = 429;
}

// ---- Tageslimit je Konto ----
// Berichte zählen einzeln, alles andere (Akte fragen, Erklärungen, Empfehlungen) zusammen als Fragen.
// Die lokale KI kostet nichts und zählt nicht.
const kindOf = (purpose) => (purpose === 'befund' ? 'reports' : String(purpose).endsWith('-retry') ? null : 'questions');
const KIND_NAME = { reports: ['Bericht', 'Berichte'], questions: ['Frage', 'Fragen'] };
const dailyLimits = () => db.prepare('SELECT daily_reports AS reports, daily_questions AS questions FROM ai_settings WHERE id = 1').get();

// Heute verbraucht, je Konto: Map id -> { reports, questions }
function usedToday() {
  const now = new Date();
  const today = dayOf(now);
  const used = new Map();
  // Ein Schweizer Tag dauert höchstens 25 Stunden, genau trennt danach dayOf
  for (const r of db.prepare("SELECT account_id AS id, at, purpose FROM ai_usage WHERE at >= ? AND account_id IS NOT NULL AND model NOT LIKE 'ollama/%'").all(new Date(now - 25 * 3600_000).toISOString())) {
    if (dayOf(new Date(r.at)) !== today) continue;
    const kind = kindOf(r.purpose);
    if (!kind) continue;
    if (!used.has(r.id)) used.set(r.id, { reports: 0, questions: 0 });
    used.get(r.id)[kind]++;
  }
  return used;
}
const usedBy = (id) => usedToday().get(id) || { reports: 0, questions: 0 };

// Laufende Aufrufe zählen schon mit, sonst rutschen viele gleichzeitige durch
const running = new Map();

// Vor jedem Aufruf, der etwas kostet: prüft Monatsgrenze und Tageslimit und belegt einen Platz.
// Die Rückgabe gibt den Platz wieder frei, immer in finally aufrufen. Ein gescheiterter Aufruf zählt so nicht.
export function reserveCall(purpose) {
  checkLimit();
  const user = account();
  if (!user) return () => {};
  const kind = kindOf(purpose);
  const key = `${user.id} ${kind}`;
  const limit = dailyLimits()[kind];
  if (limit != null && usedBy(user.id)[kind] + (running.get(key) || 0) >= limit) {
    throw new AiLimitError(`Dein Tageslimit für die KI ist erreicht (${limit} ${KIND_NAME[kind][limit === 1 ? 0 : 1]}). Weiter geht es morgen oder sobald ${user.admin
      ? 'du das Limit im Benutzermenü unter «KI-Kosten» änderst'
      : 'jemand mit Admin-Rechten das Limit ändert'}.`);
  }
  running.set(key, (running.get(key) || 0) + 1);
  return () => {
    const left = running.get(key) - 1;
    if (left) running.set(key, left);
    else running.delete(key);
  };
}

// Berichte desselben Kontos nacheinander lesen. Wer viele auf einmal schickt, wartet statt abgelehnt zu werden.
const queues = new Map();
export function oneByOne(job) {
  const id = account()?.id;
  const turn = (queues.get(id) || Promise.resolve()).then(job);
  const end = turn.catch(() => {}).then(() => { if (queues.get(id) === end) queues.delete(id); });
  queues.set(id, end);
  return turn;
}

// Ist die Monatsgrenze erreicht, geht nichts mehr an die API.
export function checkLimit() {
  const month = monthOf(new Date());
  const limit = limitOf();
  if (limit == null || spentIn(month) < limit) return;
  const [y, m] = month.split('-').map(Number);
  const next = new Date(Date.UTC(y, m, 1)).toLocaleDateString('de-CH', { timeZone: 'UTC', day: 'numeric', month: 'long' });
  throw new AiLimitError(`Die Monatsgrenze für die KI ist erreicht. Weiter geht es ab ${next} oder sobald ${account()?.admin
    ? 'du die Grenze im Benutzermenü unter «KI-Kosten» änderst'
    : 'jemand mit Admin-Rechten die Grenze ändert'}.`);
}

// Nach jeder Antwort, auch wenn sie unbrauchbar ist: abgerechnet wird sie trotzdem.
// Ein Fehler beim Zählen darf die schon bezahlte Antwort nicht verlieren.
export function recordUsage(purpose, model, usage, { daily = true } = {}) {
  if (!usage) return;
  try {
    const now = new Date();
    const { cost, known } = costOf(model, usage);
    db.prepare(`INSERT INTO ai_usage (at, month, purpose, model, input_tokens, output_tokens, cache_write_tokens, cache_read_tokens, cost_usd, known_price, account_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(now.toISOString(), monthOf(now), daily ? purpose : `${purpose}-retry`, String(model), usage.input_tokens || 0, usage.output_tokens || 0,
        usage.cache_creation_input_tokens || 0, usage.cache_read_input_tokens || 0, cost, known ? 1 : 0, account()?.id ?? null);
  } catch (err) {
    console.error('KI-Verbrauch nicht gezählt:', err.code || err.message);
  }
}

function overview() {
  const month = monthOf(new Date());
  return {
    month,
    spent: spentIn(month),
    limit: limitOf(),
    daily: dailyLimits(),
    since: db.prepare('SELECT since FROM ai_settings WHERE id = 1').get().since,
    prices_as_of: PRICES_AS_OF,
    unknown: db.prepare('SELECT DISTINCT model FROM ai_usage WHERE month = ? AND known_price = 0').all(month).map((r) => r.model),
    by: db.prepare("SELECT REPLACE(purpose, '-retry', '') AS purpose, COUNT(*) AS calls, SUM(cost_usd) AS cost FROM ai_usage WHERE month = ? GROUP BY 1 ORDER BY cost DESC").all(month),
    earlier: db.prepare('SELECT month, COUNT(*) AS calls, SUM(cost_usd) AS cost FROM ai_usage WHERE month < ? GROUP BY month ORDER BY month DESC LIMIT 11').all(month),
  };
}

// Summe je Konto im laufenden Monat, ohne den Zweck. id null = nicht zugeordnet
export function costsByAccount() {
  const month = monthOf(new Date());
  return {
    month, spent: spentIn(month), limit: limitOf(), daily: dailyLimits(), today: Object.fromEntries(usedToday()),
    by: db.prepare('SELECT account_id AS id, COUNT(*) AS calls, SUM(cost_usd) AS cost FROM ai_usage WHERE month = ? GROUP BY account_id').all(month),
  };
}

// Nur der eigene Verbrauch: heute mit Limit, dazu der laufende Monat nach Zweck
function ownUsage(id) {
  const month = monthOf(new Date());
  return {
    month,
    today: usedBy(id),
    daily: dailyLimits(),
    by: db.prepare("SELECT REPLACE(purpose, '-retry', '') AS purpose, COUNT(*) AS calls, SUM(cost_usd) AS cost FROM ai_usage WHERE month = ? AND account_id = ? GROUP BY 1 ORDER BY cost DESC").all(month, id),
  };
}

// Alle Konten verbrauchen dasselbe Guthaben, die Übersicht gehört zur Verwaltung
export function aiCostRoutes(app) {
  // Für alle Konten, ohne Gesamtkosten und Monatsgrenze
  app.get('/api/ai-usage', (req, res) => res.json(ownUsage(req.account)));
  app.use('/api/ai-costs', (req, res, next) => {
    if (!account().admin) return res.status(403).json({ error: 'KI-Kosten und KI-Modell sehen und ändern nur Admins.' });
    next();
  });
  app.get('/api/ai-costs', (req, res) => res.json(overview()));
  app.get('/api/ai-costs/model', (req, res) => res.json(modelChoice()));
  // Gilt ab dem nächsten Aufruf für alle Konten
  app.put('/api/ai-costs/model', express.json({ limit: '1kb' }), (req, res) => {
    const model = req.body?.model;
    const tokens = req.body?.max_tokens;
    if (model !== undefined && !modelChoice().models.some((m) => m.id === model)) return res.status(400).json({ error: 'Dieses Modell steht nicht zur Auswahl.' });
    if (tokens !== undefined && !TOKEN_CHOICES.includes(tokens)) return res.status(400).json({ error: 'Diese Länge der KI-Antwort steht nicht zur Auswahl.' });
    if (model === undefined && tokens === undefined) return res.status(400).json({ error: 'Es fehlt das Modell oder die Länge der KI-Antwort.' });
    if (model !== undefined) db.prepare('UPDATE ai_settings SET model = ? WHERE id = 1').run(model);
    if (tokens !== undefined) db.prepare('UPDATE ai_settings SET max_tokens = ? WHERE id = 1').run(tokens);
    res.json(modelChoice());
  });
  // reports, questions: Anzahl pro Tag und Konto oder null für kein Limit
  app.put('/api/ai-costs/daily', express.json({ limit: '1kb' }), (req, res) => {
    const { reports, questions } = req.body || {};
    if (![reports, questions].every((n) => n === null || (Number.isInteger(n) && n >= 1 && n <= 10_000))) {
      return res.status(400).json({ error: 'Die Tageslimits müssen ganze Zahlen zwischen 1 und 10000 sein.' });
    }
    db.prepare('UPDATE ai_settings SET daily_reports = ?, daily_questions = ? WHERE id = 1').run(reports, questions);
    res.json(overview());
  });
  // limit: Betrag in US-Dollar oder null für keine Grenze
  app.put('/api/ai-costs/limit', express.json({ limit: '1kb' }), (req, res) => {
    const limit = req.body?.limit;
    if (limit !== null && !(typeof limit === 'number' && limit >= 0.01 && limit <= 10_000)) {
      return res.status(400).json({ error: 'Die Grenze muss zwischen 0.01 und 10000 US-Dollar liegen.' });
    }
    db.prepare('UPDATE ai_settings SET limit_usd = ? WHERE id = 1').run(limit);
    res.json(overview());
  });
}
