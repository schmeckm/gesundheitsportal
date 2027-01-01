// Familie: Akten anderer Personen mitführen und zwischen ihnen wechseln.
// Zwei Arten: Akten ohne eigenes Konto (zum Beispiel für ein Kind) legt an, wer sie führt.
// Wer ein eigenes Konto hat, erlaubt das Mitführen selbst, mit dem eigenen Passwort, und kann es jederzeit beenden.
// Alle Wege hier laufen im eigenen Konto (ACCOUNT_PATHS in server.js), auch wenn gerade eine andere Akte offen ist.
import express from 'express';
import { db, account, asPerson } from './db.js';
import { removeScans, scansOf } from './scans.js';

const MAX_RECORDS = 20;
const clean = (s) => String(s ?? '').normalize('NFC').replace(/[\s\p{Cc}]+/gu, ' ').trim();
const nameOf = 'COALESCE(u.username, p.name)';

// Darf dieses Konto die Akte öffnen?
export const canOpen = (carer, person) => carer === person
  || !!db.prepare('SELECT 1 FROM family WHERE person_id = ? AND carer_id = ? AND granted_at IS NOT NULL').get(person, carer);

// Eigene Akte zuerst, danach die mitgeführten
export const recordsOf = (carer, username) => [{ id: carer, name: username, own: true }, ...db.prepare(`
  SELECT p.id, ${nameOf} AS name FROM family f JOIN persons p ON p.id = f.person_id LEFT JOIN users u ON u.person_id = p.id
  WHERE f.carer_id = ? AND f.granted_at IS NOT NULL ORDER BY name COLLATE NOCASE, p.id`).all(carer).map((r) => ({ ...r, own: false }))];

export const requestsFor = (person) => db.prepare('SELECT COUNT(*) AS n FROM family WHERE person_id = ? AND granted_at IS NULL').get(person).n;

// Akten ohne Konto, die nur diese Person führt. Ohne sie käme niemand mehr daran.
export const onlyCarerOf = (carer) => db.prepare(`
  SELECT COUNT(*) AS n FROM family f LEFT JOIN users u ON u.person_id = f.person_id
  WHERE f.carer_id = ? AND u.person_id IS NULL AND NOT EXISTS (SELECT 1 FROM family o WHERE o.person_id = f.person_id AND o.carer_id != f.carer_id)`).get(carer).n;

const carersOf = (person) => db.prepare('SELECT f.carer_id AS id, u.username AS name, f.granted_at IS NULL AS pending FROM family f JOIN users u ON u.person_id = f.carer_id WHERE f.person_id = ? ORDER BY name COLLATE NOCASE').all(person)
  .map((c) => ({ ...c, pending: !!c.pending }));

function view() {
  const me = account().id;
  const carried = db.prepare(`
    SELECT p.id, ${nameOf} AS name, u.person_id IS NOT NULL AS login, f.granted_at IS NULL AS pending
    FROM family f JOIN persons p ON p.id = f.person_id LEFT JOIN users u ON u.person_id = p.id WHERE f.carer_id = ? ORDER BY name COLLATE NOCASE, p.id`).all(me);
  return {
    // Wer eine Akte mit eigenem Konto sonst noch mitführt, geht nur diese Person etwas an
    carried: carried.map((r) => ({ ...r, login: !!r.login, pending: !!r.pending, others: r.login ? [] : carersOf(r.id).filter((c) => c.id !== me) })),
    carers: carersOf(me),
  };
}

// Steht in der Akte, um die es geht, damit alle Beteiligten es unter «Änderungen» sehen
const log = (person, parameter, field) => asPerson(person, () => db.prepare("INSERT INTO main.audit_log (entity, parameter, field, source, person_id) VALUES ('user', ?, ?, 'manuell', person())").run(parameter, field));

export function familyRoutes(app, confirmPassword) {
  const json = express.json({ limit: '1kb' });
  const userNamed = (req, res) => {
    const username = clean(req.body?.username);
    const user = username && db.prepare('SELECT person_id AS id, username FROM users WHERE username = ? COLLATE NOCASE').get(username);
    if (!user) res.status(404).json({ error: 'Ein Konto mit diesem Benutzernamen gibt es nicht.' });
    else if (user.id === req.account) res.status(400).json({ error: 'Das bist du selbst.' });
    else return user;
    return null;
  };
  // Akte ohne eigenes Konto, die das angemeldete Konto führt
  const managed = (req, res) => {
    const r = view().carried.find((x) => String(x.id) === req.params.id && !x.login);
    if (!r) res.status(404).json({ error: 'Akte nicht gefunden' });
    return r;
  };
  const recordName = (req, res) => {
    const name = clean(req.body?.name);
    if (name && name.length <= 40) return name;
    res.status(400).json({ error: 'Der Name braucht 1 bis 40 Zeichen.' });
    return null;
  };
  const grant = (person, carer) => db.prepare('INSERT INTO family (person_id, carer_id, granted_at) VALUES (?, ?, ?) ON CONFLICT(person_id, carer_id) DO UPDATE SET granted_at = COALESCE(granted_at, excluded.granted_at)').run(person, carer, Date.now());
  const drop = (person, carer) => db.prepare('DELETE FROM family WHERE person_id = ? AND carer_id = ?').run(person, carer).changes;

  app.get('/api/family', (req, res) => res.json(view()));

  // Andere Akte öffnen. Gilt für diese Sitzung, also für alle Tabs dieses Browsers.
  app.post('/api/family/open', json, (req, res) => {
    const person = req.body?.person;
    if (!Number.isInteger(person) || !canOpen(req.account, person)) return res.status(403).json({ error: 'Diese Akte kannst du nicht öffnen.' });
    db.prepare('UPDATE sessions SET open_person = ? WHERE token_hash = ?').run(person === req.account ? null : person, req.session);
    res.json({ person });
  });

  // ---- Akten ohne eigenes Konto ----
  app.post('/api/family/records', json, (req, res) => {
    const name = recordName(req, res);
    if (!name) return;
    const own = view().carried.filter((r) => !r.login);
    if (own.length >= MAX_RECORDS) return res.status(409).json({ error: `Höchstens ${MAX_RECORDS} Akten ohne eigenes Konto.` });
    if (own.some((r) => r.name.toLowerCase() === name.toLowerCase())) return res.status(409).json({ error: 'Eine Akte mit diesem Namen führst du schon.' });
    db.transaction(() => {
      const id = Number(db.prepare('INSERT INTO persons (name) VALUES (?)').run(name).lastInsertRowid);
      grant(id, req.account);
      log(id, name, 'Akte angelegt');
    })();
    res.json(view());
  });

  app.post('/api/family/records/:id/rename', json, (req, res) => {
    const r = managed(req, res);
    const name = r && recordName(req, res);
    if (!name) return;
    db.transaction(() => {
      db.prepare('UPDATE persons SET name = ? WHERE id = ?').run(name, r.id);
      log(r.id, `${r.name} heisst jetzt ${name}`, 'Akte umbenannt');
    })();
    res.json(view());
  });

  // Zum Beispiel der andere Elternteil
  app.post('/api/family/records/:id/share', json, (req, res) => {
    const r = managed(req, res);
    const user = r && userNamed(req, res);
    if (!user || !confirmPassword(req, res)) return;
    db.transaction(() => { grant(r.id, user.id); log(r.id, user.username, 'führt die Akte mit'); })();
    res.json(view());
  });

  app.post('/api/family/records/:id/unshare', json, (req, res) => {
    const r = managed(req, res);
    if (!r) return;
    const other = r.others.find((c) => c.id === req.body?.carer);
    if (!other) return res.status(404).json({ error: 'Diese Person führt die Akte nicht mit.' });
    if (!confirmPassword(req, res)) return;
    db.transaction(() => { drop(r.id, other.id); log(r.id, other.name, 'führt die Akte nicht mehr mit'); })();
    res.json(view());
  });

  // Endgültig, deshalb nur, wenn sonst niemand die Akte führt
  app.post('/api/family/records/:id/delete', json, (req, res) => {
    const r = managed(req, res);
    if (!r) return;
    if (r.others.length) return res.status(409).json({ error: 'Diese Akte führt noch jemand mit. Löschen geht erst, wenn du sie allein führst.' });
    if (!confirmPassword(req, res)) return;
    const files = scansOf(r.id);
    db.transaction(() => {
      db.prepare('DELETE FROM persons WHERE id = ?').run(r.id);
      log(req.account, r.name, 'Akte gelöscht');
    })();
    res.json({ ...view(), left: removeScans(files) });
  });

  // ---- Personen mit eigenem Konto ----
  // Anfragen gibt noch keinen Zugriff
  app.post('/api/family/request', json, (req, res) => {
    const user = userNamed(req, res);
    if (!user) return;
    if (view().carried.some((r) => r.id === user.id)) return res.status(409).json({ error: 'Diese Akte führst du schon mit oder hast sie bereits angefragt.' });
    db.transaction(() => {
      db.prepare('INSERT INTO family (person_id, carer_id) VALUES (?, ?)').run(user.id, req.account);
      log(user.id, req.user, 'möchte die Akte mitführen');
    })();
    res.json(view());
  });

  // In der eigenen Akte erlauben, mit oder ohne Anfrage
  app.post('/api/family/allow', json, (req, res) => {
    const user = userNamed(req, res);
    if (!user || !confirmPassword(req, res)) return;
    db.transaction(() => { grant(req.account, user.id); log(req.account, user.username, 'darf die Akte mitführen'); })();
    res.json(view());
  });

  // Anfrage ablehnen oder Erlaubnis beenden, gilt sofort
  app.post('/api/family/carers/:id/end', json, (req, res) => {
    const c = view().carers.find((x) => String(x.id) === req.params.id);
    if (!c) return res.status(404).json({ error: 'Diese Person führt deine Akte nicht mit.' });
    db.transaction(() => { drop(req.account, c.id); log(req.account, c.name, c.pending ? 'Anfrage abgelehnt' : 'darf die Akte nicht mehr mitführen'); })();
    res.json(view());
  });

  // Selbst aufhören oder eine Anfrage zurückziehen
  app.post('/api/family/records/:id/leave', json, (req, res) => {
    const r = view().carried.find((x) => String(x.id) === req.params.id);
    if (!r) return res.status(404).json({ error: 'Akte nicht gefunden' });
    if (!r.login && !r.others.length) return res.status(409).json({ error: 'Du führst diese Akte allein. Lass zuerst jemanden mitführen oder lösche sie.' });
    db.transaction(() => { drop(r.id, req.account); log(r.id, req.user, r.pending ? 'Anfrage zurückgezogen' : 'führt die Akte nicht mehr mit'); })();
    res.json(view());
  });
}
