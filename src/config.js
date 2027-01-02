// Einstellungen aus der .env prüfen. Fehlt ein Pflichtwert oder ist einer ungültig, startet das Portal nicht.
const errors = [];

export function days(name, fallback) {
  const raw = (process.env[name] || '').trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (Number.isInteger(n) && n > 0) return n;
  errors.push(`${name} muss eine ganze Zahl grösser als 0 sein.`);
  return fallback;
}

export const LAB_REMINDER_DAYS = days('LAB_REMINDER_DAYS', 90);
export const TSH_REMINDER_DAYS = days('TSH_REMINDER_DAYS', 180);

// Schlüssel für den automatischen Apple-Import. Ohne Eintrag bleibt dieser Weg gesperrt.
export const IMPORT_TOKEN = (process.env.IMPORT_TOKEN || '').trim();
if (IMPORT_TOKEN && !/^[\w.~+/=-]{32,}$/.test(IMPORT_TOKEN)) {
  errors.push('IMPORT_TOKEN braucht mindestens 32 Zeichen, ohne Leer- und Sonderzeichen. Neu erzeugen mit: openssl rand -hex 32');
}

// Anzahl eigener Proxys vor dem Portal, zum Beispiel 1 für Tailscale Serve oder Caddy. Ohne Eintrag glaubt das Portal keinem X-Forwarded-Kopf,
// denn den könnte sonst jeder fälschen und so die Sperre nach Fehlversuchen umgehen.
export const TRUST_PROXY = (() => {
  const raw = (process.env.TRUST_PROXY || '').trim();
  if (!raw || raw === '0') return false;
  if (/^[1-5]$/.test(raw)) return Number(raw);
  errors.push('TRUST_PROXY muss die Anzahl der Proxys vor dem Portal sein, also meistens 1. Ohne Proxy leer lassen.');
  return false;
})();

// userCount: Anzahl bereits angelegter Benutzer. Beim ersten Start braucht es APP_USER und APP_PASSWORD.
// APP_SETUP=generate erzeugt fehlende Zugangsdaten und legt sie in first-start.txt. Bestehende Konten bleiben unberührt.
export function checkConfig(userCount) {
  const out = [...errors];
  const key = Buffer.from(process.env.APP_ENCRYPTION_KEY || '', 'base64');
  if (key.length !== 32) out.push('APP_ENCRYPTION_KEY fehlt oder ist ungültig. Neu erzeugen mit: openssl rand -base64 32');
  const setup = (process.env.APP_SETUP || '').trim();
  if (setup && setup !== 'generate') out.push('APP_SETUP darf nur leer oder generate sein.');
  if (userCount === 0 && setup !== 'generate' && !(process.env.APP_USER && process.env.APP_PASSWORD)) {
    out.push('APP_USER und APP_PASSWORD fehlen. Sie legen beim ersten Start den Benutzer an.');
  }
  else if (userCount === 0 && process.env.APP_PASSWORD && process.env.APP_PASSWORD.length < 10) out.push('APP_PASSWORD braucht mindestens 10 Zeichen.');
  return out;
}

export function exitOnErrors(list) {
  if (!list.length) return;
  console.error('Start abgebrochen. Bitte die .env prüfen:');
  for (const e of list) console.error(`- ${e}`);
  process.exit(1);
}
