# ADR 3: Backup zusätzlich als Datei

Stand: angenommen, 1. Januar 2027

**Ausgangslage.** restic braucht einen eigenen Dienst und die Kommandozeile. Für einen Umzug ist eine Datei einfacher.

**Entscheidung.** Admins laden eine Zip-Datei mit Datenbank und Scans herunter und spielen sie im Browser ein (`src/backup-http.js`). Beides ist schon mit `APP_ENCRYPTION_KEY` verschlüsselt. Das Portal prüft die Datei, getauscht wird erst beim nächsten Start.

**Folgen.** Zum Wiederherstellen braucht es Datei und Schlüssel. Eine Datei mit eigenem Passwort, die den Schlüssel enthält, wurde gebaut und zugunsten des einfacheren Wegs verworfen.
