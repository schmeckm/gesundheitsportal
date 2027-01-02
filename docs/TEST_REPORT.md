# Prüfbericht

Stand: 2. Januar 2027, nach der Zusammenführung mit `main`. Alle Werte und Konten sind erfunden.

## Tests

| Prüfung | Ergebnis |
| --- | --- |
| Server, 192 Tests | bestanden |
| Oberfläche, 53 Tests | bestanden |
| Durchlauf im Browser bei 390 und 1280 Pixeln (`test/e2e/portal.mjs`) | bestanden: Einrichtung, Import mit dem Schlüssel aus dem Link, Systemzustand, Backup herunterladen, einspielen und neu starten |
| `npm audit` ohne Entwicklungspakete, Server | keine Meldung |

## Messung

`node scripts/benchmark.mjs 30`, `365` und `1825`. 19 einzelne Messwerte pro Tag, dazu Schlaf, Blutdruck und Puls. Zwei Laborwerte im Monat. Gemessen auf einem Linux-Rechner mit Node 22, ganzer Prozess ausserhalb von Docker, Datenbank verschlüsselt. Beim Hoster sind die Zeiten länger.

| | 30 Tage | 1 Jahr | 5 Jahre |
| --- | --- | --- | --- |
| Start, leer | 1260 ms | 1252 ms | 1250 ms |
| Leerlauf, MB | 130 | 133 | 129 |
| Rechenzeit im Leerlauf | 100 ms in 10 s | 100 ms in 10 s | 100 ms in 10 s |
| Anmelden | 355 ms | 349 ms | 353 ms |
| Gesamten Zeitraum importieren | 18 ms | 150 ms | 839 ms |
| Sieben Tage importieren | 4 ms | 4 ms | 3 ms |
| Übersicht laden, sieben Abfragen | 18 ms | 75 ms | 334 ms |
| Bericht (Chronologie) | 3 ms | 7 ms | 24 ms |
| Backup erstellen | 27 ms | 82 ms | 318 ms |
| Backup, MB | 0,5 | 1,8 | 7,7 |
| Backup prüfen und vormerken | 26 ms | 54 ms | 207 ms |
| Start mit Daten, samt Einspielen | 942 ms | 911 ms | 977 ms |
| Datenbank, MB | 1,0 | 3,0 | 16,0 |
| Höchststand, MB | 134 | 164 | 230 |

Ein Bericht als PDF und das Auslesen von Befunden sind nicht gemessen.

## Container mit 512 MB und einem Kern

Abbild `portal`, AMD64, nur lesbares Dateisystem, ohne Rechte.

| Prüfung | Ergebnis |
| --- | --- |
| Grösse des Abbilds | 373 MB |
| Bereit nach | 2,5 Sekunden |
| Leerlauf | 52 MB |
| Anhalten | 0,16 Sekunden, Code 0, nie zu wenig Speicher |
| Neu angelegter Container mit demselben Volume | Anmeldung geht weiter |

## Szenarien aus dem Auftrag

| Szenario | Nachweis |
| --- | --- |
| Neue Installation, Einrichtung | `test/setup.test.js`, Browser |
| An- und Abmelden, Passwort, Sitzungen, fremder Zugriff | `test/server.test.js`, `test/account.test.js`, `test/persons.test.js` |
| Import: falscher Schlüssel, doppelt, lange Zeiträume, zu gross, unterbrochen, falsche Einheit, Zeitzone | `test/import-devices.test.js`, `test/apple-auto.test.js`, `test/health-import.test.js` |
| Neustart, neu angelegter Container, Umbau der Datenbank | `test/operations.test.js`, Container, `tests.yml` |
| Backup und Einspielen | `test/restore.test.js`, `test/backup.test.js`, Browser |
| Update und Rückweg | `test/docker/update-test.sh`, läuft auf GitHub |
| Handy | Browser mit 390 Pixeln, kein echtes Gerät |

## Nicht geprüft

Echtes iPhone und Health Auto Export, dieser Stand auf Railway, Synology, Raspberry Pi und ARM64, S3 als Ziel für das Backup, echte KI, Gmail und Telegram.

## Frühere Prüfung: Zusammenführung

## Automatische Tests vor der Ersteinrichtung

| Prüfung | Ergebnis |
| --- | --- |
| Server-Tests unter Linux mit Node 22 und restic 0.20.0 | zuerst 163, nach der Ersteinrichtung 165 bestanden, 0 fehlgeschlagen |
| Oberflächen-Tests unter Linux | 33 bestanden |
| React-Build | erfolgreich, auch im Docker-Build |
| Docker-Ziel `portal` | gebaut |
| Docker-Ziel `backup` | gebaut |

Unter Windows ist `npm test` kein verlässliches Ergebnis, weil Kindprozesse und SQLite-Dateisperren abweichen.

### Installation

| Prüfung | Ergebnis |
| --- | --- |
| Frischer Container, `/healthz` und `/readyz` | erreichbar, danach `healthy` |
| Anmeldung mit Startkonto | erfolgreich |
| Manueller Wert und Apple-Import | gespeichert, erneuter Import verdoppelt den Tageswert nicht |
| Neustart und neu angelegter Container mit demselben Volume | Anmeldung, Hinweis und Werte bleiben |
| Weiteres Konto | Startpasswort, Sperre vor dem Wechsel, eigenes Passwort |
| Familienakte | angelegt |
| Datenbank von Version 0 | Kopie unter `vor-update/`, danach Version 1 |
| Speicher im Leerlauf | etwa 45 MiB |

### Nach der Ersteinrichtung

| Prüfung | Ergebnis |
| --- | --- |
| Server-Tests inklusive `test/setup.test.js` | 165 bestanden, 0 fehlgeschlagen |
| Oberflächen-Tests | 33 bestanden |
| Native Branch, Server-Tests unter Linux mit Node 22 und restic 0.20.0 | 167 bestanden, 0 fehlgeschlagen |
| Passwort vergessen, Server-Tests unter Linux mit Node 22 und restic 0.20.0 | 168 bestanden, 0 fehlgeschlagen |
| Passwort vergessen, Oberflächen-Tests | 35 bestanden |
| Passwort vergessen, React-Build | erfolgreich |
| Native Branch, Oberflächen-Tests | 35 bestanden |
| Native Branch, React-Build | erfolgreich |
| Native Branch, Capacitor-Projekte | `ios/` und `android/` erzeugt, Plugin `portal-health` eingebunden |
| Native Geräte-Build und echte HealthKit- oder Health-Connect-Daten | hier nicht möglich, es fehlen Xcode sowie Android-SDK und JDK 17 |
| Bestehendes Volume nach neuem Abbild | Anmeldung weiter möglich, kein erzwungener Passwortwechsel, Hinweis bleibt bestätigt |
| Neue Installation | erstes Anmelden verlangt Passwortwechsel |
| PWA-Dateien | Manifest und Service Worker werden ausgeliefert |
| 512 MB Limit | beide Prüfcontainer liefen, Leerlauf etwa 44 MiB |
