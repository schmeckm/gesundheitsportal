# Backup und Wiederherstellen

Deine Daten liegen nur bei dir. Geht das Gerät kaputt und es gibt kein Backup, sind sie weg.

> **Du brauchst immer zwei Dinge: das Backup und den `APP_ENCRYPTION_KEY`.** Ohne den Schlüssel lässt sich kein Backup öffnen, von niemandem. Bewahre ihn getrennt auf, am besten in einem Passwort-Manager.

## Backup als Datei

1. Als Admin im Benutzermenü «KI», «Einstellungen» öffnen.
2. Unter «Backup als Datei» auf «Backup herunterladen» klicken.
3. Die Datei `heimakte-backup.zip` auf einem anderen Gerät speichern. Datenbank und Scans darin sind verschlüsselt.

## Wiederherstellen oder umziehen

1. Das Portal am neuen Ort mit **demselben** `APP_ENCRYPTION_KEY` [einrichten](INSTALLATION.md).
2. Am selben Ort wie oben bei «Backup einspielen» die Datei wählen. Das Portal prüft sie. Ist sie beschädigt, ändert sich nichts.
3. Das Portal neu starten. Danach gelten die Konten und Passwörter aus dem Backup.
4. Passkeys gelten nur für die alte Adresse. Richte sie neu ein, ebenso die Verbindung in Health Auto Export.

Der Stand von vorher bleibt im Datenordner unter `vor-wiederherstellung-…` liegen und braucht Platz.

## Automatisches Backup

Der Backup-Dienst sichert jeden Tag und prüft sich selbst, siehe README, [Backup](../README.md#backup). Dafür brauchst du zusätzlich das `RESTIC_PASSWORD`.

## Nach einem misslungenen Update

Vor jedem Umbau der Datenbank legt das Portal eine Kopie unter `vor-update/` an und behält die letzten zwei. Siehe [UPDATE_GUIDE.md](UPDATE_GUIDE.md).
