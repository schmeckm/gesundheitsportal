import crypto from 'node:crypto';
import { currentKey, open, seal } from './keys.js';

function key() {
  const k = currentKey();
  if (!k) throw new Error('APP_ENCRYPTION_KEY fehlt oder ist kein 32-Byte-Base64-Wert');
  return k;
}

// Format: IV (12 Byte) | Auth-Tag (16 Byte) | Chiffrat
export const encrypt = (buf) => seal(key(), buf);
export const decrypt = (data) => open(key(), data);

// Gleiche Datei, gleicher Fingerabdruck. Mit Schlüssel, damit er ausserhalb des Portals nichts über die Datei verrät.
export const fingerprint = (buf) => crypto.createHmac('sha256', key()).update(buf).digest('hex');
