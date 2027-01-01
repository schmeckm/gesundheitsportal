// Notweg, wenn kein Admin mehr hineinkommt. Nur mit Zugriff auf den Server. Die Daten bleiben.
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { db, OWNER } from './db.js';
import { startPassword } from './accounts.js';

const user = db.prepare('SELECT username FROM users WHERE person_id = ?').get(OWNER);
if (!user) {
  console.error('Es gibt noch kein Konto.');
  process.exit(1);
}
const password = startPassword();
db.transaction(() => {
  db.prepare('UPDATE users SET pass_hash = ?, must_change = 1 WHERE person_id = ?').run(bcrypt.hashSync(password, 12), OWNER);
  db.prepare('DELETE FROM sessions WHERE username = ?').run(user.username);
  db.prepare('DELETE FROM main.passkeys WHERE person_id = ?').run(OWNER);
  db.prepare('DELETE FROM password_resets WHERE username = ?').run(user.username);
})();
const file = path.join(path.dirname(process.env.DB_PATH || './data/health.db'), 'recover.txt');
fs.writeFileSync(file, `Benutzername: ${user.username}\nStartpasswort: ${password}\nNach dem Anmelden ein eigenes Passwort setzen und diese Datei löschen.\n`, { mode: 0o600 });
try { fs.chmodSync(file, 0o600); } catch {}
console.log('Zugang wiederhergestellt. Das Startpasswort liegt in recover.txt neben der Datenbank. Die Datei nach dem Anmelden löschen.');
