// Für Tests, in denen es um etwas anderes geht: Jedes Konto hat den Nutzungshinweis bestätigt und der KI zugestimmt.
// Nutzung: node --import ./test/agreed.mjs src/server.js
import { db } from '../src/db.js';
import { NOTICE } from '../src/notice.js';
import { CONSENT_VERSION } from '../src/consent.js';
import { CLAUDE, PROVIDERS } from '../src/providers.js';

const notice = `UPDATE users SET notice_version = '${NOTICE.version}', notice_at = 1`;
const consent = (from) => `INSERT INTO ai_consents (provider, version, agreed, at, decided_by, person_id)
  SELECT p.value, '${CONSENT_VERSION}', 1, 1, NULL, ${from} json_each('${JSON.stringify([CLAUDE, ...PROVIDERS].filter((p) => p.recipient).map((p) => p.id))}') p`;
// Als Trigger in der Datenbank, denn manche Tests legen Konten selbst an
db.exec(`
  ${notice};
  UPDATE users SET must_change = 0;
  ${consent('persons.id FROM main.persons,').replace('INTO ai_consents', 'INTO main.ai_consents')} WHERE persons.id NOT IN (SELECT person_id FROM main.ai_consents);
  CREATE TRIGGER IF NOT EXISTS main.test_notice AFTER INSERT ON users BEGIN ${notice} WHERE person_id = NEW.person_id; END;
  CREATE TRIGGER IF NOT EXISTS main.test_first_password AFTER INSERT ON users WHEN (SELECT COUNT(*) FROM users) = 1 BEGIN UPDATE users SET must_change = 0 WHERE person_id = NEW.person_id; END;
  CREATE TRIGGER IF NOT EXISTS main.test_consent AFTER INSERT ON persons BEGIN ${consent('NEW.id FROM')}; END;
`);
