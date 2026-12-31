// Ersetzt die Anthropic-API in Tests: MOCK_REPLY = Datei mit der nächsten Antwort (beginnt sie mit "ABGESCHNITTEN", gilt das Limit als erreicht), MOCK_LOG zählt die Aufrufe.
// Nutzung: node --import ./test/mock-anthropic.mjs src/server.js
import fs from 'node:fs';

const real = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (!String(url).startsWith('https://api.anthropic.com/')) return real(url, opts);
  fs.appendFileSync(process.env.MOCK_LOG, 'x');
  const text = fs.readFileSync(process.env.MOCK_REPLY, 'utf8');
  return Response.json({ stop_reason: text.startsWith('ABGESCHNITTEN') ? 'max_tokens' : 'end_turn', content: [{ type: 'text', text: text.replace('ABGESCHNITTEN', '') }] });
};
