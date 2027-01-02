# Aktualisieren

Das Portal aktualisiert sich nie von selbst. Du entscheidest, wann.

**Nachsehen:** Benutzermenü, «Systemzustand», «Nach neuer Version suchen». Der Knopf erscheint, wenn `UPDATE_REPO` gesetzt ist. Was neu ist, steht im Benutzermenü unter «Version».

**Vorher immer:** ein [Backup herunterladen](BACKUP_RESTORE.md).

| Wo läuft es? | So geht das Update |
| --- | --- |
| Railway | neuen Stand ausrollen |
| Synology, Raspberry Pi, eigener Server | im Projektordner `git pull`, dann denselben `docker compose … up -d --build` wie bei der Installation |
| PC mit Windows | `.\update.cmd` im Projektordner. Das Skript sichert vorher selbst |

Deine Daten und Einstellungen bleiben. Muss die Datenbank umgebaut werden, macht das Portal vorher eine Kopie und baut ganz oder gar nicht um.

## Zurück zur alten Version

- **Ohne Umbau der Datenbank:** den früheren Stand auschecken und neu bauen.
- **Mit Umbau:** Die alte Version startet dann nicht und sagt das im Log. Installiere sie neu und hole das Backup von vor dem Update zurück.

## Versionsnummern

`0.8.1` behebt Fehler, `0.9` bringt Neues, `1.0` ist die erste Version, die für alle freigegeben ist.
