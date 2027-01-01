// Einstellungen aus der .env prüfen. Fehlt ein Pflichtwert oder ist einer ungültig, startet das Portal nicht.
import { keyProblem } from './keys.js';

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
  // Railway leitet jede Anfrage über den eigenen Zugang weiter, direkt ist der Container nicht erreichbar
  if (!raw && process.env.RAILWAY_ENVIRONMENT_ID) return 1;
  if (!raw || raw === '0') return false;
  if (/^[1-5]$/.test(raw)) return Number(raw);
  errors.push('TRUST_PROXY muss die Anzahl der Proxys vor dem Portal sein, also meistens 1. Ohne Proxy leer lassen.');
  return false;
})();

// Schützt die Einrichtung: Nur wer ihn kennt, kann das erste Konto anlegen. Ohne Eintrag erzeugt das Portal einen und schreibt ihn ins Log.
export const SETUP_CODE = (process.env.SETUP_CODE || '').trim();
if (SETUP_CODE && SETUP_CODE.length < 10) errors.push('SETUP_CODE braucht mindestens 10 Zeichen.');

// userCount: Anzahl bereits angelegter Benutzer. Ohne Benutzer und ohne APP_USER beginnt die Einrichtung im Browser (setup.js).
export function checkConfig(userCount) {
  const out = [...errors];
  const problem = keyProblem(userCount === 0);
  if (problem) out.push(problem);
  const { APP_USER: user, APP_PASSWORD: password } = process.env;
  if (userCount === 0 && !user !== !password) out.push('APP_USER und APP_PASSWORD gehören zusammen. Für die Einrichtung im Browser beide leer lassen.');
  else if (userCount === 0 && password && password.length < 10) out.push('APP_PASSWORD braucht mindestens 10 Zeichen.');
  return out;
}

export function exitOnErrors(list) {
  if (!list.length) return;
  console.error('Start abgebrochen. Bitte die .env prüfen:');
  for (const e of list) console.error(`- ${e}`);
  process.exit(1);
}
