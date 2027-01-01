# Prüfbericht

Stand: 1. Januar 2027. Alle Werte und Konten der Installationsprüfung sind erfunden.

## Automatische Tests vor der Ersteinrichtung

| Prüfung | Ergebnis |
| --- | --- |
| Server-Tests unter Linux mit Node 22 und restic 0.20.0 | zuerst 163, nach der Ersteinrichtung 165 bestanden, 0 fehlgeschlagen |
| Oberflächen-Tests unter Linux | 33 bestanden |
| React-Build | erfolgreich, auch im Docker-Build |
| Docker-Ziel `portal` | gebaut |
| Docker-Ziel `backup` | gebaut |

Unter Windows ist `npm test` kein verlässliches Ergebnis, weil Kindprozesse und SQLite-Dateisperren abweichen.

## Installation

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

## Nach der Ersteinrichtung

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
