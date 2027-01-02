# Änderungen

Die Liste für alle Versionen steht in `src/changes.json` und erscheint im Portal unter «Version». Hier nur, was beim Betrieb wichtig ist.

## 0.8 (noch nicht veröffentlicht)

- **Datenbank:** Umbau auf Stand 11 (`src/migrations.js`). Vorher entsteht von selbst eine Kopie unter `vor-update/`. Zurück zu einer älteren Version geht danach nur mit dieser Kopie oder einem Backup.
- **Neu:** `POST /api/v1/import/health-auto-export` mit einem Schlüssel je Gerät. `IMPORT_TOKEN`, der Schlüssel aus den Einstellungen und `/api/import/apple` bleiben gültig.
- **Neu:** `UPDATE_REPO`, damit ein Admin auf Klick nach einer neuen Version suchen kann. Leer heisst: keine Suche.
- **Behoben:** Die gewählte helle oder dunkle Ansicht gilt schon beim Laden der Seite. Die Sicherheitsregel des Portals hatte das kleine Skript dafür gesperrt.
