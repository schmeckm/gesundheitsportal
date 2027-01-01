// Testhilfe: dieselbe verschlüsselte Datenbank öffnen wie das Portal. Die Tests nutzen den festen Schlüssel aus APP_ENCRYPTION_KEY.
import { openDatabase } from '../src/sqlite.js';

const TEST_KEY = Buffer.alloc(32, 1).toString('base64');

export default function Database(file, options = {}) {
  return openDatabase(file, { ...options, key: options.key || TEST_KEY });
}
