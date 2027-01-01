# Projektstand

Stand: 1. Januar 2027. Branch: `integration/health-platform-mvp`. Nicht nach `main` gemerged.

## Ausgangslage

Die frühere Einschätzung stimmt weiterhin:

- `origin/main` steht auf `6569991626c08bfed5d67bd2b189102b91527fac`.
- React 19, Vite 8, Node.js, Express 5, SQLite mit better-sqlite3, Docker Compose.
- Apple Health Auto Export, mehrere Konten, Verwaltung und Passkeys sind vorhanden.
- Pull Request 63 von `claude/project-thread-awjfjo` war offen und ist in den Integrationsbranch übernommen.
- `claude/project-thread-rrtarr` war nicht gemerged und ist ebenfalls übernommen.

## Phasen

| Phase | Stand |
| --- | --- |
| 1 Zusammenführung | Beide Zweige sind im Integrationsbranch. Keine Textkonflikte. |
| 2 Prüfung | Server-Tests, Oberflächen-Tests, React-Build, Docker-Abbilder, Migration, Speicher, Anmeldung, Konten und Apple-Import mit erfundenen Daten geprüft. |
| 3 Dokumentation | Diese Dateien und die Cursor-Regel sind angelegt. |
| 4 Ersteinrichtung | Erstes Konto muss das Passwort wechseln. Assistent für Profil, optionales Alltagskonto und weitere Personen. Wiederholte Anlage ist gesperrt. |
| 5 Günstiges Hosting | Railway-Vorlage, Einzelcontainer, Erststart-Skript, Messung und Kostenschätzung. Nicht ausgerollt. |
| 6 Handy | Installierbare PWA. Capacitor, Kopplung, HealthKit und Health Connect sind vorbereitet, native Projekte sind noch nicht gebaut. |

## Bewusst offen

- Kein Merge nach `main`.
- Keine Veröffentlichung und kein Produktions-Deployment.
- Native iOS- und Android-Projekte brauchen die jeweiligen SDKs und sind hier nicht erzeugt.
- HealthKit und Health Connect sind beschrieben, aber noch nicht nativ angebunden. Health Auto Export bleibt der bestehende Weg.
