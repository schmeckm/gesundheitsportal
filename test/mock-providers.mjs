// Ersetzt alle KI-Anbieter: MOCK_ANSWERS = Datei mit einer Antwort je Anbieter, MOCK_LOG = eine Zeile je Anfrage.
import fs from 'node:fs';

const real = globalThis.fetch;
const HOSTS = { 'api.anthropic.com': 'claude', 'api.openai.com': 'openai', 'generativelanguage.googleapis.com': 'gemini', 'api.eu.mistral.ai': 'mistral', 'host.docker.internal': 'ollama' };
globalThis.fetch = async (url, opts = {}) => {
  const { hostname, pathname } = new URL(url);
  const id = pathname === '/api/tags' ? 'tags' : HOSTS[hostname];
  if (!id) return real(url, opts);
  fs.appendFileSync(process.env.MOCK_LOG, JSON.stringify({ url: String(url), headers: opts.headers, body: opts.body && JSON.parse(opts.body) }) + '\n');
  const answer = JSON.parse(fs.readFileSync(process.env.MOCK_ANSWERS, 'utf8'))[id];
  return answer.fail ? new Response('{"error":"x"}', { status: answer.fail }) : Response.json(answer);
};
