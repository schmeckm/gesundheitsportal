// Schutz, der für alle Anfragen gilt: Sicherheits-Kopfzeilen, keine Schreibzugriffe von fremden Seiten, Begrenzung von Fehlversuchen.
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';

// Nur Skripte aus eigenen Dateien und die Skripte in den genannten Seiten, erkannt am Hash.
// Der Browser rechnet mit LF, unter Windows ausgecheckte Dateien haben CRLF.
const inlineHashes = (file) => [...fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n').matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map((m) => `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`);

export function securityHeaders({ pages, secure }) {
  const csp = [
    "default-src 'self'",
    // wasm und data: braucht pdf.js für die Vorschaubilder
    `script-src 'self' 'wasm-unsafe-eval' ${pages.flatMap(inlineHashes).join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "frame-src 'self' blob:", // Gmail-Vorschau zeigt den Anhang als Blob im Dialog
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join('; ');
  return (req, res, next) => {
    res.set({
      'content-security-policy': csp,
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN', // die Prüfansicht zeigt das Original in einem Rahmen
      'referrer-policy': 'same-origin',
      'cross-origin-opener-policy': 'same-origin',
      'cross-origin-resource-policy': 'same-origin',
    });
    if (secure(req)) res.set('strict-transport-security', 'max-age=31536000');
    next();
  };
}

// Das Sitzungs-Cookie schützt nicht vor anderen Programmen auf localhost und nicht vor Nachbar-Adressen derselben Domain.
export function isForeign(req) {
  const site = req.headers['sec-fetch-site'];
  if (site) return site !== 'same-origin' && site !== 'none';
  const { origin } = req.headers;
  if (!origin) return false; // kein Browser, zum Beispiel die App für den Apple-Import
  try {
    return new URL(origin).host !== req.headers.host;
  } catch {
    return true;
  }
}
export function blockForeign(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || !isForeign(req)) return next();
  res.status(403).json({ error: 'Diese Anfrage kommt nicht vom Portal.' });
}

// Ein Anschluss bekommt bei IPv6 ein ganzes /64-Netz, einzelne Adressen zu zählen wäre wirkungslos
export function addressKey(ip) {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip || '')?.[1];
  if (v4 || !net.isIPv6(ip || '')) return v4 || String(ip || '');
  const [head, tail] = ip.split('%')[0].split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const all = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return all.slice(0, 4).map((p) => parseInt(p, 16).toString(16)).join(':');
}

// take zählt einen Versuch und liefert eine Funktion, die ihn zurücknimmt, oder null, wenn die Grenze erreicht ist
export function attemptLimiter({ max, windowMs, now = Date.now }) {
  const map = new Map();
  const recent = (key) => (map.get(key) || []).filter((a) => a.at > now() - windowMs);
  let cleaned = now();
  const clean = () => {
    if (now() - cleaned < windowMs) return;
    cleaned = now();
    for (const key of map.keys()) if (!recent(key).length) map.delete(key);
  };
  return {
    full: (id) => recent(addressKey(id)).length >= max,
    take(id) {
      clean();
      const key = addressKey(id);
      const list = recent(key);
      if (list.length >= max) return null;
      const attempt = { at: now() };
      map.set(key, [...list, attempt]);
      return () => map.set(key, (map.get(key) || []).filter((a) => a !== attempt));
    },
  };
}
