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
| Apple Health verbinden | `client/src/connect.jsx`, `client/src/apple-link.js` | Browser. Link in die App nicht auf einem iPhone |
| Einrichtung in acht Schritten | `src/setup.js`, `client/src/setup.jsx` | `test/setup.test.js`, Browser |
| Backup als Datei, Zurückholen | `src/portal-backup.js`, `src/restore-swap.js` | `test/portal-backup.test.js`, Browser, Container |
| Automatisches Backup mit restic | `src/backup.js` | Tests |
| Systemübersicht, Suche nach neuer Version | `src/operations.js`, `client/src/system.jsx` | `test/operations.test.js`, Browser |
| Sitzungen, Datenexport, Konto löschen | `src/my-data.js`, `client/src/my-data.jsx` | `test/my-data.test.js`, Browser |
| Installierbar auf Handy und Tablet | `client/public/`, [MOBILE.md](../MOBILE.md) | Dateien geprüft. Nicht auf einem echten Gerät installiert |
| Notfallblatt, Impfpass, Vorsorge, Termine, Ziele, Wochenrückblick | je eine Datei in `src/` | Tests |
