// Läuft vor allem anderen (erster Import in server.js): Rechte abgeben, Format des Logs.
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = path.dirname(process.env.DB_PATH || './data/health.db');

// Manche Anbieter hängen den Speicher so ein, dass er nur root gehört, und starten den Container deshalb als root.
// Dann hier den Ordner übergeben und root sofort abgeben. PORTAL_USER setzt nur das Docker-Image.
if (process.env.PORTAL_USER && process.getuid?.() === 0) {
  const name = process.env.PORTAL_USER;
  const [, , uid, gid] = fs.readFileSync('/etc/passwd', 'utf8').split('\n').map((l) => l.split(':')).find((u) => u[0] === name) || [];
  if (!uid) {
    console.error(`Benutzer ${name} fehlt im Image, das Portal läuft nicht als root.`);
    process.exit(1);
  }
  const own = (p) => {
    const s = fs.lstatSync(p);
    if (s.uid !== Number(uid)) fs.lchownSync(p, Number(uid), Number(gid));
    if (s.isDirectory()) for (const f of fs.readdirSync(p)) own(path.join(p, f));
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  own(DATA_DIR);
  process.initgroups(name, Number(gid));
  process.setgid(Number(gid));
  process.setuid(Number(uid));
}

// LOG_FORMAT=json: eine Zeile JSON je Meldung, für Anbieter, die Logs auswerten. Die Meldungen selbst enthalten nie Gesundheitsdaten.
if (process.env.LOG_FORMAT === 'json') {
  for (const [method, level] of [['log', 'info'], ['warn', 'warn'], ['error', 'error']]) {
    const out = level === 'info' ? process.stdout : process.stderr;
    console[method] = (...args) => out.write(`${JSON.stringify({ time: new Date().toISOString(), level, message: args.map((a) => (a instanceof Error ? a.stack : String(a))).join(' ') })}\n`);
  }
}

// Vor dem ersten Datenbankzugriff prüfen. Bei vorhandener DB ist die Kontenzahl noch unbekannt.
import { checkConfig, exitOnErrors } from './config.js';
exitOnErrors(checkConfig(fs.existsSync(process.env.DB_PATH || './data/health.db') ? undefined : 0));
