# Funktionen und wo sie stehen

Geprüft heisst: ein automatischer Test oder ein Durchlauf im Browser mit erfundenen Daten war erfolgreich.

| Funktion | Code | Nachweis |
| --- | --- | --- |
| Befunde hochladen, auslesen, prüfen | `src/extract.js`, `src/review.js`, `src/scans.js` | Tests, KI nachgestellt |
| Werte, Verläufe, Zusammenhänge | `src/trends.js`, `src/analysis.js`, `src/correlation.js` | Tests |
| Dr. Assistant, mehrere Anbieter, Kosten, Zustimmung | `src/assistant.js`, `src/providers.js`, `src/ai-costs.js`, `src/consent.js` | Tests, KI nachgestellt |
| Konten, Familie, zweiter Admin, Freigaben | `src/accounts.js`, `src/family.js`, `src/shares.js` | Tests |
| Passkeys | `src/passkeys.js` | Tests |
| Apple Health aus Datei | `src/apple-health.js` | Tests |
| Apple Health automatisch, je Gerät | `src/health-import.js`, `src/apple-auto.js`, `src/body-values.js` | Tests, Browser. Kein echtes iPhone |
| Apple Health verbinden | `client/src/apple-connect.jsx`, `client/src/apple-link.js` | Browser. Link in die App nicht auf einem iPhone |
| Einrichtungsassistent | `src/setup.js`, `client/src/setup.jsx` | `test/setup.test.js`, Browser |
| Backup als Datei, Einspielen | `src/backup-http.js` | `test/restore.test.js`, Browser |
| Automatisches Backup mit restic | `src/backup.js` | Tests |
| Systemzustand, Suche nach neuer Version | `src/operations.js`, `client/src/system.jsx` | `test/import-devices.test.js`, Browser |
| Sitzungen, Datenexport, Konto löschen | `src/account.js`, `client/src/account.jsx` | Tests |
| Installierbar auf Handy und Tablet | `client/public/`, [MOBILE.md](../MOBILE.md) | Dateien geprüft. Nicht auf einem echten Gerät installiert |
| Notfallblatt, Impfpass, Vorsorge, Termine, Ziele, Wochenrückblick | je eine Datei in `src/` | Tests |
