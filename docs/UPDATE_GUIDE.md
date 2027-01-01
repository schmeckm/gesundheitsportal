# Aktualisieren

Das Portal aktualisiert sich nie von selbst. Du entscheidest, wann.

**Nachsehen:** Benutzermenü, «System und Backup», «Nach neuer Version suchen». Was neu ist, steht im Benutzermenü unter «Version».

**Vorher immer:** ein [Backup herunterladen](BACKUP_RESTORE.md).

| Wo läuft es? | So geht das Update |
| --- | --- |
| Railway | Beim Portal auf die drei Punkte, «Redeploy» |
| Synology | Container Manager, «Projekt», gesundheitsportal, «Aktion», «Erstellen» |
| Raspberry Pi, eigener Server | `docker compose pull && docker compose up -d` |
| PC mit Windows | `.\update.cmd` im Projektordner. Das Skript sichert vorher selbst |

Deine Daten und Einstellungen bleiben. Muss die Datenbank umgebaut werden, macht das Portal vorher eine Kopie und baut ganz oder gar nicht um.

## Zurück zur alten Version

- **Ohne Umbau der Datenbank:** die alte Nummer statt `latest` eintragen, zum Beispiel `:0.7`, und neu starten.
- **Mit Umbau:** Die alte Version startet dann nicht und sagt das im Log. Installiere sie neu und hole das Backup von vor dem Update zurück.

## Versionsnummern

`0.7.1` behebt Fehler, `0.8` bringt Neues, `1.0` ist die erste Version, die für alle freigegeben ist. Wer nichts riskieren will, trägt eine feste Nummer statt `latest` ein.
