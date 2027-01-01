# Architektur, wie sie vorgefunden wurde

Stand vor diesem Auftrag: `6569991`, dazu die Zusammenführung vom 1. Januar 2027.

- **Ein Prozess.** Express liefert Oberfläche und API aus und greift direkt auf SQLite zu. Kein Redis, keine Warteschlange, kein zweiter Datenbank-Server.
- **Trennung der Personen in der Datenbankschicht.** Persönliche Tabellen stehen in `PERSONAL` (`src/db.js`). Gelesen wird über temporäre Sichten, die nur die aktuelle Person zeigen. `test/persons.test.js` ruft jeden API-Weg mit fremden Kennungen auf.
- **Anmeldung.** bcrypt mit Kosten 12, Passkeys, Sitzungs-Cookie für sieben Tage, Sperre nach Fehlversuchen (`src/server.js`, `src/passkeys.js`, `src/protection.js`).
- **Backup als zweiter Container** mit restic. Er braucht dasselbe Volume und passt deshalb nicht zu Hostern mit einem Volume je Dienst.
- **Apple-Import** über einen einzigen Schlüssel in der `.env` (`IMPORT_TOKEN`), ohne Verlauf, ohne Geräte.
- **Einrichtung** über `.env` und Kommandozeile.

## Technische Schulden

| Punkt | Folge | Umgang |
| --- | --- | --- |
| `src/server.js` enthält viele Wege in einer Datei | schwer zu überblicken | neue Teile in eigene Dateien, kein Umbau auf Vorrat |
| Aufbau der Datenbank in `db.js` ohne Nummern | Umbauten waren nicht nachvollziehbar | ab Version 1 nummeriert in `src/migrations.js` |
| Zwei Importwege für Apple | doppelte Logik | beide speichern jetzt über `storeImport` in `src/health-import.js` |
| Oberfläche ist ein grosses Paket | erster Aufruf lädt alles | unkritisch, Vite warnt beim Bauen. Aufteilen, falls es auf langsamen Handys stört |
| Node 22 | Unterstützung endet am 30. April 2027 | GSP-103 |
