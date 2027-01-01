// Ersetzt die Anthropic-API: MOCK_REPLY = Datei mit der ganzen Antwort, MOCK_LOG = eine Zeile je Anfrage.
// Nutzung: node --import ./test/mock-recommend.mjs src/server.js
import fs from 'node:fs';

const real = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (!String(url).startsWith('https://api.anthropic.com/')) return real(url, opts);
  fs.appendFileSync(process.env.MOCK_LOG, opts.body + '\n');
  await new Promise((r) => setTimeout(r, 100));
  const reply = JSON.parse(fs.readFileSync(process.env.MOCK_REPLY, 'utf8'));
  const cutBelow = Number(process.env.MOCK_CUT_BELOW || 0);
  if (cutBelow > 0 && JSON.parse(opts.body).max_tokens < cutBelow) reply.stop_reason = 'max_tokens';
  return Response.json(reply);
};
