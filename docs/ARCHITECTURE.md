# Architektur

## Aufbau

- `client/`: React-Oberfläche, gebaut mit Vite nach `dist/`.
- `src/server.js`: Express-Server, Anmeldung, API und Auslieferung der Oberfläche.
- `src/db.js`: SQLite, personenbezogene Sichten und Schema.
- `src/migrations.js`: Versionsnummer in `PRAGMA user_version`. Version 1 ist der Stand, den `db.js` aufbaut.
- `src/boot.js`: Rechte abgeben und optionales JSON-Log.
- `data/` beziehungsweise `/data` im Container: Datenbank und Scans.

## Anmeldung und Konten

Das erste Konto entsteht nur, solange die Tabelle `users` leer ist. Danach gelten die Konten in der Datenbank. Neue Konten und der erste Admin erhalten ein Startpasswort-Verhalten: `must_change` zwingt zum eigenen Passwort. Passkeys bleiben ein zusätzlicher Anmeldeweg.

Der Einrichtungsassistent gilt nur für das erste Konto und nur bei einer neuen Installation. Bestehende Datenbanken werden beim Start als eingerichtet markiert.

## Import

Alle automatischen Quellen laufen über `POST /api/v1/import/:source` (`src/health-import.js`). Der Schlüssel gehört zu einem Gerät und einer Akte. Eine Sendung wird ganz oder gar nicht gespeichert, eine wiederholte ändert nichts. Der frühere Weg `POST /api/import/apple` mit `IMPORT_TOKEN` und der Datei-Import speichern in dieselbe Tabelle.

## Backup und Umzug

`src/portal-backup.js` schreibt Datenbank, Scans und Schlüssel in eine verschlüsselte Datei. Beim Zurückholen wird sie in einem Zwischenordner geprüft. `src/restore-swap.js` tauscht beim nächsten Start, bevor die Datenbank offen ist. `src/backup.js` mit restic bleibt als eigener Dienst.

## Betrieb

Docker Compose startet Portal und Backup. `docker-compose.single.yml` startet nur das Portal mit Volume `/data`. Der Prozess hört auf SIGTERM, schliesst Verbindungen und die Datenbank.

## Entscheidungen

1. [Ein Container mit SQLite](adr/0001-ein-container-mit-sqlite.md)
2. [Datenbank vorerst nicht verschlüsseln](adr/0002-datenbank-verschluesselung.md)
3. [Backup als eine Datei](adr/0003-backup-als-datei.md)
4. [Eine Quelle ist ein Eintrag](adr/0004-import-adapter.md)
5. [Startzugang aus der Installation](adr/0005-kein-offenes-ersteinrichten.md)
