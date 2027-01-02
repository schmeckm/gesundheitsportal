# Architektur

## Name und Zeichen

Die Oberfläche und die Apps heissen Heimakte. Repository, Paketname und Server bleiben Gesundheitsportal. Das Zeichen ist ein weisses Haus mit Aktenlinien auf Schweizer Rot `#c41e2a`, Datei `client/public/icons/logo.png`.

## Aufbau

- `client/`: React-Oberfläche, gebaut mit Vite nach `dist/`.
- `src/server.js`: Express-Server, Anmeldung, API und Auslieferung der Oberfläche.
- `src/db.js`: SQLite, personenbezogene Sichten und Schema.
- `src/migrations.js`: Versionsnummer in `PRAGMA user_version`. Version 1 ist der Stand, den `db.js` aufbaut. Version 2 ergänzt die Wiederherstellungs-E-Mail und die Tabelle `password_resets`. Version 3 speichert den Schlüssel für Health Auto Export aus den Einstellungen. Version 4 speichert den KI-Schlüssel aus den Einstellungen. Version 9 speichert die Länge der KI-Antwort. Version 10 speichert die eigene Bandbreite der Ernährung und die Tipps zum Abnehmen.
- `src/boot.js`: Rechte abgeben und optionales JSON-Log.
- `data/` beziehungsweise `/data` im Container: Datenbank und Scans.
- `ios/`, `android/`, `plugins/portal-health/`: native Hülle und Zugriff auf HealthKit beziehungsweise Health Connect.

```mermaid
flowchart TB
  subgraph Geraete[Geräte]
    Browser[Browser oder PWA]
    App[Heimakte-App]
    HAE[Health Auto Export]
  end
  subgraph Server[Eigener Server]
    Portal[Express und Oberfläche]
    DB[(SQLite)]
    Scans[Scans]
  end
  Browser --> Portal
  App -->|lädt dasselbe Portal| Portal
  App -->|POST /api/import/health mit Sitzung| Portal
  HAE -->|POST /api/import/apple mit IMPORT_TOKEN| Portal
  Portal --> DB
  Portal --> Scans
```

Die Gesundheitsdaten liegen auf dem Server. Die App merkt sich nur die Server-Adresse und die Sitzung. Der Service Worker der PWA speichert nur die Oberfläche.

## Anmeldung und Konten

Das erste Konto entsteht nur, solange die Tabelle `users` leer ist. Danach gelten die Konten in der Datenbank. Neue Konten und der erste Admin erhalten ein Startpasswort-Verhalten: `must_change` zwingt zum eigenen Passwort. Passkeys bleiben ein zusätzlicher Anmeldeweg.

Passwort vergessen: `POST /api/password/forgot` und `POST /api/password/recover` ohne Sitzung. Der Code liegt nur als Hash in `password_resets` und geht an die hinterlegte Wiederherstellungs-E-Mail, wenn das erste Konto Gmail-Versand erlaubt. Admins setzen Passwörter weiter in der Verwaltung zurück. `src/recover.js` setzt das erste Konto zurück, wenn niemand mehr hineinkommt. Die Gesundheitsdaten bleiben dabei unverändert.

Der Einrichtungsassistent gilt nur für das erste Konto und nur bei einer neuen Installation. Bestehende Datenbanken werden beim Start als eingerichtet markiert.

## Import

Health Auto Export sendet Tageswerte an `POST /api/import/apple` mit dem Import-Schlüssel. Admins schalten den Weg im Benutzermenü unter Einstellungen ein; der Schlüssel liegt dann verschlüsselt in der Datenbank. Ein Eintrag `IMPORT_TOKEN` in der `.env` gilt weiter, solange in den Einstellungen kein eigener Schlüssel steht. Der Datei-Import bleibt daneben bestehen. Die native App liest HealthKit oder Health Connect und sendet dasselbe Tagesformat an `POST /api/import/health` mit der Sitzung. Die PWA ändert den Schlüsselweg nicht. Die native App kommt nach diesem Stand.

Gmail liest das Postfach erst, wenn die angemeldete Person «Aus Gmail» öffnet. Die Suche gilt Anhängen zu Labor, Arztbrief, Spital und Radiologie. Google durchsucht dabei auch den Mailtext, das Portal holt den Text aber nicht ab. «Ansehen» holt einen Anhang nur zur Anzeige, ohne ihn zu speichern und ohne die KI. Importiert wird nur, was angekreuzt ist. Eine hinterlegte Wiederherstellungs-E-Mail durchsucht kein Postfach.

Vor dem Auslesen schätzt `POST /api/documents/estimate` und `GET /api/documents/:id/estimate` die Kosten aus Modellpreis, Seitenzahl oder Dateigrösse. Die Anthropic-API wird dafür nicht aufgerufen.

Beim Abnehmziel vergleicht `src/lose.js` die Ernährung mit der eigenen Bandbreite und zeigt den Teller. Richtwerte für Energie, Eiweiss, Fett und Kohlenhydrate können aus Gewicht, Ziel, Alltagsbewegung und Eiweiss-Faktor gerechnet werden. Mit Grösse, Alter und Geschlecht gilt Mifflin-St. Jeor, sonst eine Gewichts-Faustformel. Die Lage zur Bandbreite steht auf der Ernährungskarte und auf der Zeitachse. Tipps zum Abnehmen gehen erst nach Klick an die Anthropic-API. Akte fragen bekommt die Ernährungswerte weiter nicht von selbst.

## Installation

Zuerst das Portal starten: Docker Compose auf dem Server, Docker Desktop unter Windows oder `npm start` ohne Docker. Danach im Browser die Adresse öffnen. Für die native App `npm run cap:sync`, das Projekt in Xcode oder Android Studio öffnen, auf dem Gerät die Server-Adresse eintragen. Schritte: [README.md](../README.md#installation-auf-dem-server) und [MOBILE.md](MOBILE.md).

## Betrieb

Docker Compose startet Portal und Backup. `docker-compose.single.yml` startet Portal und Backup mit Volume `/data`. Die Datenbank ist mit SQLCipher und `APP_ENCRYPTION_KEY` verschlüsselt. Der Prozess hört auf SIGTERM, schliesst Verbindungen und die Datenbank.
