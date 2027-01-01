# Änderungen

Die Liste für alle Versionen steht in `src/changes.json` und erscheint im Portal unter «Version». Hier nur, was beim Betrieb wichtig ist.

## 0.7 (noch nicht veröffentlicht)

- **Datenbank:** Umbau auf Stand 2 (`src/migrations.js`). Vorher entsteht von selbst eine Kopie unter `vor-update/`. Zurück zu einer älteren Version geht danach nur mit dieser Kopie oder einem Backup.
- **Neu:** `POST /api/v1/import/health-auto-export` mit einem Schlüssel je Gerät. `IMPORT_TOKEN` und `/api/import/apple` bleiben gültig.
- **Neu:** Backup als Datei, Zurückholen im Browser. Danach startet das Portal neu, der Container braucht `restart: unless-stopped`.
- **Neu:** `APP_PASSWORD_RESET`, `UPDATE_REPO`, `LOG_FORMAT`. `APP_ENCRYPTION_KEY` ist bei neuen Installationen freiwillig.
- **Docker:** kleineres Abbild, Gesundheitsprüfung, sauberes Anhalten, `PORT` frei wählbar.
