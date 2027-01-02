// Datenschutzhinweis im Portal. Die Angaben beschreiben, was der Code tut: Wer Daten neu speichert oder hinausschickt, ergänzt sie hier.
// test/privacy.test.js schlägt fehl, wenn eine neue Datei Verbindungen nach aussen aufbaut.
import express from 'express';
import { db, account, OWNER } from './db.js';
import { CLAUDE, PROVIDERS, configured } from './providers.js';
import { activeProviders, sentTo } from './consent.js';
import { gmailAccess } from './gmail.js';
import { telegramStatus } from './notify.js';
import { MAX_DAYS } from './shares.js';

const operator = () => db.prepare('SELECT operator_name AS name, operator_contact AS contact FROM portal_settings WHERE id = 1').get();
const env = (name) => (process.env[name] || '').trim();

function ways() {
  const active = activeProviders();
  const gmail = gmailAccess();
  const first = account().id === OWNER;
  return [
    ...[CLAUDE, ...PROVIDERS].filter((p) => p === CLAUDE || configured(p)).filter((p) => p.recipient).map((p) => ({
      name: `KI: ${p.name}`, to: p.recipient, active: active.includes(p), state: active.includes(p) ? 'eingerichtet' : 'nicht in Gebrauch',
      data: sentTo(p),
      when: 'Nur mit Zustimmung. Befunde gehen beim Hochladen, alles andere erst auf deinen Klick.',
      more: p.privacy.join(' '), url: p.privacy_url,
    })),
    {
      name: 'Befunde aus Gmail holen', to: 'Google (USA)', active: gmail.read, state: gmail.read ? 'mit deinem Konto verbunden' : 'nicht verbunden',
      data: ['Suchbegriffe an dein eigenes Gmail-Postfach. Gesundheitsdaten aus dem Portal gehen dabei nicht hinaus'],
      when: 'Erst wenn du Gmail verbindest, und nur, wenn du suchst oder einen Anhang holst.',
      more: 'Das Portal darf dann lesen, aber nichts ändern oder löschen.',
    },
    {
      name: 'Befunde aus GMX oder web.de holen', to: 'GMX bzw. web.de (Deutschland)', active: false, state: 'nur bei Bedarf',
      data: ['Suchbegriffe und dein App-Passwort an dein Postfach, nur für diesen Abruf. Das Passwort wird nicht gespeichert'],
      when: 'Nur wenn du den Abruf startest. Es wird nichts dauerhaft verbunden.',
      more: 'Das Portal liest nur Anhänge, verändert oder löscht nichts im Postfach.',
    },
    {
      name: 'Bericht an eine Praxis senden', to: 'Google (USA) und die Praxis', active: gmail.send, state: gmail.send ? 'eingerichtet' : 'nicht eingerichtet',
      data: ['Ein PDF mit den Abschnitten und Befunden, die du auswählst. Es ist mit einem Passwort geschützt', 'E-Mail-Adresse, Betreff und Text der Mail, diese sind nicht verschlüsselt'],
      when: 'Nur, wenn du den Versand einzeln bestätigst.',
      more: 'Eine Kopie bleibt in Gmail unter «Gesendet». Was bei der Praxis liegt, kannst du hier nicht mehr löschen.',
    },
    {
      name: 'Hinweise über Telegram', to: 'Telegram', active: telegramStatus().configured, state: telegramStatus().configured ? 'eingerichtet, nur für das erste Konto' : 'nicht eingerichtet',
      data: ['Kurze Hinweise, zum Beispiel dass es auffällige Werte gibt, dass der Wochenrückblick bereit ist oder dass ein Backup fehlgeschlagen ist. Bei Terminen Tag und Uhrzeit', 'Keine Messwerte, Namen oder Diagnosen'],
      when: first ? 'Automatisch, sobald es etwas zu melden gibt.' : 'Betrifft deine eigene Akte nicht.',
    },
    {
      name: 'Nach einer neuen Version suchen', to: 'GitHub (USA)', active: false, state: env('UPDATE_REPO') ? 'nur auf Knopfdruck eines Admins' : 'nicht eingerichtet',
      data: ['Keine Daten aus dem Portal. GitHub sieht wie bei jedem Abruf die Internetadresse des Portals'],
      when: 'Nur, wenn ein Admin auf «Nach neuer Version suchen» drückt.',
    },
    {
      name: 'Freigabe-Link', to: 'wer den Link hat', active: db.prepare('SELECT COUNT(*) AS n FROM shares WHERE revoked_at IS NULL AND expires_at > ?').get(Date.now()).n > 0,
      state: 'nur, wenn du einen erstellst',
      data: ['Die Abschnitte der Arzt-Zusammenfassung, die du auswählst, und dein Benutzername'],
      when: `Nur, wenn du einen Link erstellst und weitergibst. Er gilt höchstens ${MAX_DAYS} Tage, und du kannst ihn jederzeit widerrufen.`,
    },
    {
      name: 'Backup in einen Cloud-Speicher', to: 'den Anbieter des Speichers', active: !!env('RESTIC_PASSWORD') && !!env('RESTIC_REPOSITORY'),
      state: env('RESTIC_PASSWORD') && env('RESTIC_REPOSITORY') ? 'eingerichtet' : 'nicht eingerichtet',
      data: ['Alle Daten des Portals, verschlüsselt'],
      when: 'Automatisch, wenn es der Betreiber eingerichtet hat.',
    },
  ];
}

export function privacyView() {
  const backup = !!env('RESTIC_PASSWORD');
  return {
    operator: operator(),
    sections: [
      { title: 'Was gespeichert wird', items: [
        'Was du einträgst oder hochlädst: Befunde, Messwerte, Diagnosen, Medikamente, Impfungen, Termine, Befinden, Ziele, Notfallangaben und Profil',
        'Was du importierst, zum Beispiel aus Apple Health oder Yazio',
        'Benutzername, letzte Anmeldung, deine Zustimmungen, eine Wiederherstellungs-E-Mail falls hinterlegt und ein Prüfwert deines Passworts, nicht das Passwort selbst',
        'Ein Protokoll der Änderungen und je KI-Aufruf Zeitpunkt, Zweck und Kosten, ohne Inhalt',
      ] },
      { title: 'Wo es liegt', items: [
        'Auf dem Rechner, auf dem der Betreiber das Portal laufen lässt. Das kann auch ein gemieteter Server sein',
        'Die Datenbank, Befunddateien, Bilder und der Gmail-Zugang sind mit dem Schlüssel des Betreibers verschlüsselt. Ohne diesen Schlüssel bleiben die Werte unlesbar',
        'Ein Cookie hält dich bis zu 7 Tage angemeldet. Das Portal nutzt keine Werbung und keine Besucherzählung',
      ] },
      { title: 'Wer es sehen kann', items: [
        'Du, und wem du es unter «Familie» erlaubst',
        'Wer den Rechner oder das Backup verwaltet, kann die Daten technisch lesen. Das gilt auch für den Betreiber',
        'Admins sehen Benutzernamen, letzte Anmeldung und KI-Kosten. Setzt ein Admin dein Passwort zurück, könnte er sich in deinem Konto anmelden. Du merkst es, weil dein Passwort dann nicht mehr gilt',
      ] },
      { title: 'Wie lange es bleibt', items: [
        'Bis du dein Konto selbst löschst oder ein Admin es auf deinen Wunsch löscht. Das erste Konto bleibt. Dann verschwinden auch alle Befunde',
        'Das Löschen eines Kontos bleibt mit dem Benutzernamen im Protokoll des Admins',
        backup
          ? 'In Backups bleibt Gelöschtes länger: aufbewahrt werden 14 Tagesstände und 8 Wochenstände, also rund zwei Monate. War der Rechner länger aus, auch länger'
          : 'Ein automatisches Backup ist zurzeit nicht eingerichtet',
      ] },
      { title: 'Was du tun kannst', items: [
        'Einträge selbst ansehen, ändern und löschen, Befunde als PDF speichern',
        'Die eigenen Daten als Datei exportieren, Sitzungen sehen und beenden, das eigene Konto löschen',
        'Die Zustimmung zur KI hier jederzeit zurückziehen. Was schon gesendet wurde, lässt sich damit nicht zurückholen',
        'Für Auskunft, Berichtigung oder Löschung den Betreiber fragen',
      ] },
    ],
    ways: ways(),
  };
}

// Nach accountRoutes einbinden: dort steht die Prüfung auf Admin-Rechte für alles unter /api/admin
export function privacyRoutes(app) {
  app.get('/api/privacy', (req, res) => res.json(privacyView()));
  app.get('/api/admin/operator', (req, res) => res.json(operator()));
  app.put('/api/admin/operator', express.json({ limit: '2kb' }), (req, res) => {
    const clean = (s) => String(s ?? '').normalize('NFC').replace(/[\s\p{Cc}]+/gu, ' ').trim();
    const name = clean(req.body?.name);
    const contact = clean(req.body?.contact);
    if (name.length > 80 || contact.length > 200) return res.status(400).json({ error: 'Der Name darf höchstens 80 und der Kontakt höchstens 200 Zeichen haben.' });
    db.prepare('UPDATE portal_settings SET operator_name = ?, operator_contact = ? WHERE id = 1').run(name || null, contact || null);
    res.json(operator());
  });
}
