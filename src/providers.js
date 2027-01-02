import { currentAnthropicKey } from './ai-setup.js';

// Weitere KI-Anbieter für Akte fragen. Befunde, Erklärungen und Empfehlungen laufen immer über Claude (extract.js).
// Jeder Anbieter liefert { text, usage, cut }: usage in den Feldern der Anthropic-API, damit costOf für alle gilt.
// Eingabe ohne Cache steht in input_tokens, das Nachdenken des Modells zählt zu output_tokens.

// Claude: der Aufruf steht in extract.js, hier nur die Angaben für Auswahl, Zustimmung und Datenschutzhinweis
export const CLAUDE = {
  id: 'claude',
  name: 'Claude von Anthropic',
  recipient: 'Anthropic (USA)',
  env: 'ANTHROPIC_API_KEY',
  // https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data
  // https://platform.claude.com/docs/en/manage-claude/api-and-data-retention
  privacy: ['Anthropic löscht Anfragen und Antworten laut eigener Angabe innert 30 Tagen. Bei Verdacht auf Missbrauch bleiben sie bis zu 2 Jahre. Zum Training nutzt Anthropic sie nur mit ausdrücklicher Erlaubnis.'],
  privacy_url: 'https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data',
};

const MAX_TOKENS = 16000;
// Der Browser bricht nach 5 Minuten ohne Antwort ab, die Meldung soll vorher kommen
const TIMEOUT = 280_000;
const key = (name) => process.env[name]?.trim() || '';

// prices: US-Dollar je Million Tokens: Eingabe, Ausgabe, Cache schreiben, Cache lesen. Stand siehe PRICES_AS_OF in ai-costs.js.
// recipient steht vor dem Wechsel und im Chat: an wen die Gesundheitsdaten gehen
export const PROVIDERS = [
  {
    id: 'openai',
    name: 'ChatGPT von OpenAI',
    recipient: 'OpenAI (USA)',
    env: 'OPENAI_API_KEY',
    // https://developers.openai.com/api/docs/guides/your-data
    privacy: ['OpenAI nutzt Anfragen über die API laut eigener Angabe nicht zum Training und bewahrt sie bis zu 30 Tage auf.'],
    privacy_url: 'https://developers.openai.com/api/docs/guides/your-data',
    // https://developers.openai.com/api/docs/pricing
    models: [
      { id: 'gpt-6-luna', name: 'GPT-6 Luna', prices: [0.1, 0.5, 0.125, 0.01] },
      { id: 'gpt-6.1-terra', name: 'GPT-6.1 Terra', prices: [1, 5, 1.25, 0.05], standard: true },
      { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', prices: [2, 10, 2.5, 0.1] },
      { id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra', prices: [8, 40, 10, 0.4] },
    ],
    async ask({ model, system, text }) {
      const data = await send('OpenAI', 'https://api.openai.com/v1/responses', { authorization: `Bearer ${key('OPENAI_API_KEY')}` },
        { model, instructions: system, input: text, max_output_tokens: MAX_TOKENS, store: false });
      const u = data.usage || {};
      const read = u.input_tokens_details?.cached_tokens || 0;
      const write = u.input_tokens_details?.cache_write_tokens || 0;
      const parts = (data.output || []).filter((o) => o.type === 'message').flatMap((o) => o.content || []);
      return {
        text: join(parts, 'output_text'),
        cut: data.status === 'incomplete' && data.incomplete_details?.reason === 'max_output_tokens',
        refused: parts.some((p) => p.type === 'refusal') || data.incomplete_details?.reason === 'content_filter',
        usage: { input_tokens: (u.input_tokens || 0) - read - write, output_tokens: u.output_tokens, cache_creation_input_tokens: write, cache_read_input_tokens: read },
      };
    },
  },
  {
    id: 'gemini',
    name: 'Gemini von Google',
    recipient: 'Google (USA)',
    env: 'GEMINI_API_KEY',
    // https://ai.google.dev/gemini-api/docs/usage-policies und https://ai.google.dev/gemini-api/terms
    privacy: [
      'Google bewahrt Anfragen und Antworten 55 Tage auf, um Missbrauch zu erkennen.',
      'Googles Bedingungen verbieten, die Gemini-API für medizinische Beratung oder in der klinischen Praxis zu nutzen. Ob Fragen zu deinen Werten darunter fallen, musst du selbst entscheiden.',
    ],
    privacy_url: 'https://ai.google.dev/gemini-api/terms',
    // https://ai.google.dev/gemini-api/docs/pricing
    models: [
      { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite', prices: [0.3, 2.5, 0.3, 0.03] },
      { id: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen', prices: [1.5, 7.5, 1.5, 0.075], standard: true },
      { id: 'gemini-4-neon', name: 'Gemini 4 Neon', prices: [3, 15, 3, 0.15] },
      { id: 'gemini-4-carbon', name: 'Gemini 4 Carbon', prices: [4, 20, 4, 0.2] },
    ],
    async ask({ model, system, text }) {
      const data = await send('Google', 'https://generativelanguage.googleapis.com/v1beta/interactions', { 'x-goog-api-key': key('GEMINI_API_KEY') },
        { model, system_instruction: system, input: text, generation_config: { max_output_tokens: MAX_TOKENS }, store: false });
      const u = data.usage || {};
      const read = u.total_cached_tokens || 0;
      return {
        text: join((data.steps || []).filter((s) => s.type === 'model_output').flatMap((s) => s.content || []), 'text'),
        cut: data.status === 'incomplete',
        usage: { input_tokens: (u.total_input_tokens || 0) - read, output_tokens: (u.total_output_tokens || 0) + (u.total_thought_tokens || 0), cache_read_input_tokens: read },
      };
    },
  },
  {
    id: 'mistral',
    name: 'Mistral',
    recipient: 'Mistral (Frankreich)',
    env: 'MISTRAL_API_KEY',
    // https://docs.mistral.ai/inference/regional-inference und https://help.mistral.ai/en/articles/455207
    privacy: [
      'Gerechnet wird in Rechenzentren in EU und EFTA. Mistral bewahrt Anfragen 30 Tage auf.',
      'Mistral kann Anfragen zum Training nutzen, bis du es abschaltest: im Mistral-Konto unter «Admin», «Privacy» den Schalter «Anonymous improvement data» ausschalten.',
    ],
    privacy_url: 'https://help.mistral.ai/en/articles/455207-can-i-opt-out-of-my-input-or-output-data-being-used-for-training',
    // https://docs.mistral.ai/inference/pricing, dazu 10 % Aufschlag für den EU-Zugang
    models: [
      { id: 'mistral-large-4-0', name: 'Mistral Large 4', prices: [0.77, 2.31, 0.77, 0.077], standard: true },
    ],
    async ask({ model, system, text }) {
      const data = await send('Mistral', 'https://api.eu.mistral.ai/v1/chat/completions', { authorization: `Bearer ${key('MISTRAL_API_KEY')}` },
        { model, max_tokens: MAX_TOKENS, messages: [{ role: 'system', content: system }, { role: 'user', content: text }] });
      const choice = data.choices?.[0];
      const content = choice?.message?.content;
      const u = data.usage || {};
      const read = u.prompt_tokens_details?.cached_tokens || 0;
      return {
        // Mit Nachdenken kommt eine Liste aus Gedankengang und Antwort, sonst ein Text
        text: typeof content === 'string' ? content : join(content || [], 'text'),
        cut: choice?.finish_reason === 'length',
        usage: { input_tokens: (u.prompt_tokens || 0) - read, output_tokens: u.completion_tokens, cache_read_input_tokens: read },
      };
    },
  },
  {
    id: 'ollama',
    name: 'Lokale KI mit Ollama',
    recipient: null, // nichts geht hinaus
    env: 'OLLAMA_URL',
    privacy: ['Fragen und Gesundheitsdaten bleiben auf deinem Rechner. Langsamer und meist ungenauer als die grossen Anbieter.'],
    models: null, // was auf dem Rechner installiert ist, siehe localModels
    async ask({ model, system, text }) {
      // Ein Name kann auf ein Cloud-Modell zeigen, deshalb vor jeder Frage prüfen
      if (!(await localModels()).includes(model)) throw new Error(`Das lokale Modell «${model}» ist in Ollama nicht mehr installiert.`);
      // Ollama schneidet zu lange Eingaben ohne Meldung ab. Grob geschätzt 2.5 Zeichen je Token, dazu Platz für die Antwort.
      const need = Math.ceil((system.length + text.length) / 2.5) + 4096;
      const num_ctx = [8192, 16384, 32768, 65536].find((n) => n >= need);
      if (!num_ctx) throw new Error('Für die lokale KI sind es zu viele Daten auf einmal.');
      const data = await send('Ollama', `${ollamaUrl()}/api/chat`, {},
        { model, stream: false, options: { num_ctx }, messages: [{ role: 'system', content: system }, { role: 'user', content: text }] });
      return {
        text: data.message?.content || '',
        cut: data.done_reason === 'length',
        usage: { input_tokens: data.prompt_eval_count, output_tokens: data.eval_count },
      };
    },
  },
];

const join = (parts, type) => parts.filter((p) => p.type === type).map((p) => p.text).join('');

export const providerOf = (id) => PROVIDERS.find((p) => p.id === id);
export const configured = (p) => (p.id === 'claude' ? !!currentAnthropicKey() : p.id === 'ollama' ? !!ollamaUrl() : !!key(p.env));

// Nur der eigene Rechner oder das eigene Netz. Sonst stimmt die Aussage nicht, dass nichts hinausgeht.
const PRIVATE = /^(localhost|host\.docker\.internal|[a-z0-9-]+|[a-z0-9.-]+\.(local|lan|home|internal|ts\.net)|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|\[::1\])$/;
export function ollamaUrl() {
  try {
    const url = new URL(key('OLLAMA_URL'));
    return /^https?:$/.test(url.protocol) && PRIVATE.test(url.hostname) ? url.origin : null;
  } catch {
    return null;
  }
}

// Installierte Modelle ohne die Cloud-Modelle von Ollama, die Daten hinausschicken
export async function localModels() {
  const data = await send('Ollama', `${ollamaUrl()}/api/tags`, {}, null, 5000);
  return (data.models || []).filter((m) => !m.remote_host && !m.remote_model && !/[:-]cloud$/.test(m.name)).map((m) => m.name).sort();
}

// Ohne Weiterleitungen: Daten und Schlüssel gehen nur an die angegebene Adresse
async function send(name, url, headers, body, timeout = TIMEOUT) {
  let res;
  try {
    res = await fetch(url, {
      ...(body && { method: 'POST', body: JSON.stringify(body) }),
      headers: { 'content-type': 'application/json', ...headers },
      redirect: 'error',
      signal: AbortSignal.timeout(timeout),
    });
    if (res.ok) return await res.json();
  } catch (err) {
    if (err.name === 'TimeoutError' && body) throw new Error(`${name} hat nicht rechtzeitig geantwortet.`);
    throw new Error(name === 'Ollama' ? 'Ollama ist nicht erreichbar. Läuft es auf deinem Rechner?' : `${name} ist nicht erreichbar.`);
  }
  if (res.status === 401 || res.status === 403) throw new Error(`${name} hat den Zugang abgelehnt. Stimmt der Schlüssel in der .env?`);
  if (res.status === 429) throw new Error(`${name} nimmt gerade keine Anfragen an: zu viele auf einmal oder kein Guthaben.`);
  throw new Error(`${name} API ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
