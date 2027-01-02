// Akte fragen: welcher KI-Anbieter antwortet. Voreingestellt ist Claude, ein anderer nur nach ausdrücklicher Bestätigung.
import express from 'express';
import { chatChoice, exampleCost, recordUsage, reserveCall, saveChatChoice, PRICES_AS_OF } from './ai-costs.js';
import { account } from './db.js';
import { callClaude } from './extract.js';
import { checkConsent } from './consent.js';
import { CLAUDE, configured, localModels, PROVIDERS, providerOf } from './providers.js';

const current = () => {
  const { provider, model } = chatChoice();
  return { provider: provider ? providerOf(provider) : CLAUDE, model };
};

// seen: Anbieter, den die fragende Person im Chat gelesen hat. Ohne Angabe gilt Claude.
export async function askAssistant({ system, text, seen = CLAUDE.id }) {
  const { provider, model } = current();
  if (seen !== provider.id) {
    throw Object.assign(new Error('Der KI-Anbieter wurde inzwischen gewechselt. Lies nach, an wen die Daten jetzt gehen, und versuche es noch einmal.'), { status: 409 });
  }
  if (provider === CLAUDE) return callClaude({ purpose: 'chat', system, content: [{ type: 'text', text }] });

  // Kein stiller Wechsel zu einem anderen Anbieter: die Daten gehen nur an den bestätigten
  if (!configured(provider)) {
    throw new Error(`Für ${provider.name} fehlt der Eintrag ${provider.env} in der .env. ${account()?.admin
      ? 'Trage ihn ein oder wähle unter «Einstellungen» einen anderen Anbieter.'
      : 'Das ändert jemand mit Admin-Rechten.'}`);
  }
  const local = !provider.recipient;
  checkConsent(provider);
  const release = local ? () => {} : reserveCall('chat');
  let r;
  try {
    r = await provider.ask({ model, system, text });
    recordUsage('chat', local ? `ollama/${model}` : model, r.usage);
  } finally {
    release();
  }
  if (r.refused) throw new Error('Die KI hat die Anfrage abgelehnt.');
  if (!r.text.trim()) throw new Error(r.cut ? 'Die Antwort war zu lang und wurde abgeschnitten. Ein Admin kann unter Einstellungen die Länge der KI-Antwort erhöhen.' : 'Die Antwort war unvollständig. Bitte noch einmal versuchen.');
  return r.cut ? `${r.text}\n\n*Die Antwort war zu lang und bricht hier ab.*` : r.text;
}

async function choice() {
  const now = current();
  return {
    provider: now.provider.id,
    model: now.model,
    prices_as_of: PRICES_AS_OF,
    providers: [{ id: CLAUDE.id, name: CLAUDE.name, recipient: CLAUDE.recipient, ready: true }, ...await Promise.all(PROVIDERS.map(async (p) => {
      const ready = configured(p);
      let models = p.models?.map(({ id, name, standard }) => ({ id, name, standard, example: exampleCost(id) })) || [];
      let error;
      if (ready && !p.models) {
        try {
          models = (await localModels()).map((id) => ({ id, name: id, example: 0 }));
          if (!models.length) error = 'In Ollama ist noch kein lokales Modell installiert.';
        } catch (err) { error = err.message; }
      }
      return { id: p.id, name: p.name, recipient: p.recipient, env: p.env, privacy: p.privacy, privacy_url: p.privacy_url, ready: ready && !error, error, models };
    }))],
  };
}

// Nach aiCostRoutes einbinden: dort steht die Prüfung auf Admin-Rechte für alles unter /api/ai-costs
export function assistantRoutes(app) {
  // Alle Konten sehen, an wen ihre Fragen gehen
  app.get('/api/chat/provider', (req, res) => {
    const { provider } = current();
    res.json({ id: provider.id, name: provider.name, recipient: provider.recipient });
  });
  app.get('/api/ai-costs/assistant', async (req, res) => res.json(await choice()));
  // confirmed: Anbieter, dem die Weitergabe der Gesundheitsdaten zugestimmt wurde
  app.put('/api/ai-costs/assistant', express.json({ limit: '1kb' }), async (req, res) => {
    const { provider, model, confirmed } = req.body || {};
    if (provider === CLAUDE.id) {
      saveChatChoice(null, null);
      return res.json(await choice());
    }
    const entry = (await choice()).providers.find((p) => p.id === provider);
    if (!entry?.ready || !entry.models.some((m) => m.id === model)) return res.status(400).json({ error: 'Dieser Anbieter oder dieses Modell steht nicht zur Auswahl.' });
    if (entry.recipient && chatChoice().provider !== provider && confirmed !== provider) {
      return res.status(400).json({ error: `Bestätige zuerst, dass die Gesundheitsdaten an ${entry.recipient} gehen dürfen.` });
    }
    saveChatChoice(provider, model);
    res.json(await choice());
  });
}
