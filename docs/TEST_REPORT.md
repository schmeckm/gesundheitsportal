# Prüfbericht

Stand: 1. Januar 2027. Alle Werte und Konten sind erfunden.

## Tests nach dem Ausbau

| Prüfung | Ergebnis |
| --- | --- |
| Server, 171 Tests | bestanden |
| Oberfläche, 35 Tests | bestanden |
| Durchlauf im Browser bei 390 und 1280 Pixeln (`test/e2e/portal.mjs`) | bestanden: Einrichtung mit Unterbruch, Import mit dem Schlüssel aus dem Link, Backup, Zurückholen mit Neustart, alles löschen |
| `npm audit`, Server und Oberfläche | keine Meldung |

## Messung

`node scripts/benchmark.mjs 30`, `365` und `1825`. 19 einzelne Messwerte pro Tag, dazu Schlaf, Blutdruck und Puls. Zwei Laborwerte im Monat. Gemessen auf einem Linux-Rechner mit Node 22, ganzer Prozess ausserhalb von Docker. Beim Hoster sind die Zeiten länger.

| | 30 Tage | 1 Jahr | 5 Jahre |
| --- | --- | --- | --- |
| Start, leer | 1399 ms | 1425 ms | 1352 ms |
| Leerlauf, MB | 110 | 111 | 112 |
| Rechenzeit im Leerlauf | 80 ms in 10 s | 80 ms in 10 s | 80 ms in 10 s |
| Anmelden | 375 ms, danach 89 MB | 359 ms, danach 91 MB | 359 ms, danach 91 MB |
| Gesamten Zeitraum importieren | 18 ms, danach 90 MB | 176 ms, danach 103 MB | 842 ms, danach 143 MB |
| Sieben Tage importieren | 5 ms, danach 90 MB | 6 ms, danach 102 MB | 4 ms, danach 141 MB |
| Übersicht laden, sieben Abfragen | 23 ms, danach 104 MB | 86 ms, danach 137 MB | 299 ms, danach 201 MB |
| Bericht (Chronologie) | 3 ms, danach 105 MB | 9 ms, danach 137 MB | 34 ms, danach 201 MB |
| Backup erstellen | 531 ms, danach 107 MB | 603 ms, danach 138 MB | 797 ms, danach 207 MB |
| Backup, MB | 0,0 | 0,3 | 1,5 |
| Backup zurückholen, ohne Neustart | 534 ms | 572 ms | 680 ms |
| Start mit Daten | 832 ms | 840 ms | 813 ms |
| Datenbank, MB | 1,2 | 3,3 | 15,7 |
| Speicher am Ende, MB | 107 | 138 | 207 |
| Höchststand, MB | 170 | 202 | 269 |

Ein Bericht als PDF und das Auslesen von Befunden sind nicht gemessen.

## Container mit 512 MB und einem Kern

Abbild `portal`, AMD64, nur lesbares Dateisystem, ohne Rechte.

| Prüfung | Ergebnis |
| --- | --- |
| Grösse des Abbilds | 341 MB, zuvor 393 MB |
| Bereit nach | 2,4 Sekunden, einschliesslich Anlegen des Containers |
| Leerlauf | 44 MB |
| 36 500 Werte in einer Sendung (1,6 MB) | gespeichert |
| Backup und Zurückholen | ein Neustart durch Docker, danach alle Werte da |
| Zu wenig Speicher | nie |
| Anhalten | 0,13 Sekunden, Code 0 |
| Volume, das root gehört, mit `PORT=8123` | startet |

## Szenarien aus dem Auftrag

| Szenario | Nachweis |
| --- | --- |
| Neue Installation, Einrichtung | `test/setup.test.js`, Browser |
| An- und Abmelden, Passwort ändern und vergessen, Sitzungen, fremder Zugriff | `test/server.test.js`, `test/setup.test.js`, `test/my-data.test.js`, `test/persons.test.js` |
| Import: falscher Schlüssel, doppelt, lange Zeiträume, zu gross, unterbrochen, falsche Einheit, Zeitzone | `test/health-import.test.js`, `test/apple-auto.test.js` |
| Neustart, neu angelegter Container, Umbau der Datenbank | `test/operations.test.js`, Container, `tests.yml` |
| Backup und Zurückholen | `test/portal-backup.test.js` |
| Update und Rückweg | `test/docker/update-test.sh`, läuft auf GitHub |
| Handy | Browser mit 390 Pixeln, kein echtes Gerät |

## Nicht geprüft

Echtes iPhone und Health Auto Export, Railway, HTTPS beim Hoster, Synology, Raspberry Pi und ARM64, S3 als Ziel für das Backup, echte KI, Gmail und Telegram.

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
