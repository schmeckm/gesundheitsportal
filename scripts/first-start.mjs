// Erzeugt fehlende Startwerte in .env. Gibt keine Geheimnisse aus und überschreibt vorhandene Werte nicht.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const envFile = path.join(root, '.env');
const example = path.join(root, '.env.example');
if (!fs.existsSync(envFile)) fs.copyFileSync(example, envFile);

let text = fs.readFileSync(envFile, 'utf8');
const get = (name) => (text.match(new RegExp(`^${name}=(.*)$`, 'm')) || [])[1]?.trim() || '';
const set = (name, value) => {
  if (new RegExp(`^${name}=`, 'm').test(text)) text = text.replace(new RegExp(`^${name}=.*$`, 'm'), `${name}=${value}`);
  else text += `\n${name}=${value}\n`;
};

if (!get('APP_ENCRYPTION_KEY')) set('APP_ENCRYPTION_KEY', crypto.randomBytes(32).toString('base64'));
if (!get('APP_USER') && !get('APP_PASSWORD')) set('APP_SETUP', 'generate');
if (!get('COOKIE_SECURE')) set('COOKIE_SECURE', 'false');

fs.writeFileSync(envFile, text, { mode: 0o600 });
try { fs.chmodSync(envFile, 0o600); } catch {}
console.log('Die .env ist vorbereitet. Vorhandene Werte wurden nicht geändert.');
console.log('Beim ersten Start mit APP_SETUP=generate liegen die Zugangsdaten in data/first-start.txt.');
console.log('Danach im Portal ein eigenes Passwort setzen und die Datei löschen.');
