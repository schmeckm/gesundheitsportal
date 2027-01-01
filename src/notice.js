// Nutzungshinweis: Jedes Konto bestätigt ihn einmal, bevor es weitergeht. Bis dahin lässt server.js nur wenige Wege zu.
// Ändert sich der Text wesentlich, die Fassung hochsetzen. Dann fragt das Portal alle Konten erneut.
import express from 'express';
import { db } from './db.js';

export const NOTICE = {
  version: '2027-01-03',
  points: [
    { title: 'Kein Ersatz für den Arztbesuch', text: 'Das Portal ist kein Medizinprodukt. Es stellt keine Diagnosen und ersetzt keine ärztliche Beratung, auch Akte fragen nicht. Das ist ein Computerprogramm.' },
    { title: 'Nicht für Notfälle', text: 'Niemand überwacht deine Werte. Im Notfall rufst du die 144 an, im Ausland die Notrufnummer vor Ort. In Europa geht meist auch die 112.' },
    { title: 'Werte immer mit dem Original vergleichen', text: 'Beim Auslesen von Befunden und beim Rechnen können Fehler passieren. Es gilt, was im Original steht.' },
    { title: 'Medikamente nicht selbst ändern', text: 'Beginne, ändere oder beende keine Behandlung nur wegen einer Anzeige im Portal. Sprich zuerst mit deiner Ärztin oder deinem Arzt.' },
    { title: 'Wo deine Daten liegen', text: 'Die Akte liegt auf dem Server, den der Betreiber betreibt, nicht in der App auf dem Telefon. Die native App speichert die Gesundheitsdaten nicht dauerhaft auf dem Gerät.' },
    { title: 'Wie du löschst', text: 'Du kannst dein Konto selbst löschen, ausser das erste Konto. Dann verschwinden deine Einträge und Befunde. In Backups können Stände noch eine Weile bleiben, oft rund zwei Monate.' },
    { title: 'Privat betrieben', text: 'Eine Privatperson betreibt das Portal, ohne Gewähr. Es kann ausfallen oder Daten verlieren. Bewahre deine Originalbefunde selbst auf. Deine gesetzlichen Rechte bleiben bestehen.' },
  ],
};

export const noticeAccepted = (user) => user.notice_version === NOTICE.version;

export function noticeRoutes(app) {
  const view = (req) => {
    const u = db.prepare('SELECT notice_version, notice_at FROM users WHERE person_id = ?').get(req.account);
    return { ...NOTICE, accepted_at: noticeAccepted(u) ? u.notice_at : null, earlier: !!u.notice_version && !noticeAccepted(u) };
  };
  app.get('/api/notice', (req, res) => res.json(view(req)));
  // version: Fassung, die die Person gelesen hat
  app.post('/api/notice', express.json({ limit: '1kb' }), (req, res) => {
    if (req.body?.version !== NOTICE.version) return res.status(409).json({ error: 'Der Nutzungshinweis wurde inzwischen geändert. Bitte die Seite neu laden und noch einmal lesen.' });
    if (!view(req).accepted_at) {
      db.transaction(() => {
        db.prepare('UPDATE users SET notice_version = ?, notice_at = ? WHERE person_id = ?').run(NOTICE.version, Date.now(), req.account);
        db.prepare("INSERT INTO main.audit_log (entity, parameter, field, new_value, source, person_id) VALUES ('user', 'Nutzungshinweis', 'bestätigt', ?, 'manuell', person())").run(`Fassung ${NOTICE.version}`);
      })();
    }
    res.json(view(req));
  });
}
