import crypto from 'node:crypto';

// Schlüssel kommt aus der .env (APP_ENCRYPTION_KEY, 32 Byte als Base64)
const key = Buffer.from(process.env.APP_ENCRYPTION_KEY || '', 'base64');

function assertKey() {
  if (key.length !== 32) {
    throw new Error('APP_ENCRYPTION_KEY fehlt oder ist kein 32-Byte-Base64-Wert');
  }
}

// Format: IV (12 Byte) | Auth-Tag (16 Byte) | Chiffrat
export function encrypt(buf) {
  assertKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([cipher.update(buf), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), enc]);
}

export function decrypt(data) {
  assertKey();
  const iv = data.subarray(0, 12);
  const tag = data.subarray(12, 28);
  const enc = data.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]);
}

// Gleiche Datei, gleicher Fingerabdruck. Mit Schlüssel, damit er ausserhalb des Portals nichts über die Datei verrät.
export function fingerprint(buf) {
  assertKey();
  return crypto.createHmac('sha256', key).update(buf).digest('hex');
}
