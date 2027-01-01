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

Health Auto Export sendet Tageswerte an `POST /api/import/apple` mit `IMPORT_TOKEN`. Der Datei-Import bleibt daneben bestehen. Die PWA ändert diesen Weg nicht.

## Betrieb

Docker Compose startet Portal und Backup. `docker-compose.single.yml` startet nur das Portal mit Volume `/data`. Der Prozess hört auf SIGTERM, schliesst Verbindungen und die Datenbank.
