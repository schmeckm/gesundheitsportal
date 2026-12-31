import express from 'express';
import { db } from './db.js';

// Fragen für den nächsten Arzttermin. Offene Fragen stehen in der Arzt-Zusammenfassung, erledigte nicht.
db.exec(`
CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0
);
`);

const MAX_LENGTH = 500;
const list = () => db.prepare('SELECT id, text, done FROM questions ORDER BY done, id').all().map((q) => ({ ...q, done: !!q.done }));
export const openQuestions = () => list().filter((q) => !q.done).map((q) => q.text);

export const questionsRouter = express.Router();
const json = express.json({ limit: '5kb' });

questionsRouter.get('/questions', (req, res) => res.json(list()));

questionsRouter.post('/questions', json, (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text) return res.status(400).json({ error: 'Bitte eine Frage eingeben.' });
  if (text.length > MAX_LENGTH) return res.status(400).json({ error: `Die Frage ist zu lang, höchstens ${MAX_LENGTH} Zeichen.` });
  db.prepare('INSERT INTO questions (text) VALUES (?)').run(text);
  res.json(list());
});

questionsRouter.patch('/questions/:id', json, (req, res) => {
  if (typeof req.body?.done !== 'boolean') return res.status(400).json({ error: 'Ungültiger Status' });
  const { changes } = db.prepare('UPDATE questions SET done = ? WHERE id = ?').run(req.body.done ? 1 : 0, req.params.id);
  if (!changes) return res.status(404).json({ error: 'Frage nicht gefunden' });
  res.json(list());
});

questionsRouter.delete('/questions/:id', (req, res) => {
  const { changes } = db.prepare('DELETE FROM questions WHERE id = ?').run(req.params.id);
  if (!changes) return res.status(404).json({ error: 'Frage nicht gefunden' });
  res.json(list());
});
