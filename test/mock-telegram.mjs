// Ersetzt Telegram und die Anthropic-API, damit nie eine echte Nachricht hinausgeht.
// MOCK_MODE = Datei mit "ok", "weg" (nicht erreichbar) oder einem HTTP-Status. MOCK_LOG = eine Zeile je Nachricht. MOCK_REPLY = Antwort der Befund-Erkennung.
import fs from 'node:fs';

const real = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  if (String(url).startsWith('https://api.anthropic.com/')) {
    return Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text: fs.readFileSync(process.env.MOCK_REPLY, 'utf8') }] });
  }
  if (!String(url).startsWith('https://api.telegram.org/')) return real(url, opts);
  const mode = fs.readFileSync(process.env.MOCK_MODE, 'utf8');
  if (mode === 'weg') throw new TypeError(`fetch failed ${url}`);
  if (mode !== 'ok') return new Response('{}', { status: Number(mode) });
  fs.appendFileSync(process.env.MOCK_LOG, JSON.stringify(JSON.parse(opts.body)) + '\n');
  return Response.json({ ok: true });
};
