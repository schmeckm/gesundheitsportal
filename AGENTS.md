# Gesundheitsportal

Persönliches, selbst gehostetes Gesundheitsportal. React und Vite im Ordner `client`, Express und SQLite unter `src`.

## Regeln

- Bestehende Funktionen nicht neu bauen. Änderungen klein halten und vorhandene Wege wiederverwenden.
- Keine echten Gesundheitsdaten, Passwörter oder Schlüssel in Tests, Logs, Dokumentation oder Commits.
- `.env` nie lesen, um Geheimnisse auszugeben, und nie committen.
- Nicht nach `main` mergen, keine Releases veröffentlichen und nichts in Produktion ausrollen, solange das nicht ausdrücklich verlangt ist.
- Datenbankänderungen nur über `src/migrations.js` ergänzen. Bestehende Einträge nicht umschreiben. Vor einem Umbau legt `prepare()` eine Kopie an.
- Neue Tabellen mit persönlichen Daten gehören in `PERSONAL` in `src/db.js`.
- Der automatische Apple-Import über Health Auto Export bleibt erhalten.

## Prüfen

Node.js 24 verwenden. Auf diesem Windows-Rechner liegt es unter dem nvm-Pfad, nicht zwingend auf dem Standard-PATH.

```
npm test
npm test --prefix client
npm run build --prefix client
```

Die Server-Tests sind unter Linux zuverlässiger. Unter Windows können Kindprozesse und Dateisperren die Suite verfälschen.

## Stand

Siehe `docs/PROJECT_STATUS.md`.
