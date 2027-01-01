# Backup und Wiederherstellen

Deine Daten liegen nur bei dir. Geht das Gerät kaputt und es gibt kein Backup, sind sie weg.

## Backup herunterladen

1. Benutzermenü, «System und Backup».
2. Ein Backup-Passwort mit mindestens zwölf Zeichen ausdenken und zweimal eingeben.
3. «Backup herunterladen». Die Datei auf einem anderen Gerät speichern, zum Beispiel in iCloud Drive oder auf einem USB-Stick.

In der Datei ist alles: Werte, Scans, Konten und der Schlüssel für die Scans. Sie ist mit deinem Backup-Passwort verschlüsselt.

> **Schreib das Backup-Passwort auf.** Ohne es lässt sich die Datei nicht öffnen, von niemandem. Am besten in einen Passwort-Manager, nicht neben die Datei.

Nach 30 Tagen ohne Backup erinnert dich das Portal.

## Wiederherstellen oder umziehen

Das geht auch auf einem neuen Gerät oder bei einem anderen Anbieter.

1. Das Portal dort neu [installieren](INSTALLATION.md) und mit dem Startpasswort anmelden.
2. Benutzermenü, «System und Backup», «Backup zurückholen».
3. Datei wählen, Backup-Passwort eingeben, «Prüfen und ersetzen».
4. Das Portal prüft die Datei, startet neu und zeigt deine Daten. Melde dich mit deinem **alten** Passwort an.
5. Passkeys gelten nur für die alte Adresse. Richte sie neu ein, ebenso die Verbindung in Health Auto Export.

Ist die Datei beschädigt oder das Passwort falsch, ändert sich nichts. Der Stand von vorher bleibt ausserdem im Datenordner liegen (`vor-wiederherstellung-…`). Er braucht Platz. Die Seite «System und Backup» zeigt, wie viel noch frei ist.

Ein Backup aus einer neueren Version lässt sich in eine ältere nicht zurückholen. Aktualisiere zuerst das Portal.

## Automatisches Backup

Wer das Portal mit `docker-compose.yml` auf dem eigenen Rechner betreibt, kann zusätzlich jeden Tag automatisch sichern, siehe README, [Backup](../README.md#backup). **Wichtig:** Dort braucht es zwei Schlüssel zum Wiederherstellen, `RESTIC_PASSWORD` und `APP_ENCRYPTION_KEY`.

## Nach einem misslungenen Update

Vor jedem Umbau der Datenbank legt das Portal von selbst eine Kopie unter `vor-update/` an und behält die letzten zwei. Siehe [UPDATE_GUIDE.md](UPDATE_GUIDE.md).
