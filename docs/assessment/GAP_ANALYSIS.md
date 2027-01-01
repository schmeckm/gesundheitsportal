# Lückenliste

Stand nach der Umsetzung, 1. Januar 2027. **Umgesetzt** nur, wenn ein Test oder eine Messung es zeigt. **Zu prüfen** heisst: gebaut, aber hier nicht prüfbar.

| Anforderung | Stand | Beleg oder Lücke |
| --- | --- | --- |
| **Docker** | | |
| Mehrstufiger Bau, kleines Abbild, kein root | Umgesetzt | `Dockerfile`, 341 MB, läuft als Benutzer 1000 |
| AMD64 | Umgesetzt | gebaut und gestartet |
| ARM64 | Zu prüfen | `release.yml` baut dafür, hier kein ARM-Gerät |
| Reproduzierbar | Teilweise | Pakete über Lockfiles fest. Das Basis-Abbild ist nicht auf eine Prüfsumme festgelegt, damit Sicherheits-Updates ankommen |
| `/data`, Umbauten mit Nummer, Kopie davor | Umgesetzt | `src/migrations.js`, `test/operations.test.js` |
| Anhalten, `/healthz`, `/readyz`, `PORT` | Umgesetzt | `src/server.js`, Container |
| Log ohne Gesundheitsdaten | Umgesetzt | `LOG_FORMAT=json` in `src/boot.js` |
| **Installation** | | |
| Railway | Teilweise | Vorlage beschrieben in [RAILWAY_SETUP.md](../RAILWAY_SETUP.md). Anlegen braucht ein Railway-Konto und ein öffentliches Abbild |
| NAS, Raspberry Pi, PC | Zu prüfen | `deploy/docker-compose.yml`, geht nach der ersten Veröffentlichung |
| HTTPS bei einem Anbieter | Zu prüfen | nichts ausgerollt |
| **Einrichtung** | | |
| Acht Schritte, unterbrechen, überspringen | Umgesetzt | `test/e2e/portal.mjs` |
| Kein Fremder kann das Portal übernehmen | Umgesetzt | Konto entsteht nur aus den Startdaten der Installation, keine offene Registrierung |
| **Apple Health** | | |
| `POST /api/v1/import/health-auto-export` | Umgesetzt | `src/health-import.js` |
| Schlüssel je Gerät, erneuern, sperren | Umgesetzt | gespeichert wird nur die Prüfsumme |
| Wiederholte Sendung, Zeitzonen, Einheiten, alles oder nichts | Umgesetzt | `test/health-import.test.js`, `test/apple-auto.test.js` |
| Messwerte laut Auftrag | Zu prüfen | `src/body-values.js`. Mit * markierte Namen folgen der Schreibweise der App, stehen aber nicht in deren Anleitung |
| Keine doppelte Zählung über Geräte | Teilweise | Datei-Import wertet jede Stunde aus. Bei Tageswerten aus der App entscheidet Apple Health, welche Quelle zählt |
| Ursprünglicher Wert und Gerät | Umgesetzt | Spalten `raw_value`, `device` |
| Alle sechs Stunden | Zu prüfen | wird im Link vorbelegt, iOS garantiert keinen Takt |
| Eigene iPhone-App später | Umgesetzt | [ADR 4](../adr/0004-import-adapter.md) |
| **Sicherheit und Datenschutz** | | siehe [SECURITY_ASSESSMENT.md](SECURITY_ASSESSMENT.md) |
| Scans, Bilder, Zugänge verschlüsselt | Umgesetzt | `src/crypto.js` |
| Datenbank verschlüsselt | Fehlt | [ADR 2](../adr/0002-datenbank-verschluesselung.md), GSP-94 |
| Export, Löschen, Aufbewahrung, Sitzungen | Umgesetzt | `test/my-data.test.js` |
| Konto wiederherstellen | Umgesetzt | Admin setzt Passwörter zurück, erstes Konto über `APP_PASSWORD_RESET` (`src/setup.js`), `test/setup.test.js` |
| DSGVO und DSG | Teilweise | eingeordnet in [PRIVACY.md](../PRIVACY.md), nicht juristisch geprüft (GSP-98) |
| **Backup** | | |
| Ein Klick, Passwort, Prüfung, Zurückholen, anderer Anbieter | Umgesetzt | `test/portal-backup.test.js`, Container |
| Externer Speicher | Zu prüfen | restic mit S3 vorgesehen, nie mit echtem Speicher getestet |
| **Updates** | | |
| Version, Neuerungen, Suche auf Klick, Kopie, Rückweg | Umgesetzt | `src/operations.js`, `update.yml`. Rückweg nach einem Umbau nur mit Kopie oder Backup |
| Veröffentlichte Abbilder | Fehlt | wartet auf Freigabe |
| **Handy** | | |
| Handy und Desktop, hell und dunkel | Umgesetzt | Browser bei 390 und 1280 Pixeln |
| Installation auf iPhone und Android | Zu prüfen | keine echten Geräte |
| Bedienung mit Vorleseprogramm | Zu prüfen | Beschriftungen vorhanden, nicht mit VoiceOver getestet |
| **Systemseite** | Umgesetzt | `test/operations.test.js`. Kosten beim Anbieter kann das Portal nicht kennen, es zeigt Speicher und Rechenzeit |
| **Leistung unter 512 MB** | Umgesetzt | [TEST_REPORT.md](../TEST_REPORT.md) |
