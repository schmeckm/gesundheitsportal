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

`node scripts/benchmark.mjs 30`, `365` und `1825`. 24 Messwerte pro Tag, dazu zwei Laborwerte im Monat. Gemessen auf einem Linux-Rechner mit Node 22, ganzer Prozess ausserhalb von Docker. Beim Hoster sind die Zeiten länger.

| | 30 Tage | 1 Jahr | 5 Jahre |
| --- | --- | --- | --- |
| Start, leer | 1580 ms | 1603 ms | 1559 ms |
| Leerlauf, MB | 117 | 116 | 113 |
| Rechenzeit im Leerlauf | 0 ms in 10 s | 100 ms in 10 s | 10 ms in 10 s |
| Anmelden | 350 ms, danach 118 MB | 365 ms, danach 96 MB | 363 ms, danach 115 MB |
| Gesamten Zeitraum importieren | 17 ms, danach 118 MB | 183 ms, danach 109 MB | 856 ms, danach 151 MB |
| Sieben Tage importieren | 4 ms, danach 119 MB | 7 ms, danach 109 MB | 3 ms, danach 148 MB |
| Übersicht laden, sieben Abfragen | 23 ms, danach 132 MB | 79 ms, danach 143 MB | 307 ms, danach 209 MB |
| Bericht (Chronologie) | 3 ms, danach 132 MB | 10 ms, danach 143 MB | 34 ms, danach 209 MB |
| Backup erstellen | 548 ms, danach 134 MB | 590 ms, danach 144 MB | 793 ms, danach 207 MB |
| Backup, MB | 0,0 | 0,3 | 1,5 |
| Backup zurückholen, ohne Neustart | 540 ms | 568 ms | 713 ms |
| Start mit Daten | 833 ms | 839 ms | 835 ms |
| Datenbank, MB | 1,2 | 3,3 | 15,7 |
| Speicher am Ende, MB | 109 | 144 | 207 |
| Höchststand, MB | 197 | 209 | 273 |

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
| Bestehendes Volume nach neuem Abbild | Anmeldung weiter möglich, kein erzwungener Passwortwechsel, Hinweis bleibt bestätigt |
| Neue Installation | erstes Anmelden verlangt Passwortwechsel |
| PWA-Dateien | Manifest und Service Worker werden ausgeliefert |
| 512 MB Limit | beide Prüfcontainer liefen, Leerlauf etwa 44 MiB |
